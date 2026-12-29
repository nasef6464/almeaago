package application

import (
	"encoding/json"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/microcosm-cc/bluemonday"
)

// questionRichTextPolicy is a default-deny allowlist for authored rich text.
// It permits basic structure, links and http(s) images; styling, ids, event
// handlers, frames and forms are excluded.
var questionRichTextPolicy = newQuestionRichTextPolicy()

func newQuestionRichTextPolicy() *bluemonday.Policy {
	p := bluemonday.NewPolicy()
	p.AllowElements(
		"p", "br", "div", "span", "bdi", "strong", "b", "em", "i", "u", "s", "sub", "sup", "mark", "small",
		"ul", "ol", "li", "blockquote", "code", "pre", "hr",
		"h2", "h3", "h4", "h5", "h6",
		"table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
	)
	p.AllowAttrs("dir", "lang", "title").OnElements("p", "div", "span", "blockquote", "h2", "h3", "h4", "h5", "h6", "table", "th", "td", "caption")
	p.AllowAttrs("dir").Matching(regexp.MustCompile(`^(ltr|rtl|auto)$`)).OnElements("bdi")
	p.AllowAttrs("colspan", "rowspan", "scope", "align").OnElements("th", "td")
	p.AllowAttrs("start").Matching(bluemonday.Integer).OnElements("ol")
	p.AllowAttrs("href", "title").OnElements("a")
	p.AllowAttrs("src", "alt", "title", "width", "height").OnElements("img")
	p.AllowURLSchemes("http", "https", "mailto")
	p.RequireParseableURLs(true)
	p.RequireNoFollowOnFullyQualifiedLinks(true)
	p.RequireNoReferrerOnFullyQualifiedLinks(true)
	return p
}

// Permit only established math-safe entities, including apostrophes emitted
// during the first save. The HTML parser decodes them once as text.
var leadingMathEntity = regexp.MustCompile(`^&(amp;|lt;|gt;|apos;|quot;|QUOT;|#0*39;|#[xX]0*27;|#0*34;|#[xX]0*22;)`)

func escapeMathForSanitizer(raw string) string {
	var out strings.Builder
	out.Grow(len(raw))
	for i := 0; i < len(raw); i++ {
		switch raw[i] {
		case '&':
			if leadingMathEntity.MatchString(raw[i:]) {
				out.WriteByte('&')
			} else {
				out.WriteString("&amp;")
			}
		case '<':
			out.WriteString("&lt;")
		case '>':
			out.WriteString("&gt;")
		default:
			out.WriteByte(raw[i])
		}
	}
	return out.String()
}

func closingDollarIndex(value string, from int) int {
	for i := from; i < len(value); i++ {
		if value[i] == '\n' {
			return -1
		}
		if value[i] == '$' && (i == 0 || value[i-1] != '\\') {
			return i
		}
	}
	return -1
}

// protectLatexForSanitizer escapes HTML-significant characters inside math
// spans before bluemonday sees them. Otherwise HTML5 parsing treats a<b or
// a<b and c>d as tags and silently truncates the formula.
func protectLatexForSanitizer(value string) string {
	var out strings.Builder
	out.Grow(len(value))
	for i := 0; i < len(value); {
		if value[i] == '\\' && i+1 < len(value) {
			switch value[i+1] {
			case '(':
				if end := strings.Index(value[i+2:], "\\)"); end >= 0 {
					stop := i + 2 + end + 2
					out.WriteString(escapeMathForSanitizer(value[i:stop]))
					i = stop
					continue
				}
			case '[':
				if end := strings.Index(value[i+2:], "\\]"); end >= 0 {
					stop := i + 2 + end + 2
					out.WriteString(escapeMathForSanitizer(value[i:stop]))
					i = stop
					continue
				}
			case '$':
				out.WriteString(value[i : i+2])
				i += 2
				continue
			}
		}
		if value[i] == '$' {
			if i+1 < len(value) && value[i+1] == '$' {
				if end := strings.Index(value[i+2:], "$$"); end >= 0 {
					stop := i + 2 + end + 2
					out.WriteString(escapeMathForSanitizer(value[i:stop]))
					i = stop
					continue
				}
			} else if i == 0 || value[i-1] != '\\' {
				if close := closingDollarIndex(value, i+1); close >= 0 {
					stop := close + 1
					out.WriteString(escapeMathForSanitizer(value[i:stop]))
					i = stop
					continue
				}
			}
		}
		out.WriteByte(value[i])
		i++
	}
	return out.String()
}

