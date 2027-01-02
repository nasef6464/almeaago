package mediapolicy

import (
	"regexp"
	"strconv"
	"strings"
)

// IsSafeStaticSVG is the server port of isSafeStaticSvg in
// apps/web/src/shared/upload/unifiedUpload.ts. It is a rejection scan, not
// a sanitizer: script/foreignObject and other active elements, on*
// handlers, javascript:/vbscript:/HTML-data URLs (including entity-encoded
// spellings), active CSS, SMIL retargeting of href/handlers, entity
// declarations, external references from non-link elements, and non-SVG
// documents renamed to .svg are all refused. Plain static shapes,
// gradients, fragment references, raster data-URLs and https <a> links
// stay allowed. Keep the two implementations in sync.
func IsSafeStaticSVG(source string) bool {
	// Only strip comments without markup inside (generator banners); a
	// comment mentioning active markup stays in the scan and is refused.
	withoutComments := svgCommentPattern.ReplaceAllString(source, "")
	prolog := strings.TrimPrefix(withoutComments, "\uFEFF")
	prolog = svgXMLDeclPattern.ReplaceAllString(prolog, "")
	prolog = svgDoctypePattern.ReplaceAllString(prolog, "")
	if !svgRootPattern.MatchString(prolog) {
		return false
	}

	scan := strings.ToLower(decodeEntitiesForScan(withoutComments))
	if strings.Contains(scan, "<!entity") {
		return false
	}
	if svgDoctypeSubsetPattern.MatchString(scan) {
		return false // internal DTD subset
	}
	// Processing instructions other than the XML declaration (e.g.
	// xml-stylesheet) can pull in active external content.
	if svgProcessingInstructionPattern.MatchString(scan) {
		return false
	}
	if svgActiveElementPattern.MatchString(scan) {
		return false
	}
	if svgEventHandlerPattern.MatchString(scan) {
		return false
	}
	// SMIL must not retarget href or event handlers.
	for _, tag := range svgSMILPattern.FindAllString(scan, -1) {
		if svgSMILTargetPattern.MatchString(tag) {
			return false
		}
		if strings.Contains(tag, "javascript:") || strings.Contains(tag, "vbscript:") {
			return false
		}
	}
	// URL-bearing attributes: no script/HTML schemes, however spelled.
	for _, attr := range svgURLAttrPattern.FindAllStringSubmatch(scan, -1) {
		value := svgWhitespacePattern.ReplaceAllString(firstGroup(attr), "")
		if svgScriptSchemePattern.MatchString(value) {
			return false
		}
		if svgActiveDataPattern.MatchString(value) {
			return false
		}
	}
	// External references from non-link elements (use/image/feImage/mpath
	// and friends) can pull in active content when the SVG is opened or
	// inlined; fragment references and raster data-URLs are static.
	for _, tag := range svgTagPattern.FindAllStringSubmatch(scan, -1) {
		if tag[1] == "a" {
			continue
		}
		for _, attr := range svgRefAttrPattern.FindAllStringSubmatch(tag[2], -1) {
			value := strings.TrimSpace(firstGroup(attr))
			if svgExternalRefPattern.MatchString(value) {
				return false
			}
			if (tag[1] == "use" || tag[1] == "image" || tag[1] == "feimage" || tag[1] == "mpath") &&
				!strings.HasPrefix(value, "#") &&
				!svgRasterDataPattern.MatchString(value) {
				return false
			}
		}
	}
	// Active CSS in <style> or style="": imports, script URLs and external
	// url() references. Fragment url(#id) and raster data-URLs are static.
	if svgActiveCSSPattern.MatchString(scan) {
		return false
	}
	for _, u := range svgCSSURLPattern.FindAllStringSubmatch(scan, -1) {
		target := strings.TrimSpace(u[1])
		if !strings.HasPrefix(target, "#") && !svgRasterDataPattern.MatchString(target) {
			return false
		}
	}
	return true
}

func firstGroup(match []string) string {
	for _, group := range match[1:] {
		if group != "" {
			return group
		}
	}
	return ""
}

