package domain

import (
	"strings"
	"unicode"
)

// LearnerStem removes only a delimited copy of the bank's exact non-numeric
// identifier at the start. Staff text and legitimate numbers stay intact.
func LearnerStem(stem, code string) string {
	code = strings.TrimSpace(code)
	if !strings.ContainsFunc(code, unicode.IsLetter) {
		return stem
	}
	candidate := strings.TrimLeftFunc(stem, unicode.IsSpace)
	if len(candidate) < len(code) || !strings.EqualFold(candidate[:len(code)], code) {
		return stem
	}
	suffix := strings.TrimLeftFunc(candidate[len(code):], unicode.IsSpace)
	if suffix == "" {
		return ""
	}
	for _, separator := range []string{"·", "•", ":", "|", "–", "—", " - "} {
		if separator == " - " {
			if strings.HasPrefix(candidate[len(code):], separator) {
				return strings.TrimSpace(candidate[len(code)+len(separator):])
			}
			continue
		}
		if rest, ok := strings.CutPrefix(suffix, separator); ok {
			return strings.TrimSpace(rest)
		}
	}
	return stem
}