// A complete HTML tag belongs to the sanitizer, including quoted attributes.
// An incomplete one-letter ASCII tag-shaped comparison (a<b) does not.
// Never infer a comparison from a complete tag or a multi-letter tag name.
// Ambiguous HTML-shaped expressions (a<b > c) require explicit math delimiters.
func completeQuestionTagEnd(value string, start int) int {
	if start+1 >= len(value) {
		return -1
	}
	next := value[start+1]
	if !(next >= 'A' && next <= 'Z' || next >= 'a' && next <= 'z' || next == '/' || next == '!' || next == '?') {
		return -1
	}
	if strings.HasPrefix(value[start:], "<!--") {
		if end := strings.Index(value[start+4:], "-->"); end >= 0 {
			return start + 4 + end + 3
		}
		return -1
	}
	// Punctuation directly after one ASCII letter is not a complete tag.
	if next >= 'A' && next <= 'Z' || next >= 'a' && next <= 'z' {
		if start+2 < len(value) && strings.ContainsRune(",.;'\")]}+-", rune(value[start+2])) {
			return -1
		}
	}
	var quote byte
	for i := start + 2; i < len(value); i++ {
		ch := value[i]
		if quote != 0 {
			if ch == quote {
				quote = 0
			}
			continue
		}
		if ch == '\'' || ch == '"' {
			quote = ch
			continue
		}
		if ch == '<' {
			return -1
		}
		if ch == '>' {
			return i + 1
		}
	}
	if quote != 0 {
		return len(value)
	}
	return -1
}

func protectPlainQuestionComparisons(value string) string {
	var out strings.Builder
	out.Grow(len(value))
	for i := 0; i < len(value); {
		if value[i] != '<' {
			out.WriteByte(value[i])
			i++
			continue
		}
		if end := completeQuestionTagEnd(value, i); end >= 0 {
			out.WriteString(value[i:end])
			i = end
			continue
		}
		if i > 0 && i+1 < len(value) {
			before := strings.TrimRightFunc(value[:i], unicode.IsSpace)
			left, _ := utf8.DecodeLastRuneInString(before)
			right := value[i+1]
			after, _ := utf8.DecodeRuneInString(value[i+2:])
			singleLetter := right >= 'a' && right <= 'z' || right >= 'A' && right <= 'Z'
			mathLeft := unicode.IsLetter(left) || unicode.IsNumber(left) || strings.ContainsRune(")]}", left)
			// Only explicit Unicode mathematical modifiers can extend the
			// single RHS variable; ordinary digits/letters are tag-name content.
			modifier := strings.ContainsRune("⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉⁺⁻⁼⁽⁾₊₋₌₍₎′″‴⁗", after)
			boundary := modifier || !unicode.IsLetter(after) && !unicode.IsNumber(after) && !unicode.IsMark(after) && after != '_'
			if mathLeft && singleLetter && boundary {
				out.WriteString("&lt;")
				i++
				continue
			}
		}
		out.WriteByte(value[i])
		i++
	}
	return out.String()
}

func sanitizeQuestionRichText(value string) string {
	if strings.TrimSpace(value) == "" {
		return ""
	}
	return strings.TrimSpace(questionRichTextPolicy.Sanitize(protectPlainQuestionComparisons(protectLatexForSanitizer(value))))
}

// sanitizeSourceMetaPassage sanitizes only a string source_meta.passage field
// while preserving every other metadata key for the caller.
func sanitizeSourceMetaPassage(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return raw
	}
	var object map[string]json.RawMessage
	if err := json.Unmarshal(raw, &object); err != nil || object == nil {
		return raw
	}
	passageRaw, ok := object["passage"]
	if !ok {
		return raw
	}
	var passage string
	if err := json.Unmarshal(passageRaw, &passage); err != nil {
		return raw
	}
	sanitized := sanitizeQuestionRichText(passage)
	if sanitized == passage {
		return raw
	}
	encoded, err := json.Marshal(sanitized)
	if err != nil {
		return raw
	}
	object["passage"] = encoded
	out, err := json.Marshal(object)
	if err != nil {
		return raw
	}
	return out
}