var (
	svgCommentPattern               = regexp.MustCompile(`<!--[^<]*-->`)
	svgXMLDeclPattern               = regexp.MustCompile(`(?s)^\s*<\?xml.*?\?>`)
	svgDoctypePattern               = regexp.MustCompile(`(?is)^\s*<!DOCTYPE[^[>]*(?:\[[^\]]*\])?\s*>`)
	svgRootPattern                  = regexp.MustCompile(`(?is)^\s*<(?:[a-z_][\w.-]*:)?svg[\s/>]`)
	svgDoctypeSubsetPattern         = regexp.MustCompile(`(?s)<!doctype[^>]*\[`)
	svgProcessingInstructionPattern = regexp.MustCompile(`<\?(?:[^x]|x[^m]|xm[^l]|xml[^\s?])`)
	svgActiveElementPattern         = regexp.MustCompile(`<\s*(?:[a-z_][\w.-]*:)?(?:script|foreignobject|iframe|object|embed|link|meta|base|form|input|button|audio|video|handler|listener)[\s/>]`)
	svgEventHandlerPattern          = regexp.MustCompile(`(?:\s|/)on[a-z][\w-]*\s*=`)
	svgSMILPattern                  = regexp.MustCompile(`<\s*(?:animate|set)[\s/>][^>]*>`)
	svgSMILTargetPattern            = regexp.MustCompile(`attributename\s*=\s*["']?\s*(?:xlink:)?(?:href|on[a-z]+)`)
	svgURLAttrPattern               = regexp.MustCompile(`(?:^|[^\w-])(?:xlink:href|href|src|action|formaction|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`)
	svgRefAttrPattern               = regexp.MustCompile(`(?:^|[^\w-])(?:xlink:href|href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`)
	svgTagPattern                   = regexp.MustCompile(`<\s*(?:[a-z_][\w.-]*:)?([a-z][\w-]*)\b([^>]*)>`)
	svgWhitespacePattern            = regexp.MustCompile(`[\s\x00-\x20]+`)
	svgScriptSchemePattern          = regexp.MustCompile(`^(?:javascript|vbscript|livescript|mocha):`)
	svgActiveDataPattern            = regexp.MustCompile(`^data:(?:text/html|image/svg\+xml|application/xhtml)`)
	svgExternalRefPattern           = regexp.MustCompile(`^(?:https?:)?//`)
	svgRasterDataPattern            = regexp.MustCompile(`^data:image/(?:png|jpeg|gif|webp);base64,`)
	svgActiveCSSPattern             = regexp.MustCompile(`@import|expression\s*\(|-moz-binding|(?:javascript|vbscript)\s*:`)
	svgCSSURLPattern                = regexp.MustCompile(`url\(\s*["']?\s*([^"')]+)`)
)

var (
	hexEntityPattern   = regexp.MustCompile(`(?i)&#x([0-9a-f]+);?`)
	decEntityPattern   = regexp.MustCompile(`&#(\d+);?`)
	namedEntityPattern = regexp.MustCompile(`(?i)&(tab|newline|colon);`)
)

// decodeEntitiesForScan collapses entity-encoded spellings (a few passes
// for double-encoded forms like &#38;#x6a;avascript:) before scanning.
func decodeEntitiesForScan(source string) string {
	decoded := source
	for pass := 0; pass < 3; pass++ {
		next := hexEntityPattern.ReplaceAllStringFunc(decoded, func(m string) string {
			cp, err := strconv.ParseInt(hexEntityPattern.FindStringSubmatch(m)[1], 16, 32)
			if err != nil || cp > 0x10ffff {
				return ""
			}
			return string(rune(cp))
		})
		next = decEntityPattern.ReplaceAllStringFunc(next, func(m string) string {
			cp, err := strconv.ParseInt(decEntityPattern.FindStringSubmatch(m)[1], 10, 32)
			if err != nil || cp > 0x10ffff {
				return ""
			}
			return string(rune(cp))
		})
		next = namedEntityPattern.ReplaceAllStringFunc(next, func(m string) string {
			switch strings.ToLower(namedEntityPattern.FindStringSubmatch(m)[1]) {
			case "colon":
				return ":"
			case "tab":
				return "\t"
			default:
				return "\n"
			}
		})
		if next == decoded {
			break
		}
		decoded = next
	}
	return decoded
}
