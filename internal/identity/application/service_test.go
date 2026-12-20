package application

import (
	"strings"
	"testing"

	"github.com/nasef6464/almeaago/internal/identity/domain"
)

func TestPasswordPolicyMatchesLegacyContract(t *testing.T) {
	valid := []string{"Password1", "abc12345", strings.Repeat("a", 159) + "1"}
	invalid := []string{"short1", "abcdefgh", "12345678", "", strings.Repeat("a", 159) + "A1"}

	for _, value := range valid {
		if !domain.ValidPassword(value) {
			t.Fatalf("expected %q to be valid", value)
		}
	}
	for _, value := range invalid {
		if domain.ValidPassword(value) {
			t.Fatalf("expected %q to be invalid", value)
		}
	}
}

func TestNationalIDPattern(t *testing.T) {
	if !nationalIDPattern.MatchString("1234567890") {
		t.Fatal("expected valid Saudi national ID shape")
	}
	if nationalIDPattern.MatchString("3234567890") {
		t.Fatal("national ID must start with 1 or 2")
	}
}
