package domain

// ValidPassword applies the same account policy to self-service and delegated creation.
func ValidPassword(value string) bool {
	if len(value) < 8 || len(value) > 160 {
		return false
	}

	hasLetter := false
	hasDigit := false
	for _, r := range value {
		if (r >= 'A' && r <= 'Z') || (r >= 'a' && r <= 'z') {
			hasLetter = true
		}
		if r >= '0' && r <= '9' {
			hasDigit = true
		}
	}
	return hasLetter && hasDigit
}
