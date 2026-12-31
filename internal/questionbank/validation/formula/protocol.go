// Package formula defines a local prototype protocol, NOT an approval endpoint.
package formula

import (
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"strings"
	"unicode/utf8"
)

const Protocol = 1
const MaxInput = 128 * 1024
const MaxOutput = 8192
const maxField = 20000            // conservative byte bound; canonical TS independently limits UTF-16 length
const maxExplanationField = 30000 // matches questionbank version_input.go Explanation byte limit
var (
	ErrInvalid     = errors.New("formula request invalid or incomplete")
	ErrUnavailable = errors.New("formula verification unavailable; retry")
	ErrBusy        = errors.New("formula verification busy; retry")
	ErrDeadline    = errors.New("formula verification deadline; retry")
)

//go:embed bundle.js
var bundle []byte

//go:embed vendor-bundle.js
var vendorBundle []byte

//go:embed provenance.json
var provenance []byte

type Presentation struct {
	QuestionNumber     *string  `json:"questionNumber,omitempty"`
	ShowQuestionNumber *bool    `json:"showQuestionNumber,omitempty"`
	ShowOptionLabels   *bool    `json:"showOptionLabels,omitempty"`
	ShowOptionText     *bool    `json:"showOptionText,omitempty"`
	OptionLabelStyle   string   `json:"optionLabelStyle,omitempty"`
	OptionLabels       []string `json:"optionLabels,omitempty"`
	MathDirection      string   `json:"mathDirection,omitempty"`
	NumericStyle       string   `json:"numericStyle,omitempty"`
}
type Question struct {
	// All values come from the server-authoritative revision; never HTTP client fields.
	PathCode            string        `json:"pathCode"`
	LearnerPresentation *Presentation `json:"learnerPresentation"`
	Text                string        `json:"text"`
	Passage             string        `json:"passage"`
	Explanation         string        `json:"explanation"`
	Hint                string        `json:"hint"`
	SolvingStrategy     string        `json:"solvingStrategy"`
	Options             []string      `json:"options"`
}
type Request struct {
	Protocol     int      `json:"protocol"`
	SourceDigest string   `json:"sourceDigest"`
	Revision     int64    `json:"revision"`
	Question     Question `json:"question"`
}
type Warning struct {
	Label   string `json:"label"`
	Warning string `json:"warning"`
}
type Response struct {
	Protocol     int       `json:"protocol"`
	SourceDigest string    `json:"sourceDigest"`
	Revision     int64     `json:"revision"`
	Warnings     []Warning `json:"warnings"`
}

func Digest() (string, error) {
	var m struct {
		SchemaVersion int    `json:"schemaVersion"`
		BundleSHA256  string `json:"bundleSha256"`
		CoreSHA256    string `json:"coreSha256"`
		VendorSHA256  string `json:"vendorSha256"`
	}
	if json.Unmarshal(provenance, &m) != nil || m.SchemaVersion != 2 {
		return "", ErrUnavailable
	}
	core, vendor := sha256.Sum256(bundle), sha256.Sum256(vendorBundle)
	if hex.EncodeToString(core[:]) != m.CoreSHA256 || hex.EncodeToString(vendor[:]) != m.VendorSHA256 {
		return "", ErrUnavailable
	}
	h := sha256.New()
	h.Write(bundle)
	h.Write([]byte{0})
	h.Write(vendorBundle)
	actual := hex.EncodeToString(h.Sum(nil))
	if actual != m.BundleSHA256 {
		return "", ErrUnavailable
	}
	return actual, nil
}

func validRequest(r Request) bool {
	digest, e := Digest()
	q := r.Question
	if e != nil || r.Protocol != Protocol || r.SourceDigest != digest || r.Revision <= 0 || strings.TrimSpace(q.PathCode) == "" || len(q.PathCode) > 128 || q.Options == nil || len(q.Options) > 12 {
		return false
	}
	if p := q.LearnerPresentation; p != nil {
		switch p.NumericStyle {
		case "", "context", "preserve", "arabic-indic", "western":
		default:
			return false
		}
		if p.MathDirection != "" && p.MathDirection != "rtl" && p.MathDirection != "ltr" {
			return false
		}
		if p.OptionLabelStyle != "" && p.OptionLabelStyle != "arabic" && p.OptionLabelStyle != "latin" {
			return false
		}
		if p.QuestionNumber != nil && len(*p.QuestionNumber) > 128 {
			return false
		}
		if len(p.OptionLabels) > 12 {
			return false
		}
		for _, s := range p.OptionLabels {
			if len(s) > 128 {
				return false
			}
		}
	}
	for _, v := range append([]string{q.Text, q.Passage, q.Hint, q.SolvingStrategy}, q.Options...) {
		if len(v) > maxField || !utf8.ValidString(v) {
			return false
		}
	}
	if len(q.Explanation) > maxExplanationField || !utf8.ValidString(q.Explanation) {
		return false
	}
	return true
}

