package idempotency

import (
	"errors"
	"strings"
)

const MaxKeyLength = 160

var ErrInvalidKey = errors.New("invalid idempotency key")

func Normalize(raw string) (string, error) {
	key := strings.TrimSpace(raw)
	if key == "" || len(key) > MaxKeyLength {
		return "", ErrInvalidKey
	}
	return key, nil
}

// ValidOperationID reports whether value is a canonical lowercase UUID, the
// only accepted shape for a client-supplied operation identity. Rejecting
// other spellings keeps one intent from splitting into two operations that
// differ only by case or punctuation.
func ValidOperationID(value string) bool {
	if len(value) != 36 {
		return false
	}
	for i, r := range value {
		switch i {
		case 8, 13, 18, 23:
			if r != '-' {
				return false
			}
		default:
			if !(r >= '0' && r <= '9' || r >= 'a' && r <= 'f') {
				return false
			}
		}
	}
	return true
}
