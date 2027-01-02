package postgres

import "strings"

// uuidParamOrNil returns the identifier as a uuid parameter when it is a
// canonical UUID, else nil. Predicates written as `id = $n::uuid OR
// code = $m` can use the primary-key and unique-code indexes; the previous
// `id::text = $n` form cast every row's id to text and could use neither.
// In a WHERE clause the nil comparison yields NULL, which filters like
// false; in a SELECTed boolean it must be wrapped in COALESCE(...,false)
// or scanning into a bool fails for non-UUID identifiers.
func uuidParamOrNil(identifier string) *string {
	value := strings.TrimSpace(identifier)
	if len(value) != 36 || value[8] != '-' || value[13] != '-' || value[18] != '-' || value[23] != '-' {
		return nil
	}
	for i, ch := range value {
		if i == 8 || i == 13 || i == 18 || i == 23 {
			continue
		}
		if !((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')) {
			return nil
		}
	}
	return &value
}
