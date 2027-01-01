// Package mediapolicy is the server-side media-type policy for settings and
// profile surfaces whose values are stored as URLs or data-URLs (avatar,
// homepage hero/gallery/brand/testimonials, announcement ads, taxonomy
// icons, platform fonts). It mirrors the client registry in
// apps/web/src/shared/upload/unifiedUpload.ts; the server stays
// authoritative, so a direct API caller cannot store what the UI refuses.
//
// A value is one of:
//   - empty (clears the field),
//   - an http(s) or site-relative URL (content is never fetched server-side:
//     fetching would be an SSRF surface, and these values render in <img>
//     context; only clearly active/executable extensions are refused),
//   - a base64 data-URL whose declared MIME is on the kind's allowlist,
//     whose decoded size is within the kind's cap, and whose magic bytes
//     match the declared type. SVG (logo/icon only) must additionally pass
//     the static-SVG scan: active content is refused, never rewritten.
package mediapolicy

import (
	"bytes"
	"encoding/base64"
	"net/url"
	"path"
	"strings"
	"unicode/utf8"
)

type Kind int

const (
	Avatar Kind = iota
	HeroImage
	GalleryImage
	BrandLogo
	TestimonialImage
	AnnouncementImage
	TaxonomyIcon
	PlatformFont
)

const (
	kb = 1024
	// legacyDataCap preserves the pre-policy server ceiling for gallery and
	// announcement values (1,500,000 characters ≈ 1,125,000 decoded bytes)
	// so already-stored values keep saving; the client caps new uploads
	// lower (900 KiB).
	legacyDataCap = 1125000
	maxURLLength  = 2048
)

type spec struct {
	maxBytes    int
	mimes       map[string]bool
	allowSVG    bool
	allowRemote bool // http(s) and site-relative URLs
}

var raster = map[string]bool{"image/jpeg": true, "image/png": true, "image/webp": true}

func withSVG(m map[string]bool) map[string]bool {
	out := map[string]bool{"image/svg+xml": true}
	for k := range m {
		out[k] = true
	}
	return out
}

var specs = map[Kind]spec{
	// Avatar keeps its legacy 2,000-character total ceiling at the call
	// site; the decoded cap here only bounds the data-URL payload.
	Avatar:            {maxBytes: 2000, mimes: raster, allowRemote: true},
	HeroImage:         {maxBytes: 900 * kb, mimes: raster, allowRemote: true},
	GalleryImage:      {maxBytes: legacyDataCap, mimes: raster, allowRemote: true},
	BrandLogo:         {maxBytes: 300 * kb, mimes: withSVG(raster), allowSVG: true, allowRemote: true},
	TestimonialImage:  {maxBytes: 500 * kb, mimes: raster, allowRemote: true},
	AnnouncementImage: {maxBytes: legacyDataCap, mimes: map[string]bool{"image/jpeg": true, "image/png": true, "image/webp": true, "image/gif": true, "image/avif": true}, allowRemote: true},
	TaxonomyIcon:      {maxBytes: 500 * kb, mimes: withSVG(raster), allowSVG: true, allowRemote: true},
	PlatformFont:      {maxBytes: 500 * kb, mimes: map[string]bool{"font/woff": true, "font/woff2": true, "font/ttf": true, "font/otf": true}},
}

// mimeAliases canonicalizes spellings browsers and the legacy contracts use.
var mimeAliases = map[string]string{
	"image/jpg":               "image/jpeg",
	"application/font-woff":   "font/woff",
	"application/font-woff2":  "font/woff2",
	"application/x-font-ttf":  "font/ttf",
	"application/x-font-otf":  "font/otf",
	"application/x-font-woff": "font/woff",
}

func canonicalMime(mime string) string {
	mime = strings.ToLower(strings.TrimSpace(strings.Split(mime, ";")[0]))
	if alias, ok := mimeAliases[mime]; ok {
		return alias
	}
	return mime
}

// Validate reports whether value may be stored for kind. Empty is valid
// (clearing). The value is expected pre-trimmed by the caller; surrounding
// whitespace is tolerated here too.
func Validate(kind Kind, value string) bool {
	s, ok := specs[kind]
	if !ok {
		return false
	}
	value = strings.TrimSpace(value)
	if value == "" {
		return true
	}
	if strings.ContainsAny(value, " \t\r\n\\") || !utf8.ValidString(value) ||
		strings.IndexFunc(value, func(r rune) bool { return r < 0x20 || r == 0x7f }) >= 0 {
		return false
	}
	if len(value) >= 5 && strings.EqualFold(value[:5], "data:") {
		_, ok := validateDataURL(s, value)
		return ok
	}
	if !s.allowRemote || len(value) > maxURLLength {
		return false
	}
	return validateURL(s, value)
}

