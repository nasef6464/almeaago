package application

import (
	"encoding/json"
	"regexp"
	"strings"

	"github.com/microcosm-cc/bluemonday"
)

// questionRichTextPolicy is a default-deny allowlist for authored rich text.
// It permits basic structure, links and http(s) images; styling, ids, event
// handlers, frames and forms are excluded.
var questionRichTextPolicy = newQuestionRichTextPolicy()

func newQuestionRichTextPolicy() *bluemonday.Policy {
	p := bluemonday.NewPolicy()
	p.AllowElements(
		"p", "br", "div", "span", "strong", "b", "em", "i", "u", "s", "sub", "sup", "mark", "small",
		"ul", "ol", "li", "blockquote", "code", "pre", "hr",
		"h2", "h3", "h4", "h5", "h6",
		"table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption",
	)
	p.AllowAttrs("dir", "lang", "title").OnElements("p", "div", "span", "blockquote", "h2", "h3", "h4", "h5", "h6", "table", "th", "td", "caption")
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
var leadingMathEntity = regexp.MustCompile(`^&(amp;|lt;|gt;|apos;|#0*39;|#[xX]0*27;)`)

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

func sanitizeQuestionRichText(value string) string {
	if strings.TrimSpace(value) == "" {
		return ""
	}
	return strings.TrimSpace(questionRichTextPolicy.Sanitize(protectLatexForSanitizer(value)))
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
