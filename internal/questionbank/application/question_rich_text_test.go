package application

import (
	"encoding/json"
	"html"
	"strings"
	"testing"
)

func TestQuestionRichTextPolicyPreservesMathAndSafeStructure(t *testing.T) {
	input := `<p>احسب $\frac{1}{2}$ و \(x^2\)</p><ul><li><strong>خيار</strong></li></ul><table><tr><th scope="col">س</th></tr></table>`
	got := sanitizeQuestionRichText(input)
	for _, want := range []string{`$\frac{1}{2}$`, `\(x^2\)`, `<strong>خيار</strong>`, `scope="col"`} {
		if !strings.Contains(got, want) {
			t.Fatalf("missing %q in %q", want, got)
		}
	}
}

func TestQuestionRichTextPolicyProtectsLatexComparisonsAndMatrices(t *testing.T) {
	cases := []struct {
		name      string
		input     string
		encodedAt string
	}{
		{"plain comparison", `إذا كان س < 5 و س > 2`, `س &lt; 5 و س &gt; 2`},
		{"math comparison", `قارن بين $a<b$ و $c>d$`, `$a&lt;b$ و $c&gt;d$`},
		{"pmatrix ampersand", `$\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}$`, `$\begin{pmatrix} 1 &amp; 2 \\ 3 &amp; 4 \end{pmatrix}$`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := sanitizeQuestionRichText(tc.input)
			if html.UnescapeString(got) != tc.input {
				t.Fatalf("text was truncated or rewritten: got %q, decoded %q, want %q", got, html.UnescapeString(got), tc.input)
			}
			if !strings.Contains(got, tc.encodedAt) {
				t.Fatalf("protected source %q missing from %q", tc.encodedAt, got)
			}
		})
	}
}