// ValidateFontDataURL validates a platform-font data-URL and returns its
// canonical MIME so callers can cross-check a separately declared mimeType.
func ValidateFontDataURL(value string) (string, bool) {
	value = strings.TrimSpace(value)
	if value == "" {
		return "", true
	}
	if len(value) < 5 || !strings.EqualFold(value[:5], "data:") {
		return "", false
	}
	return validateDataURL(specs[PlatformFont], value)
}

// CanonicalFontMime canonicalizes a declared font MIME ("" stays "").
func CanonicalFontMime(mime string) string { return canonicalMime(mime) }

func validateDataURL(s spec, value string) (string, bool) {
	comma := strings.Index(value, ",")
	if comma < 0 {
		return "", false
	}
	meta := strings.ToLower(value[5:comma])
	payload := value[comma+1:]
	parts := strings.Split(meta, ";")
	mime := canonicalMime(parts[0])
	if !s.mimes[mime] {
		return "", false
	}
	isBase64 := false
	for _, param := range parts[1:] {
		switch {
		case param == "base64":
			isBase64 = true
		case strings.HasPrefix(param, "charset=") && mime == "image/svg+xml":
			// Percent-encoded SVG may declare its charset.
		default:
			return "", false
		}
	}
	var data []byte
	if isBase64 {
		// Bound before decoding so an oversized payload is refused cheaply.
		if len(payload) > base64.StdEncoding.EncodedLen(s.maxBytes)+4 {
			return "", false
		}
		decoded, err := base64.StdEncoding.Strict().DecodeString(payload)
		if err != nil {
			return "", false
		}
		data = decoded
	} else {
		// Only SVG may travel percent-encoded (the built-in default
		// avatar/logo style); raster and font bytes must be base64.
		if mime != "image/svg+xml" {
			return "", false
		}
		decoded, err := url.PathUnescape(payload)
		if err != nil {
			return "", false
		}
		data = []byte(decoded)
	}
	if len(data) == 0 || len(data) > s.maxBytes {
		return "", false
	}
	if mime == "image/svg+xml" {
		if !s.allowSVG || !utf8.Valid(data) || bytes.IndexByte(data, 0) >= 0 {
			return "", false
		}
		if !IsSafeStaticSVG(string(data)) {
			return "", false
		}
		return mime, true
	}
	if !magicMatches(mime, data) {
		return "", false
	}
	return mime, true
}

func magicMatches(mime string, b []byte) bool {
	switch mime {
	case "image/png":
		return bytes.HasPrefix(b, []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a})
	case "image/jpeg":
		return bytes.HasPrefix(b, []byte{0xff, 0xd8, 0xff})
	case "image/webp":
		return len(b) >= 12 && string(b[:4]) == "RIFF" && string(b[8:12]) == "WEBP"
	case "image/gif":
		return bytes.HasPrefix(b, []byte("GIF87a")) || bytes.HasPrefix(b, []byte("GIF89a"))
	case "image/avif":
		return len(b) >= 12 && string(b[4:8]) == "ftyp" &&
			(string(b[8:12]) == "avif" || string(b[8:12]) == "avis")
	case "font/woff":
		return bytes.HasPrefix(b, []byte("wOFF"))
	case "font/woff2":
		return bytes.HasPrefix(b, []byte("wOF2"))
	case "font/ttf":
		return bytes.HasPrefix(b, []byte{0, 1, 0, 0}) ||
			bytes.HasPrefix(b, []byte("true")) || bytes.HasPrefix(b, []byte("ttcf"))
	case "font/otf":
		return bytes.HasPrefix(b, []byte("OTTO"))
	}
	return false
}

// activeExtensions are refused in URL form: script-bearing or executable
// documents must not be stored as an image/icon reference. SVG is refused
// for kinds that do not allow it, since remote SVG cannot be scanned.
var activeExtensions = map[string]bool{
	".html": true, ".htm": true, ".xhtml": true, ".xml": true,
	".js": true, ".mjs": true, ".php": true, ".asp": true, ".aspx": true,
	".jsp": true, ".exe": true, ".dll": true, ".sh": true, ".bat": true,
	".cmd": true, ".jar": true, ".swf": true, ".hta": true,
}

func validateURL(s spec, value string) bool {
	parsed, err := url.Parse(value)
	if err != nil || parsed.User != nil {
		return false
	}
	switch strings.ToLower(parsed.Scheme) {
	case "http", "https":
		if parsed.Host == "" {
			return false
		}
	case "":
		// Site-relative only: "/images/hero.webp?v=1". Protocol-relative
		// "//host/..." and bare relative names are refused.
		if !strings.HasPrefix(value, "/") || strings.HasPrefix(value, "//") {
			return false
		}
	default:
		return false
	}
	ext := strings.ToLower(path.Ext(parsed.Path))
	if activeExtensions[ext] {
		return false
	}
	if ext == ".svg" && !s.allowSVG {
		return false
	}
	return true
}
