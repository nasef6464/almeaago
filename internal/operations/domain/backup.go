package domain

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
)

// Backup size policy.
//
// Export is bounded by rows, not bytes: CreateBackupExport reads at most
// BackupExportMaxRowsPerCollection rows from each of its 10 metadata
// collections, but text columns (descriptions, presentation, metadata)
// make the JSON payload size data-dependent. A fixed 10 MiB validate cap
// therefore rejected backups this same server had just exported once the
// platform grew past roughly 30k metadata rows, breaking the
// validate/restore-inspection path for exactly the backups that matter.
//
// The validate endpoint only needs kind, schema version, and per-collection
// counts, so it now streams the body and counts array elements without
// materializing collections: memory is O(largest JSON token), not
// O(payload). With memory no longer the constraint, the byte ceiling is a
// generous abuse bound for an admin-only, CSRF-protected endpoint, sized
// far above any export the row cap can produce at realistic row widths
// (100k rows would need to average 2.5 KiB of metadata each to reach it).
// Export responses report payloadBytes and validateMaxBytes so an admin
// can see the headroom instead of discovering the cap at restore time.
const (
	BackupExportMaxRowsPerCollection = 10000
	BackupValidateMaxBytes           = 256 << 20
)

// ErrBackupValidateTooLarge marks a validate body past BackupValidateMaxBytes.
var ErrBackupValidateTooLarge = errors.New("backup validate payload too large")

type countingReader struct {
	r     io.Reader
	limit int64
	read  int64
}

func (c *countingReader) Read(p []byte) (int, error) {
	n, err := c.r.Read(p)
	c.read += int64(n)
	if c.read > c.limit {
		return n, ErrBackupValidateTooLarge
	}
	return n, err
}

// DecodeBackupValidate streams a backup payload (the export payload shape,
// optionally wrapped with the summary the admin UI sends) and returns only
// its identity and per-collection counts. Unknown or duplicate fields,
// non-array collections, and trailing data are rejected, matching the
// strictness of the previous full decode without its memory cost or its
// 10 MiB ceiling. createdAt is accepted and ignored so an exported payload
// file can be posted back verbatim.
func DecodeBackupValidate(r io.Reader) (BackupValidateInput, error) {
	return decodeBackupValidate(r, BackupValidateMaxBytes)
}

func decodeBackupValidate(r io.Reader, maxBytes int64) (BackupValidateInput, error) {
	dec := json.NewDecoder(&countingReader{r: r, limit: maxBytes})
	dec.UseNumber()

	var input BackupValidateInput
	seen := map[string]bool{}
	if err := expectDelim(dec, '{'); err != nil {
		return input, err
	}
	for dec.More() {
		key, err := objectKey(dec)
		if err != nil {
			return input, err
		}
		if seen[key] {
			return input, fmt.Errorf("duplicate backup field %q", key)
		}
		seen[key] = true
		switch key {
		case "kind":
			if err := dec.Decode(&input.Kind); err != nil {
				return input, err
			}
		case "schemaVersion":
			var version json.Number
			if err := dec.Decode(&version); err != nil {
				return input, err
			}
			n, err := version.Int64()
			if err != nil {
				return input, fmt.Errorf("schemaVersion must be an integer")
			}
			input.SchemaVersion = int(n)
		case "createdAt":
			if err := skipValue(dec); err != nil {
				return input, err
			}
		case "summary":
			summary, err := decodeCountObject(dec)
			if err != nil {
				return input, err
			}
			input.Summary = summary
		case "collections":
			counts, err := decodeCollections(dec)
			if err != nil {
				return input, err
			}
			input.CollectionCounts = counts
		default:
			return input, fmt.Errorf("unknown backup field %q", key)
		}
	}
	if err := expectDelim(dec, '}'); err != nil {
		return input, err
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		if err == nil {
			return input, fmt.Errorf("trailing data after backup payload")
		}
		return input, err
	}
	return input, nil
}

func decodeCountObject(dec *json.Decoder) (map[string]int, error) {
	if err := expectDelim(dec, '{'); err != nil {
		return nil, err
	}
	counts := map[string]int{}
	for dec.More() {
		key, err := objectKey(dec)
		if err != nil {
			return nil, err
		}
		if _, dup := counts[key]; dup {
			return nil, fmt.Errorf("duplicate summary collection %q", key)
		}
		var value json.Number
		if err := dec.Decode(&value); err != nil {
			return nil, err
		}
		n, err := value.Int64()
		if err != nil || n < 0 {
			return nil, fmt.Errorf("summary count for %q must be a non-negative integer", key)
		}
		counts[key] = int(n)
	}
	if err := expectDelim(dec, '}'); err != nil {
		return nil, err
	}
	return counts, nil
}

func decodeCollections(dec *json.Decoder) (map[string]int, error) {
	if err := expectDelim(dec, '{'); err != nil {
		return nil, err
	}
	counts := map[string]int{}
	for dec.More() {
		key, err := objectKey(dec)
		if err != nil {
			return nil, err
		}
		if _, dup := counts[key]; dup {
			return nil, fmt.Errorf("duplicate collection %q", key)
		}
		if err := expectDelim(dec, '['); err != nil {
			return nil, err
		}
		count := 0
		for dec.More() {
			if err := skipValue(dec); err != nil {
				return nil, err
			}
			count++
		}
		if err := expectDelim(dec, ']'); err != nil {
			return nil, err
		}
		counts[key] = count
	}
	if err := expectDelim(dec, '}'); err != nil {
		return nil, err
	}
	return counts, nil
}

// skipValue consumes one JSON value token by token. Strings are the only
// allocation, bounded by the largest single token in the payload.
func skipValue(dec *json.Decoder) error {
	token, err := dec.Token()
	if err != nil {
		return err
	}
	delim, isDelim := token.(json.Delim)
	if !isDelim {
		return nil
	}
	switch delim {
	case '{':
		for dec.More() {
			if _, err := objectKey(dec); err != nil {
				return err
			}
			if err := skipValue(dec); err != nil {
				return err
			}
		}
		return expectDelim(dec, '}')
	case '[':
		for dec.More() {
			if err := skipValue(dec); err != nil {
				return err
			}
		}
		return expectDelim(dec, ']')
	default:
		return fmt.Errorf("unexpected delimiter %q", delim)
	}
}

func objectKey(dec *json.Decoder) (string, error) {
	token, err := dec.Token()
	if err != nil {
		return "", err
	}
	key, ok := token.(string)
	if !ok {
		return "", fmt.Errorf("expected object key")
	}
	return key, nil
}

func expectDelim(dec *json.Decoder, want json.Delim) error {
	token, err := dec.Token()
	if err != nil {
		return err
	}
	if delim, ok := token.(json.Delim); !ok || delim != want {
		return fmt.Errorf("expected %q in backup payload", want)
	}
	return nil
}