func TestQuestionRichTextPolicyKeepsMarkupInsideMathInert(t *testing.T) {
	input := `$<script>alert(1)</script>$ و $<img src=x onerror=alert(2)>$ و $<a href="javascript:alert(3)">x</a>$`
	got := sanitizeQuestionRichText(input)
	lower := strings.ToLower(got)
	for _, rawTag := range []string{"<script", "<img", "<a ", "href=\"", "href='"} {
		if strings.Contains(lower, rawTag) {
			t.Fatalf("active markup %q survived inside math: %q", rawTag, got)
		}
	}
	if !strings.Contains(html.UnescapeString(got), "<script>alert(1)</script>") {
		t.Fatalf("math text should stay inert text rather than disappear: %q", got)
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

func TestNormalizeVersionSanitizesSourceMetaPassageAndPreservesOtherMeta(t *testing.T) {
	input := baseVersion()
	input.SourceMeta = json.RawMessage(`{"documentCode":"DOC-1","passage":"<p>القيمة $a<b$ و <script>alert(1)</script></p>","learnerPresentation":{"showQuestionNumber":false}}`)
	cmd, err := normalizeVersion(input)
	if err != nil {
		t.Fatal(err)
	}
	var meta map[string]json.RawMessage
	if err := json.Unmarshal(cmd.SourceMeta, &meta); err != nil {
		t.Fatal(err)
	}
	var passage string
	if err := json.Unmarshal(meta["passage"], &passage); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(strings.ToLower(passage), "<script") || !strings.Contains(passage, "$a&lt;b$") {
		t.Fatalf("passage was not safely protected: %q", passage)
	}
	if string(meta["documentCode"]) != `"DOC-1"` || meta["learnerPresentation"] == nil {
		t.Fatalf("other source metadata was lost: %s", cmd.SourceMeta)
	}
}

func TestQuestionRichTextSanitizationIsIdempotent(t *testing.T) {
	inputs := []string{
		`$a<b$ و $c>d$`,
		`$\begin{pmatrix} 1 & 2 \\ 3 & 4 \end{pmatrix}$`,
		`إذا كان س < 5 و س > 2`,
	}
	for _, input := range inputs {
		once := sanitizeQuestionRichText(input)
		twice := sanitizeQuestionRichText(once)
		if twice != once {
			t.Fatalf("sanitization changed on second pass for %q: once %q, twice %q", input, once, twice)
		}
	}
}

func TestQuestionRichTextPrimeNotationSurvivesResave(t *testing.T) {
	const plain = `الشرح \(f'(x)\) و \(a<b\).`
	stored := sanitizeQuestionRichText(plain)
	if !strings.Contains(stored, `&#39;`) || html.UnescapeString(stored) != plain {
		t.Fatalf("unexpected initial save: %q", stored)
	}
	for _, entity := range []string{"&#39;", "&#x27;", "&#X027;", "&#00039;", "&apos;"} {
		encoded := strings.Replace(stored, "&#39;", entity, 1)
		if again := sanitizeQuestionRichText(encoded); again != stored {
			t.Errorf("resave of %q: got %q, want %q", entity, again, stored)
		}
	}
}

func TestQuestionRichTextComparisonAndQuotedMathRoundTrip(t *testing.T) {
	for _, input := range []string{"a<b", "a <b", "a<b²", "a <b₃", "𝑥<b", "س <b′", "<p>a <b²</p>", "س<ص", "x<y, z>q", "<p>a<b</p>", "$\\text{\"abc\"}$", "$f(\"س\")$", "$a<b$", "س < ٥"} {
		saved := sanitizeQuestionRichText(input)
		if html.UnescapeString(saved) != input {
			t.Fatalf("math source %q truncated/replaced: %q", input, saved)
		}
		if again := sanitizeQuestionRichText(saved); again != saved {
			t.Fatalf("resave changed %q to %q", saved, again)
		}
	}
	for _, entity := range []string{"&#34;", "&#x22;", "&#X022;", "&#00034;", "&quot;", "&QUOT;"} {
		raw := "$\\text{" + entity + "abc" + entity + "}$"
		got := sanitizeQuestionRichText(raw)
		if html.UnescapeString(got) != "$\\text{\"abc\"}$" || sanitizeQuestionRichText(got) != got {
			t.Fatalf("quote %q: %q", entity, got)
		}
	}
	for _, input := range []string{"<p title=\"a<b\">x<b>y</b></p>", "a<b<script>alert(1)</script>", "<p><strong>Nested</strong><img src=x onerror=alert(1)><script>alert(2)</script></p>", "<a href=\"javascript:alert(3)\">link</a>"} {
		got := sanitizeQuestionRichText(input)
		if strings.Contains(got, "<script") || strings.Contains(got, "onerror") || strings.Contains(got, "javascript:") {
			t.Fatalf("unsafe markup: %q", got)
		}
	}
	if got := sanitizeQuestionRichText("<p><strong>Nested</strong></p>"); got != "<p><strong>Nested</strong></p>" {
		t.Fatalf("lost rich markup: %q", got)
	}
}

func TestQuestionRichTextPolicyPreservesIsolatedComparison(t *testing.T) {
	input := `<bdi dir="ltr" onclick="alert(1)" style="color:red">&gt;</bdi>`
	got := sanitizeQuestionRichText(input)
	if got != `<bdi dir="ltr">&gt;</bdi>` {
		t.Fatalf("expected safe isolate, got %q", got)
	}
	if again := sanitizeQuestionRichText(got); again != got {
		t.Fatalf("safe isolate changed on resave: %q", again)
	}
	if strings.Contains(sanitizeQuestionRichText(`<bdi dir="javascript">س</bdi>`), "javascript") {
		t.Fatal("invalid direction allowed")
	}
}

func TestNormalizeVersionCanonicalDifficulty(t *testing.T) {
	for _, pair := range [][2]string{{" Easy ", "easy"}, {"mEDium", "medium"}, {"HARD", "hard"}, {"", ""}, {"legacy", "legacy"}} {
		in := baseVersion()
		in.Difficulty = pair[0]
		cmd, err := normalizeVersion(in)
		if err != nil || cmd.Difficulty != pair[1] {
			t.Fatalf("%q => %q, err=%v", pair[0], cmd.Difficulty, err)
		}
	}
}
