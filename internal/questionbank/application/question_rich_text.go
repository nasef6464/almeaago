package application

import (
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

func sanitizeQuestionRichText(value string) string {
	if strings.TrimSpace(value) == "" {
		return ""
	}
	return strings.TrimSpace(questionRichTextPolicy.Sanitize(value))
}
