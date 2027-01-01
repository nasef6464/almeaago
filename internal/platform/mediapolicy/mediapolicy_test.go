package mediapolicy

import (
	"encoding/base64"
	"strings"
	"testing"
)

func dataURL(mime string, raw []byte) string {
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(raw)
}

var (
	png  = append([]byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a}, make([]byte, 32)...)
	jpeg = append([]byte{0xff, 0xd8, 0xff, 0xe0}, make([]byte, 32)...)
	webp = append([]byte("RIFF\x24\x00\x00\x00WEBP"), make([]byte, 16)...)
)

func TestValidateKinds(t *testing.T) {
	cases := []struct {
		kind  Kind
		value string
		want  bool
	}{
		{Avatar, "", true},
		{Avatar, "https://lh3.googleusercontent.com/a/ACg8ocK=s96-c", true},
		{Avatar, dataURL("image/png", png), true},
		{Avatar, dataURL("image/gif", []byte("GIF89a......")), false}, // client raster only
		{Avatar, "data:image/svg+xml,%3Csvg%20onload%3D%22alert(1)%22%3E%3C/svg%3E", false},
		{HeroImage, "/images/hero.webp?v=1", true},
		{HeroImage, "https://cdn.example/hero.svg", false}, // unscannable remote SVG
		{HeroImage, "https://cdn.example/hero.html", false},
		{HeroImage, "http://cdn.example/hero.png", true}, // legacy http allowed
		{BrandLogo, "https://cdn.example/logo.svg", true},
		{BrandLogo, dataURL("image/svg+xml", []byte(`<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>`)), true},
		{AnnouncementImage, dataURL("image/avif", append([]byte("\x00\x00\x00\x18ftypavif"), make([]byte, 8)...)), true},
		{AnnouncementImage, dataURL("image/jpg", jpeg), true}, // legacy alias
		{TaxonomyIcon, dataURL("image/webp", webp), true},
		{PlatformFont, "https://cdn.example/font.woff2", false}, // fonts are data-URL only
		{PlatformFont, dataURL("application/font-woff2", []byte("wOF2....")), true},
		{HeroImage, dataURL("image/png", jpeg), false},  // magic mismatch
		{HeroImage, "data:image/png;base64,!!!", false}, // invalid base64
		{HeroImage, "data:image/png," + "%89PNG", false},
		{HeroImage, "ftp://cdn.example/hero.png", false},
		{HeroImage, "images/hero.png", false},
		{HeroImage, "https://cdn.example/" + strings.Repeat("a", 2100) + ".png", false},
	}
	for _, c := range cases {
		if got := Validate(c.kind, c.value); got != c.want {
			t.Errorf("Validate(%v, %.60q) = %v, want %v", c.kind, c.value, got, c.want)
		}
	}
}

func TestValidateSizeCaps(t *testing.T) {
	oversizedLogo := append([]byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a}, make([]byte, 300*1024)...)
	if Validate(BrandLogo, dataURL("image/png", oversizedLogo)) {
		t.Fatal("logo over 300 KiB accepted")
	}
	// Gallery keeps the legacy decoded ceiling above the client 900 KiB cap.
	legacyGallery := append([]byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a}, make([]byte, 1000*1024)...)
	if !Validate(GalleryImage, dataURL("image/png", legacyGallery)) {
		t.Fatal("legacy-sized gallery image rejected")
	}
	if Validate(HeroImage, dataURL("image/png", legacyGallery)) {
		t.Fatal("hero over 900 KiB accepted")
	}
}

func TestSafeStaticSVG(t *testing.T) {
	safe := []string{
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#123456"/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><defs><rect id="r" width="1" height="1"/></defs><use href="#r"/><a href="https://example.com"><rect width="1" height="1"/></a></svg>`,
		`<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><style>.a{fill:url(#g)}</style><circle r="1"/></svg>`,
	}
	for _, source := range safe {
		if !IsSafeStaticSVG(source) {
			t.Errorf("safe svg rejected: %s", source)
		}
	}
	active := []string{
		`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="1" height="1"/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="1" height="1"/></a></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x6a;avascript:alert(1)"><rect width="1" height="1"/></a></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><body xmlns="http://www.w3.org/1999/xhtml">x</body></foreignObject></svg>`,
		`<html><script>alert(1)</script></html>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><use href="https://evil.example/x.svg#y"/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>`,
		`<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg><text>&xxe;</text></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><animate attributeName="href" values="javascript:alert(1)"/></svg>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://evil.example/x.css);</style></svg>`,
		`<?xml-stylesheet href="https://evil.example/x.xsl"?><svg xmlns="http://www.w3.org/2000/svg"/>`,
		`<svg xmlns="http://www.w3.org/2000/svg"><a href="data:text/html;base64,PHNjcmlwdD4="><rect width="1" height="1"/></a></svg>`,
	}
	for _, source := range active {
		if IsSafeStaticSVG(source) {
			t.Errorf("active svg accepted: %s", source)
		}
	}
}
