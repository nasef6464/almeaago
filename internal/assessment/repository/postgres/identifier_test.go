package postgres

import "testing"

func TestUUIDParamOrNil(t *testing.T) {
	valid := "123e4567-e89b-12d3-a456-426614174000"
	if got := uuidParamOrNil(valid); got == nil || *got != valid {
		t.Fatalf("canonical uuid must pass through, got %v", got)
	}
	if got := uuidParamOrNil("  " + valid + " "); got == nil || *got != valid {
		t.Fatalf("trimmed uuid must pass through, got %v", got)
	}
	for _, bad := range []string{
		"", "MATH-101", "123e4567e89b12d3a456426614174000",
		"123e4567-e89b-12d3-a456-42661417400g",
		"123e4567-e89b-12d3-a456-42661417400",
		"{123e4567-e89b-12d3-a456-426614174000}",
	} {
		if got := uuidParamOrNil(bad); got != nil {
			t.Fatalf("non-uuid %q must become nil param, got %q", bad, *got)
		}
	}
}
