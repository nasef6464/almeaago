package formula

import (
	"context"
	"errors"
	"testing"
	"time"

	app "github.com/nasef6464/almeaago/internal/questionbank/application"
	domain "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestDisabledApprovalWorkerKeepsUnvalidatedCandidatesPending(t *testing.T) {
	validator, err := NewApprovalValidator("", 5*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	plain := domain.Question{CurrentVersion: 1, PathCode: "QDR", Version: domain.QuestionVersion{Version: 1, TextContent: "ما حاصل الجمع؟"}, Options: []domain.Option{{Index: 0, Text: "١٠"}}}
	if err := validator.ValidateApprovalMath(context.Background(), plain); err != nil {
		t.Fatalf("plain classified question must remain eligible: %v", err)
	}
	for _, tc := range []struct {
		name string
		edit func(*domain.Question)
	}{
		{"stem", func(q *domain.Question) { q.Version.TextContent = "$\\sin(س)$" }},
		{"passage", func(q *domain.Question) { q.Version.SourceMeta = []byte(`{"passage":"$x$"}`) }},
		{"hint", func(q *domain.Question) { q.Version.Hint = "$x$" }},
		{"option", func(q *domain.Question) { q.Options = []domain.Option{{Index: 0, Text: "$x$"}} }},
		{"encoded delimiter", func(q *domain.Question) { q.Version.TextContent = "&dollar;x&dollar;" }},
		{"missing path", func(q *domain.Question) { q.PathCode = "" }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			q := plain
			tc.edit(&q)
			if err := validator.ValidateApprovalMath(context.Background(), q); !errors.Is(err, app.ErrMathCheckUnavailable) {
				t.Fatalf("unvalidated candidate must not approve: %v", err)
			}
		})
	}
}
