package credential

import (
	"strings"
	"testing"
)

func TestBoxRoundtripAndProviderAAD(t *testing.T) {
	box, err := NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	ciphertext, err := box.Encrypt("gemini", "AIzaSy-unit-test-secret-1234")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(ciphertext, "v1:") || strings.Contains(ciphertext, "AIzaSy") {
		t.Fatalf("ciphertext must be versioned and hide plaintext: %q", ciphertext)
	}

	plain, err := box.Decrypt("gemini", ciphertext)
	if err != nil {
		t.Fatal(err)
	}
	if plain != "AIzaSy-unit-test-secret-1234" {
		t.Fatalf("unexpected plaintext: %q", plain)
	}

	if _, err := box.Decrypt("openai", ciphertext); err == nil {
		t.Fatal("decrypting with a different provider AAD must fail")
	}

	tampered := ciphertext[:len(ciphertext)-2] + "AA"
	if _, err := box.Decrypt("gemini", tampered); err == nil {
		t.Fatal("decrypting tampered ciphertext must fail")
	}
}

func TestBoxValidation(t *testing.T) {
	if _, err := NewBox("   "); err == nil {
		t.Fatal("empty master secret must fail")
	}
	box, err := NewBox("ZWNkY2I2N2U5ODM2ODc1NWJiNGQwNzllYTQxN2RjMDY=")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := box.Encrypt("gemini", "  "); err == nil {
		t.Fatal("empty plaintext must fail")
	}
	if _, err := box.Decrypt("gemini", "invalid-prefix"); err == nil {
		t.Fatal("unknown version prefix must fail")
	}
}
