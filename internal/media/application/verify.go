package application

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"strings"

	"golang.org/x/image/webp"

	media "github.com/nasef6464/almeaago/internal/media/domain"
)

const (
	// verifyPrefixBytes bounds the header bytes retained while streaming an
	// upload for magic and image-dimension checks. The rest of the object is
	// hashed and discarded, so large audio/video never sits in memory.
	verifyPrefixBytes = 1 << 20
	maxImageDimension = 20_000
	maxImagePixels    = 40_000_000
)

type prefixWriter struct {
	buf []byte
}

func (w *prefixWriter) Write(p []byte) (int, error) {
	if room := verifyPrefixBytes - len(w.buf); room > 0 {
		if len(p) > room {
			w.buf = append(w.buf, p[:room]...)
		} else {
			w.buf = append(w.buf, p...)
		}
	}
	return len(p), nil
}

// cappedWriter forwards at most limit bytes to the staged object and
// silently drops the rest, so an overlong quarantine stream is detected by
// the byte count without ever writing past the declared size.
type cappedWriter struct {
	w         io.Writer
	remaining int64
}

func (c *cappedWriter) Write(p []byte) (int, error) {
	if c.remaining > 0 {
		chunk := p
		if int64(len(chunk)) > c.remaining {
			chunk = chunk[:c.remaining]
		}
		if _, err := c.w.Write(chunk); err != nil {
			return 0, err
		}
		c.remaining -= int64(len(chunk))
	}
	return len(p), nil
}

// verifyAndStageQuarantinedObject streams the quarantined bytes back from
// private storage, checks them against the reservation (exact size, actual
// SHA-256 of the bytes — never the uploader-claimed metadata hash — magic
// bytes for the declared MIME type, decoded image dimensions within limits)
// and simultaneously writes the exact streamed bytes to a unique server-only
// staged key. Promotion later copies the staged object, never the quarantine
// key: the presigned PUT stays reusable for its whole window, so bytes under
// the quarantine key could be swapped between verification and a copy from
// it, promoting unverified content. The staged key has no presign and is
// unguessable, so what was hashed is what gets promoted.
//
// On any failure the staged write is aborted and the staged object deleted;
// the final key is never touched here.
func verifyAndStageQuarantinedObject(ctx context.Context, provider quarantineProvider, asset media.Asset, stagedKey string) (media.ObjectInfo, error) {
	if asset.SizeBytes <= 0 || !validSHA256(strings.ToLower(strings.TrimSpace(asset.SHA256))) {
		return media.ObjectInfo{}, media.ErrConflict
	}
	body, info, err := provider.OpenQuarantineObject(ctx, media.QuarantineKeyFor(asset.ObjectKey))
	if err != nil {
		if errors.Is(err, media.ErrNotFound) {
			return media.ObjectInfo{}, media.ErrConflict
		}
		return media.ObjectInfo{}, err
	}
	defer body.Close()
	if !info.Exists || info.SizeBytes != asset.SizeBytes || !sameMime(info.MimeType, asset.MimeType) {
		return media.ObjectInfo{}, media.ErrConflict
	}
	staged, err := provider.BeginStagedObject(ctx, stagedKey, asset.MimeType,
		strings.ToLower(strings.TrimSpace(asset.SHA256)), asset.SizeBytes)
	if err != nil {
		return media.ObjectInfo{}, err
	}
	discard := func(err error) (media.ObjectInfo, error) {
		_ = staged.Abort()
		// Abort alone may not retract a staged object whose full declared
		// length already reached storage; delete it explicitly so a failed
		// verification leaves nothing promotable behind.
		_ = provider.DeleteStagedObject(ctx, stagedKey)
		return media.ObjectInfo{}, err
	}
	digest := sha256.New()
	prefix := &prefixWriter{}
	// Read at most one byte past the declared size so an object that grew
	// after its HEAD metadata was taken is still rejected without streaming
	// an unbounded body through the API.
	count, err := io.Copy(
		io.MultiWriter(digest, prefix, &cappedWriter{w: staged, remaining: asset.SizeBytes}),
		io.LimitReader(body, asset.SizeBytes+1))
	if err != nil {
		return discard(media.ErrUnavailable)
	}
	if count != asset.SizeBytes {
		return discard(media.ErrConflict)
	}
	if hex.EncodeToString(digest.Sum(nil)) != strings.ToLower(strings.TrimSpace(asset.SHA256)) {
		return discard(media.ErrConflict)
	}
	mimeType := canonicalMime(asset.MimeType)
	if !validMagicBytes(mimeType, prefix.buf) {
		return discard(media.ErrConflict)
	}
	if strings.HasPrefix(mimeType, "image/") && !validImageHeader(mimeType, prefix.buf) {
		return discard(media.ErrConflict)
	}
	if err := staged.Commit(); err != nil {
		_ = provider.DeleteStagedObject(ctx, stagedKey)
		return media.ObjectInfo{}, media.ErrUnavailable
	}
	return media.ObjectInfo{
		Exists:    true,
		SizeBytes: count,
		MimeType:  asset.MimeType,
		SHA256:    strings.ToLower(strings.TrimSpace(asset.SHA256)),
	}, nil
}

