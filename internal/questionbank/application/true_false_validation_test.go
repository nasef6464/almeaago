package application

import (
	"context"
	"errors"
	"strings"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestTrueFalseVersionRequiresExactlyTwoOptions(t *testing.T) {
	for _, tc := range []struct {
		name    string
		options []OptionInput
		key     *int
		valid   bool
	}{
		{"two", []OptionInput{{Text: "True"}, {Text: "False"}}, intPtr(1), true},
		{"two draft without key", []OptionInput{{Text: "True"}, {Text: "False"}}, nil, true},
		{"one", []OptionInput{{Text: "True"}}, intPtr(0), false},
		{"three", []OptionInput{{Text: "True"}, {Text: "False"}, {Text: "Other"}}, intPtr(0), false},
		{"four with third key", []OptionInput{{Text: "True"}, {Text: "False"}, {Text: "Other"}, {Text: "Extra"}}, intPtr(2), false},
		{"out of bounds", []OptionInput{{Text: "True"}, {Text: "False"}}, intPtr(2), false},
		{"negative key", []OptionInput{{Text: "True"}, {Text: "False"}}, intPtr(-1), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			v := baseVersion()
			v.QuestionType = question.QuestionTrueFalse
			v.Options = tc.options
			v.CorrectOptionIndex = tc.key
			got, err := normalizeVersion(v)
			if tc.valid {
				if err != nil || len(got.Options) != 2 {
					t.Fatalf("two choices: %+v %v", got.Options, err)
				}
			} else if !errors.Is(err, ErrInvalidInput) {
				t.Fatalf("invalid arity/key accepted: %+v %v", got.Options, err)
			}
		})
	}
	v := baseVersion()
	v.Options = []OptionInput{{Text: "A"}, {Text: "B"}, {Text: "C"}, {Text: "D"}}
	v.CorrectOptionIndex = intPtr(2)
	if _, err := normalizeVersion(v); err != nil {
		t.Fatalf("four MCQ options must remain supported: %v", err)
	}
}

func TestTrueFalseEmbeddedCompatibilityAndApproval(t *testing.T) {
	v := baseVersion()
	v.QuestionType = question.QuestionTrueFalse
	v.OptionsEmbeddedInImage = true
	v.ImageAssetID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
	v.Explanation = "Reviewed explanation"
	v.Options = nil
	v.AIContext = []byte(`{"optionTexts":["True","False"]}`)
	normalized, err := normalizeVersion(v)
	if err != nil || len(normalized.Options) != 2 {
		t.Fatalf("two legacy positions: %+v %v", normalized.Options, err)
	}
	v.AIContext = []byte(`{"optionTexts":["True","False","Other"]}`)
	if _, err = normalizeVersion(v); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("three legacy positions accepted: %v", err)
	}

	row := question.Question{Version: question.QuestionVersion{QuestionType: question.QuestionTrueFalse, CorrectOptionIndex: intPtr(1)}, Options: []question.Option{{Index: 0}, {Index: 1}}}
	if err = validatePublishable(row); err != nil {
		t.Fatalf("valid two-option publication: %v", err)
	}
	row.Options = append(row.Options, question.Option{Index: 2})
	if err = validatePublishable(row); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("malformed historical pending row approved: %v", err)
	}
	row.Options = row.Options[:2]
	row.Version.CorrectOptionIndex = intPtr(2)
	if err = validatePublishable(row); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid historical key approved: %v", err)
	}
	row.Version.CorrectOptionIndex = intPtr(1)
	row.Options[1].Index = 2
	if err = validatePublishable(row); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("missing keyed index approved: %v", err)
	}
}

func TestTrueFalseInvalidArityCannotWriteViaAuthorOrImport(t *testing.T) {
	ctx := context.Background()
	v := baseVersion()
	v.QuestionType = question.QuestionTrueFalse
	v.Options = append(v.Options, OptionInput{Text: "extra"})
	repo := &repoStub{current: question.Question{
		ID: "11111111-1111-4111-8111-111111111111", CurrentVersion: 1, WorkflowStatus: question.WorkflowPendingReview, OwnerType: question.OwnerPlatform,
		Version: question.QuestionVersion{QuestionType: question.QuestionTrueFalse, CorrectOptionIndex: intPtr(1)}, Options: []question.Option{{Index: 0}, {Index: 1}, {Index: 2}},
	}}
	svc := NewService(repo)
	admin := actor(identity.RoleAdmin)
	if _, err := svc.Create(ctx, admin, CreateInput{QuestionCode: "TF-INVALID", Version: v}); !errors.Is(err, ErrInvalidInput) || repo.create.QuestionCode != "" {
		t.Fatalf("invalid create wrote a row: %v", err)
	}
	if _, err := svc.AppendVersion(ctx, admin, repo.current.ID, 1, v); !errors.Is(err, ErrInvalidInput) || repo.appendCall {
		t.Fatalf("invalid revision wrote a row: %v", err)
	}
	if _, err := svc.SetWorkflow(ctx, admin, repo.current.ID, WorkflowInput{ExpectedCurrentVersion: 1, Status: question.WorkflowApproved}); !errors.Is(err, ErrInvalidInput) || repo.workflowCall {
		t.Fatalf("invalid pending row approved: %v", err)
	}
	hash := strings.Repeat("a", 64)
	importSvc, importRepo := importServiceFixture(hash)
	item := validImportItem(hash)
	item.Version.QuestionType = question.QuestionTrueFalse
	item.Version.Options = append(item.Version.Options, OptionInput{Text: "extra"})
	got, err := importSvc.Import(ctx, importAdmin(), ImportBatchInput{BatchID: "TF-INVALID", DryRun: true, Items: []ImportItemInput{item}})
	if err != nil || got.Status != "INVALID" || len(got.Issues) != 1 || got.Issues[0].Code != "INVALID_QUESTION" || importRepo.preflightSaved || len(importRepo.written) != 0 {
		t.Fatalf("invalid binary import accepted: %+v %v", got, err)
	}
}