// strictJSON rejects duplicate keys, excessive depth, trailing values, invalid UTF8
// and unknown typed fields; no parser error or author text ever leaves this boundary.
func strictJSON(data []byte, limit int, dst any) error {
	if len(data) > limit || !utf8.Valid(data) {
		return ErrInvalid
	}
	d := json.NewDecoder(bytes.NewReader(data))
	d.UseNumber()
	var visit func(int) error
	visit = func(depth int) error {
		if depth > 8 {
			return ErrInvalid
		}
		t, e := d.Token()
		if e != nil {
			return ErrInvalid
		}
		delim, is := t.(json.Delim)
		if !is {
			return nil
		}
		switch delim {
		case '{':
			keys := map[string]bool{}
			for d.More() {
				k, e := d.Token()
				if e != nil {
					return ErrInvalid
				}
				s, ok := k.(string)
				if !ok || keys[s] {
					return ErrInvalid
				}
				keys[s] = true
				if e = visit(depth + 1); e != nil {
					return e
				}
			}
			t, e := d.Token()
			if e != nil || t != json.Delim('}') {
				return ErrInvalid
			}
		case '[':
			for d.More() {
				if e := visit(depth + 1); e != nil {
					return e
				}
			}
			t, e := d.Token()
			if e != nil || t != json.Delim(']') {
				return ErrInvalid
			}
		default:
			return ErrInvalid
		}
		return nil
	}
	if e := visit(0); e != nil {
		return e
	}
	if _, e := d.Token(); e != io.EOF {
		return ErrInvalid
	}
	d = json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	if e := d.Decode(dst); e != nil {
		return ErrInvalid
	}
	return nil
}

func validWarnings(w []Warning) bool {
	if w == nil || len(w) > 34 {
		return false
	} // canonical checker can append four warnings then sentinel
	labels := map[string]bool{"نص السؤال": true, "القطعة": true, "الشرح": true, "التلميح": true, "استراتيجية الحل": true, "باقي المحتوى": true,
		"الخيار 1": true, "الخيار 2": true, "الخيار 3": true, "الخيار 4": true, "الخيار 5": true, "الخيار 6": true, "الخيار 7": true, "الخيار 8": true, "الخيار 9": true, "الخيار 10": true, "الخيار 11": true, "الخيار 12": true}
	for _, v := range w {
		if !labels[v.Label] {
			return false
		}
		switch v.Warning {
		case "invalid_tex", "unsupported_rtl", "ambiguous_tex_argument", "unclosed_delimiter", "limit":
		default:
			return false
		}
		if v.Label == "باقي المحتوى" && v.Warning != "limit" {
			return false
		}
	}
	return true
}

// requireShape requires exact spelling and presence, even for legitimately
// empty text fields. Go's default JSON decoder otherwise accepts missing/null
// strings as empty and case-insensitive aliases.
func requireShape(data []byte, keys []string) (map[string]json.RawMessage, error) {
	var obj map[string]json.RawMessage
	if json.Unmarshal(data, &obj) != nil || len(obj) != len(keys) {
		return nil, ErrInvalid
	}
	for _, k := range keys {
		if _, ok := obj[k]; !ok {
			return nil, ErrInvalid
		}
	}
	return obj, nil
}
func requestShape(data []byte) bool {
	r, e := requireShape(data, []string{"protocol", "sourceDigest", "revision", "question"})
	if e != nil {
		return false
	}
	q, e := requireShape(r["question"], []string{"pathCode", "learnerPresentation", "text", "passage", "explanation", "hint", "solvingStrategy", "options"})
	if e != nil {
		return false
	}
	for _, k := range []string{"pathCode", "text", "passage", "explanation", "hint", "solvingStrategy"} {
		if len(q[k]) == 0 || q[k][0] != '"' {
			return false
		}
	}
	var opts []json.RawMessage
	if json.Unmarshal(q["options"], &opts) != nil || opts == nil {
		return false
	}
	for _, o := range opts {
		if len(o) == 0 || o[0] != '"' {
			return false
		}
	}
	if string(q["learnerPresentation"]) != "null" {
		var p map[string]json.RawMessage
		if json.Unmarshal(q["learnerPresentation"], &p) != nil || p == nil {
			return false
		}
		for k, v := range p {
			if len(v) == 0 {
				return false
			}
			switch k {
			case "questionNumber", "mathDirection", "optionLabelStyle", "numericStyle":
				if v[0] != '"' {
					return false
				}
			case "showQuestionNumber", "showOptionLabels", "showOptionText":
				if string(v) != "true" && string(v) != "false" {
					return false
				}
			case "optionLabels":
				var labels []json.RawMessage
				if json.Unmarshal(v, &labels) != nil || labels == nil {
					return false
				}
				for _, x := range labels {
					if len(x) == 0 || x[0] != '"' {
						return false
					}
				}
			default:
				return false
			}
		}
	}
	return true
}
func responseShape(data []byte) bool {
	r, e := requireShape(data, []string{"protocol", "sourceDigest", "revision", "warnings"})
	if e != nil {
		return false
	}
	var warnings []json.RawMessage
	if json.Unmarshal(r["warnings"], &warnings) != nil || warnings == nil {
		return false
	}
	for _, w := range warnings {
		obj, e := requireShape(w, []string{"label", "warning"})
		if e != nil {
			return false
		}
		if len(obj["label"]) == 0 || obj["label"][0] != '"' || len(obj["warning"]) == 0 || obj["warning"][0] != '"' {
			return false
		}
	}
	return true
}

// WorkerBundle exposes only deterministic embedded source; this package does
// not link the JS engine into the HTTP API binary.
func WorkerBundle() string { return string(bundle) }

// WorkerVendorBundle is the pinned KaTeX/mhchem source, loaded only for a formula requiring it.
func WorkerVendorBundle() string { return string(vendorBundle) }
func DecodeWorkerRequest(input []byte) (Request, error) {
	var req Request
	if strictJSON(input, MaxInput, &req) != nil || !validRequest(req) || !requestShape(input) {
		return Request{}, ErrInvalid
	}
	return req, nil
}
func DecodeWorkerWarnings(input []byte) ([]Warning, error) {
	var warnings []Warning
	if strictJSON(input, MaxOutput, &warnings) != nil || !validWarnings(warnings) {
		return nil, ErrUnavailable
	}
	return warnings, nil
}