func validImageHeader(mimeType string, prefix []byte) bool {
	var cfg image.Config
	var err error
	switch mimeType {
	case "image/webp":
		cfg, err = webp.DecodeConfig(bytes.NewReader(prefix))
	case "image/png", "image/jpeg":
		var format string
		cfg, format, err = image.DecodeConfig(bytes.NewReader(prefix))
		if err == nil && "image/"+format != mimeType {
			return false
		}
	default:
		return false
	}
	if err != nil || cfg.Width < 1 || cfg.Height < 1 ||
		cfg.Width > maxImageDimension || cfg.Height > maxImageDimension {
		return false
	}
	return int64(cfg.Width)*int64(cfg.Height) <= maxImagePixels
}

// validMagicBytes checks the container signature for every MIME type the
// presign contract accepts. Unknown types fail closed.
func validMagicBytes(mimeType string, b []byte) bool {
	switch mimeType {
	case "image/png":
		return hasPrefix(b, []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a})
	case "image/jpeg":
		return hasPrefix(b, []byte{0xff, 0xd8, 0xff})
	case "image/webp":
		return len(b) >= 12 && string(b[:4]) == "RIFF" && string(b[8:12]) == "WEBP"
	case "application/pdf":
		return hasPrefix(b, []byte("%PDF-"))
	case "audio/mpeg":
		if hasPrefix(b, []byte("ID3")) {
			return true
		}
		// MPEG audio frame sync: 11 sync bits, non-reserved version/layer.
		return len(b) >= 2 && b[0] == 0xff && b[1]&0xe0 == 0xe0 &&
			(b[1]>>3)&0x3 != 0x1 && (b[1]>>1)&0x3 != 0x0
	case "audio/mp4":
		return ftypBrand(b, "M4A ", "M4B ", "M4P ", "mp42")
	case "video/mp4":
		return ftypBrand(b, "isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "mp4v", "avc1", "dash", "M4V ", "M4VH", "MSNV", "3gp4", "3gp5")
	case "audio/webm", "video/webm":
		return hasPrefix(b, []byte{0x1a, 0x45, 0xdf, 0xa3})
	case "audio/ogg":
		return hasPrefix(b, []byte("OggS"))
	default:
		return false
	}
}

func ftypBrand(b []byte, brands ...string) bool {
	if len(b) < 12 || string(b[4:8]) != "ftyp" {
		return false
	}
	brand := string(b[8:12])
	for _, allowed := range brands {
		if brand == allowed {
			return true
		}
	}
	return false
}

func hasPrefix(b, prefix []byte) bool {
	return len(b) >= len(prefix) && bytes.Equal(b[:len(prefix)], prefix)
}
