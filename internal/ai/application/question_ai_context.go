package application

import (
	"encoding/json"
	"regexp"
	"strings"
)

const reviewAIContextBudget = 2800

var questionDataMarkerPattern = regexp.MustCompile(`(?i)question_data`)

type reviewMathExpression struct {
	Latex        string `json:"latex"`
	SpokenArabic string `json:"spokenArabic"`
}

type reviewAIContext struct {
	ReadableText      string                 `json:"readableText"`
	SpeechText        string                 `json:"speechText"`
	VisualDescription string                 `json:"visualDescription"`
	OptionTexts       []string               `json:"optionTexts"`
	MathExpressions   []reviewMathExpression `json:"mathExpressions"`
	Concepts          []string               `json:"concepts"`
	RequiredData      []string               `json:"requiredData"`
}

// reviewAIContextParts formats aiContext with one shared priority budget. The
// budget includes labels and separators, so no field can expand total context
// beyond reviewAIContextBudget runes.
func reviewAIContextParts(raw json.RawMessage, textContent, passage, imageAlt string) []string {
	if len(raw) == 0 {
		return nil
	}
	var ctx reviewAIContext
	if json.Unmarshal(raw, &ctx) != nil {
		return nil
	}
	normalizedText := normalizedQuestionComparable(textContent)
	normalizedPassage := normalizedQuestionComparable(passage)
	normalizedImageAlt := normalizedQuestionComparable(imageAlt)
	candidates := make([]string, 0, 7)

	if visual := strings.TrimSpace(ctx.VisualDescription); visual != "" &&
		!sameComparable(visual, normalizedImageAlt) && !sameComparable(visual, normalizedText) {
		candidates = append(candidates, "وصف الرسم/الشكل (visualDescription): "+visual)
	}
	if values := compactNonEmpty(ctx.OptionTexts, 12); len(values) > 0 {
		candidates = append(candidates, "نصوص الخيارات المصوّرة (optionTexts): "+strings.Join(values, " | "))
	}
	if len(ctx.MathExpressions) > 0 {
		lines := make([]string, 0, len(ctx.MathExpressions))
		for i, expression := range ctx.MathExpressions {
			if i >= 20 {
				break
			}
			latex := strings.TrimSpace(expression.Latex)
			spoken := strings.TrimSpace(expression.SpokenArabic)
			if latex == "" && spoken == "" {
				continue
			}
			line := "- "
			if latex != "" {
				line += "LaTeX: " + latex
			}
			if spoken != "" {
				if latex != "" {
					line += " | "
				}
				line += "spokenArabic: " + spoken
			}
			lines = append(lines, line)
		}
		if len(lines) > 0 {
			candidates = append(candidates, "تعبيرات الرياضيات في سياق الذكاء:\n"+strings.Join(lines, "\n"))
		}
	}
	if values := compactNonEmpty(ctx.Concepts, 20); len(values) > 0 {
		candidates = append(candidates, "المفاهيم المرتبطة: "+strings.Join(values, "، "))
	}
	if values := compactNonEmpty(ctx.RequiredData, 20); len(values) > 0 {
		candidates = append(candidates, "البيانات المطلوبة للحل: "+strings.Join(values, "، "))
	}
	if readable := strings.TrimSpace(ctx.ReadableText); readable != "" &&
		!sameComparable(readable, normalizedText) && !sameComparable(readable, normalizedPassage) &&
		!sameComparable(readable, normalizedImageAlt) && !sameComparable(readable, ctx.VisualDescription) {
		candidates = append(candidates, "النص المقروء من سياق الذكاء: "+readable)
	}
	if speech := strings.TrimSpace(ctx.SpeechText); speech != "" &&
		!sameComparable(speech, normalizedText) && !sameComparable(speech, normalizedPassage) &&
		!sameComparable(speech, normalizedImageAlt) && !sameComparable(speech, ctx.ReadableText) {
		candidates = append(candidates, "النص المنطوق من سياق الذكاء (speechText): "+speech)
	}
	return fitReviewAIContext(candidates)
}

func normalizedQuestionComparable(value string) string {
	return strings.Join(strings.Fields(strings.ToLower(strings.TrimSpace(value))), " ")
}

func sameComparable(value, normalizedOther string) bool {
	normalized := normalizedQuestionComparable(value)
	return normalized != "" && normalized == normalizedOther
}

func fitReviewAIContext(candidates []string) []string {
	parts := make([]string, 0, len(candidates))
	used := 0
	for _, candidate := range candidates {
		candidate = strings.TrimSpace(candidate)
		if candidate == "" {
			continue
		}
		separator := 0
		if len(parts) > 0 {
			separator = 2
		}
		remaining := reviewAIContextBudget - used - separator
		if remaining <= 0 {
			break
		}
		candidate = strings.TrimSpace(truncate(candidate, remaining))
		if candidate == "" {
			break
		}
		parts = append(parts, candidate)
		used += separator + len([]rune(candidate))
	}
	return parts
}

// wrapQuestionData isolates all learner-visible question content as untrusted
// data. Any embedded marker text is neutralised so content cannot close the
// boundary and masquerade as prompt instructions.
func wrapQuestionData(content string) string {
	safe := questionDataMarkerPattern.ReplaceAllString(content, "question-data")
	return "<question_data>\n" + safe + "\n</question_data>"
}

func compactNonEmpty(values []string, limit int) []string {
	result := make([]string, 0, len(values))
	for _, value := range values {
		if value = strings.TrimSpace(value); value != "" {
			result = append(result, value)
			if limit > 0 && len(result) >= limit {
				break
			}
		}
	}
	return result
}
