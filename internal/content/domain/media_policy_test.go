package domain

import (
	"encoding/base64"
	"strings"
	"testing"
)

func b64(raw string) string { return base64.StdEncoding.EncodeToString([]byte(raw)) }

var (
	pngBytes  = "\x89PNG\r\n\x1a\n" + strings.Repeat("\x00", 32)
	jpegBytes = "\xff\xd8\xff\xe0" + strings.Repeat("\x00", 32)
	webpBytes = "RIFF\x24\x00\x00\x00WEBP" + strings.Repeat("\x00", 16)
	gifBytes  = "GIF89a" + strings.Repeat("\x00", 16)
	svgSafe   = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#123456"/></svg>`
	svgScript = `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`
)

func TestHomepageMediaPolicyRejectsActiveAndMismatched(t *testing.T) {
	bad := []map[string]any{
		{"hero": map[string]any{"imageUrl": "javascript:alert(1)"}},
		{"hero": map[string]any{"imageUrl": "data:text/html;base64," + b64("<script>alert(1)</script>")}},
		{"hero": map[string]any{"imageUrl": "data:image/png;base64," + b64("<html><script>alert(1)</script>")}},
		{"hero": map[string]any{"imageUrl": "data:image/svg+xml;base64," + b64(svgScript)}},
		{"hero": map[string]any{"galleryImages": []any{"data:image/jpeg;base64," + b64(pngBytes)}}},
		{"brand": map[string]any{"logoUrl": "data:image/svg+xml;base64," + b64(svgScript)}},
		{"brand": map[string]any{"logoUrl": "data:image/svg+xml;base64," + b64(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>`)}},
		{"testimonials": []any{map[string]any{"id": "t", "name": "n", "text": "x", "image": "//evil.example/x.png"}}},
	}
	for _, input := range bad {
		if _, err := ParseHomepagePatch(input); err == nil {
			t.Fatalf("unsafe homepage media accepted: %#v", input)
		}
	}
	good := []map[string]any{
		{"hero": map[string]any{"imageUrl": "/images/homepage-hero-boy-platform.webp?v=20260512"}},
		{"hero": map[string]any{"imageUrl": "https://cdn.example/hero.webp"}},
		{"hero": map[string]any{"imageUrl": "data:image/webp;base64," + b64(webpBytes)}},
		{"hero": map[string]any{"galleryImages": []any{"data:image/jpeg;base64," + b64(jpegBytes), ""}}},
		{"brand": map[string]any{"logoUrl": "data:image/svg+xml;base64," + b64(svgSafe)}},
		{"brand": map[string]any{"logoUrl": ""}},
		{"testimonials": []any{map[string]any{"id": "t", "name": "n", "text": "x", "image": "data:image/png;base64," + b64(pngBytes)}}},
	}
	for _, input := range good {
		if _, err := ParseHomepagePatch(input); err != nil {
			t.Fatalf("valid homepage media rejected: %#v: %v", input, err)
		}
	}
}

func TestAnnouncementImagePolicyMagicBytes(t *testing.T) {
	if ValidAnnouncementImageURL("data:image/png;base64," + b64("<script>alert(1)</script>")) {
		t.Fatal("html bytes declared as png accepted")
	}
	if ValidAnnouncementImageURL("data:image/svg+xml;base64," + b64(svgSafe)) {
		t.Fatal("svg accepted for announcement raster policy")
	}
	for _, ok := range []string{"", "/ads/banner.png", "https://cdn.example/a.gif",
		"data:image/gif;base64," + b64(gifBytes),
		"data:image/png;base64," + b64(pngBytes)} {
		if !ValidAnnouncementImageURL(ok) {
			t.Fatalf("valid announcement image rejected: %q", ok)
		}
	}
}

func TestFontPolicyMagicBytesAndMimeConsistency(t *testing.T) {
	woff2 := "wOF2" + strings.Repeat("\x00", 60)
	if _, err := ParseFontPatch(map[string]any{"bodyCustomFont": map[string]any{
		"mimeType": "font/woff2", "dataUrl": "data:font/woff2;base64," + b64(woff2)}}); err != nil {
		t.Fatalf("valid woff2 rejected: %v", err)
	}
	bad := []map[string]any{
		{"bodyCustomFont": map[string]any{"dataUrl": "data:font/woff2;base64,AAAA"}},
		{"bodyCustomFont": map[string]any{"dataUrl": "data:font/woff2;base64," + b64("<html>not a font</html>")}},
		{"bodyCustomFont": map[string]any{"mimeType": "font/ttf", "dataUrl": "data:font/woff2;base64," + b64(woff2)}},
		{"bodyCustomFont": map[string]any{"mimeType": "text/html", "dataUrl": "data:font/woff2;base64," + b64(woff2)}},
	}
	for _, input := range bad {
		if _, err := ParseFontPatch(input); err == nil {
			t.Fatalf("invalid font accepted: %#v", input)
		}
	}
}
