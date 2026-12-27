package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	"strings"
	"testing"
)

func TestDuplicateTextWarningsPreserveMathScopeAndBlank(t *testing.T) {
	items := []question.StemDuplicateInput{
		{PathID: "p", SubjectID: "s", Text: "  $a<b$  "},
		{PathID: "p", SubjectID: "s", Text: "$a<b$"},
		{PathID: "p", SubjectID: "s", Text: "$a>b$"},
		{PathID: "p", SubjectID: "other", Text: "$a<b$"},
		{PathID: "p", SubjectID: "s", Text: " "},
		{PathID: "p", SubjectID: "s", Text: " "},
	}
	for i := range items {
		items[i].Text = sanitizeQuestionRichText(items[i].Text)
	}
	got := withinBatchStemWarnings(items)
	if len(got) != 2 || got[0].Index != 0 || got[1].Index != 1 {
		t.Fatalf("unexpected warnings %+v", got)
	}
}

type duplicateTestRepo struct {
	repoStub
	calls   int
	teacher string
	items   []question.StemDuplicateInput
}

func (r *duplicateTestRepo) FindDuplicateStemIndexes(_ context.Context, items []question.StemDuplicateInput, teacher string) ([]int, error) {
	r.calls++
	r.teacher = teacher
	r.items = items
	return []int{0}, nil
}
func TestDuplicateStemPreflightAuthorScopeAndValidation(t *testing.T) {
	r := &duplicateTestRepo{}
	actor := identity.User{ID: "10000000-0000-4000-8000-000000000001", Roles: []identity.Role{identity.RoleTeacher}}
	items := []question.StemDuplicateInput{{PathID: "20000000-0000-4000-8000-000000000001", SubjectID: "20000000-0000-4000-8000-000000000002", Text: "  Compare $x<y$  "}}
	s := NewServiceWithAuthorScope(r, scopeStub{allowed: false})
	if _, _, err := s.DuplicateStemWarnings(context.Background(), actor, items); !errors.Is(err, ErrForbidden) || r.calls != 0 {
		t.Fatalf("out of scope %v", err)
	}
	s = NewServiceWithAuthorScope(r, scopeStub{allowed: true})
	got, incomplete, err := s.DuplicateStemWarnings(context.Background(), actor, items)
	if err != nil || incomplete || r.calls != 1 || r.teacher != actor.ID || len(got) != 1 || !got[0].Existing || r.items[0].Text != sanitizeQuestionRichText(items[0].Text) {
		t.Fatalf("bad preflight %+v %v", got, err)
	}
	if _, _, err = s.DuplicateStemWarnings(context.Background(), actor, make([]question.StemDuplicateInput, 101)); !errors.Is(err, ErrInvalidInput) || r.calls != 1 {
		t.Fatalf("oversize %v", err)
	}
}

type failingDuplicateImportRepo struct{ *importRepoStub }

func (r failingDuplicateImportRepo) FindDuplicateStemIndexes(ctx context.Context, items []question.StemDuplicateInput, _ string) ([]int, error) {
	return nil, errors.New("synthetic query timeout")
}
func TestImportAdvisoryFailureDoesNotInvalidateManifest(t *testing.T) {
	hash := strings.Repeat("a", 64)
	svc, repo := importServiceFixture(hash)
	svc.repo = failingDuplicateImportRepo{repo}
	item := validImportItem(hash)
	item.Version.TextContent = "written example"
	input := ImportBatchInput{BatchID: "BATCH-ADVISORY", DryRun: true, Items: []ImportItemInput{item}}
	got, err := svc.Import(context.Background(), importAdmin(), input)
	if err != nil || got.Status != "PASS" || !got.WarningsUnavailable || !repo.preflightSaved {
		t.Fatalf("advice blocked import %+v %v", got, err)
	}
	input.DryRun = false
	got, err = svc.Import(context.Background(), importAdmin(), input)
	if err != nil || got.Status != "IMPORTED" || len(repo.written) != 1 {
		t.Fatalf("manifest invalidated %+v %v", got, err)
	}
}
func TestShortStemSkipsBankWithoutDroppingBatchWarnings(t *testing.T) {
	r := &duplicateTestRepo{}
	items := []question.StemDuplicateInput{{Text: "x"}, {Text: "x"}}
	got, incomplete := stemWarnings(context.Background(), r, items, "")
	if !incomplete || r.calls != 0 || len(got) != 2 || !got[0].WithinBatch {
		t.Fatalf("short stem %+v %v", got, incomplete)
	}
}
