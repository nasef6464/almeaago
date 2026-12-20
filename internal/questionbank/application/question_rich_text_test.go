package application

import (
	"strings"
	"testing"
)

func TestQuestionRichTextPolicyPreservesMathAndSafeStructure(t *testing.T) {
	input := `<p>احسب $\\frac{1}{2}$ و \\(x^2\\)</p><ul><li><strong>خيار</strong></li></ul><table><tr><th scope="col">س</th></tr></table>`
	got := sanitizeQuestionRichText(input)
	for _, want := range []string{`$\\frac{1}{2}$`, `\\(x^2\\)`, `<strong>خيار</strong>`, `scope="col"`} {
		if !strings.Contains(got, want) {
			t.Fatalf("missing %q in %q", want, got)
		}
	}
}

func TestQuestionRichTextPolicyStripsExecutableMarkupAndStyling(t *testing.T) {
	input := `<p onclick="alert(1)">نص</p><script>alert(2)</script><img src="x" onerror="alert(3)"><a href="javascript:alert(4)">رابط</a><span style="color:red">x</span><iframe src="https://evil.example"></iframe>`
	got := sanitizeQuestionRichText(input)
	lower := strings.ToLower(got)
	for _, forbidden := range []string{"script", "onclick", "onerror", "javascript:", "style=", "iframe"} {
		if strings.Contains(lower, forbidden) {
			t.Fatalf("dangerous markup %q survived: %q", forbidden, got)
		}
	}
	if !strings.Contains(got, "نص") || !strings.Contains(got, "رابط") {
		t.Fatalf("safe text was lost: %q", got)
	}
}

func TestNormalizeVersionSanitizesAllRichTextFields(t *testing.T) {
	input := baseVersion()
	input.TextContent = `<p>سؤال <script>alert(1)</script>$x^2$</p>`
	input.Explanation = `<strong>شرح</strong><script>alert(2)</script>`
	input.Hint = `<a href="javascript:alert(3)">تلميح</a>`
	input.SolvingStrategy = `<span style="color:red">خطة</span>`
	input.Options[0].Text = `<b>خيار</b><img src="x" onerror="alert(4)">`
	input.Options[1].Text = `خيار $y$`
	cmd, err := normalizeVersion(input)
	if err != nil {
		t.Fatal(err)
	}
	for _, value := range []string{cmd.TextContent, cmd.Explanation, cmd.Hint, cmd.SolvingStrategy, cmd.Options[0].Text} {
		if strings.Contains(strings.ToLower(value), "script") || strings.Contains(strings.ToLower(value), "onerror") || strings.Contains(strings.ToLower(value), "javascript:") || strings.Contains(strings.ToLower(value), "style=") {
			t.Fatalf("unsanitized rich text reached VersionCommand: %q", value)
		}
	}
	if !strings.Contains(cmd.TextContent, "$x^2$") || !strings.Contains(cmd.Options[0].Text, "<b>خيار</b>") || !strings.Contains(cmd.Options[1].Text, "$y$") {
		t.Fatalf("safe math/formatting was lost: %#v", cmd)
	}
}
