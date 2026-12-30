package application

import (
	"context"
	"errors"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	"strings"
	"testing"
)

func TestDuplicateVisibleTextChoices(t *testing.T) {
	for _, tc := range []struct {
		name    string
		opts    []OptionInput
		invalid bool
	}{
		{"same", []OptionInput{{Text: "١٢"}, {Text: "١٢"}}, true},
		{"trimmed", []OptionInput{{Text: "١٢ "}, {Text: " ١٢"}}, true},
		{"case meaningful", []OptionInput{{Text: "A"}, {Text: "a"}}, false},
		{"different figure", []OptionInput{{Text: "رسم", AssetID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}, {Text: "رسم", AssetID: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			v := baseVersion()
			v.Options = tc.opts
			v.CorrectOptionIndex = intPtr(0)
			_, err := normalizeVersion(v)
			if tc.invalid != errors.Is(err, ErrInvalidInput) || (!tc.invalid && err != nil) {
				t.Fatalf("normalize error %v; expected invalid=%v", err, tc.invalid)
			}
			row := question.Question{Version: question.QuestionVersion{QuestionType: v.QuestionType, CorrectOptionIndex: intPtr(0)}}
			for i, opt := range tc.opts {
				row.Options = append(row.Options, question.Option{Index: i, Text: opt.Text, AssetID: opt.AssetID})
			}
			err = validatePublishable(row)
			if tc.invalid != errors.Is(err, ErrInvalidInput) || (!tc.invalid && err != nil) {
				t.Fatalf("publish error %v; expected invalid=%v", err, tc.invalid)
			}
		})
	}
}

func TestDuplicateVisibleTextCannotWriteViaAuthorOrImport(t *testing.T) {
	ctx := context.Background()
	v := baseVersion()
	v.Options = []OptionInput{{Text: "١٢"}, {Text: "١٢"}}
	v.CorrectOptionIndex = intPtr(0)
	repo := &repoStub{current: question.Question{
		ID: "11111111-1111-4111-8111-111111111111", CurrentVersion: 1, WorkflowStatus: question.WorkflowPendingReview, OwnerType: question.OwnerPlatform,
		Version: question.QuestionVersion{QuestionType: question.QuestionMCQ, CorrectOptionIndex: intPtr(0)},
		Options: []question.Option{{Index: 0, Text: "١٢"}, {Index: 1, Text: "١٢"}},
	}}
	svc := NewService(repo)
	admin := actor(identity.RoleAdmin)
	if _, err := svc.Create(ctx, admin, CreateInput{QuestionCode: "DUP-TEXT", Version: v}); !errors.Is(err, ErrInvalidInput) || repo.create.QuestionCode != "" {
		t.Fatalf("invalid create: %v", err)
	}
	if _, err := svc.AppendVersion(ctx, admin, repo.current.ID, 1, v); !errors.Is(err, ErrInvalidInput) || repo.appendCall {
		t.Fatalf("invalid append: %v", err)
	}
	if _, err := svc.SetWorkflow(ctx, admin, repo.current.ID, WorkflowInput{ExpectedCurrentVersion: 1, Status: question.WorkflowApproved}); !errors.Is(err, ErrInvalidInput) || repo.workflowCall {
		t.Fatalf("invalid approval: %v", err)
	}
	hash := strings.Repeat("a", 64)
	importSvc, importRepo := importServiceFixture(hash)
	item := validImportItem(hash)
	item.Version.Options = v.Options
	item.Version.CorrectOptionIndex = intPtr(0)
	got, err := importSvc.Import(ctx, importAdmin(), ImportBatchInput{BatchID: "DUP-TEXT", DryRun: true, Items: []ImportItemInput{item}})
	if err != nil || got.Status != "INVALID" || len(got.Issues) != 1 || got.Issues[0].Code != "INVALID_QUESTION" || importRepo.preflightSaved || len(importRepo.written) != 0 {
		t.Fatalf("invalid import accepted: %+v %v", got, err)
	}
}

func TestDuplicateChoiceRulePreservesHiddenAndEmbeddedChoices(t *testing.T) {
	v := baseVersion()
	v.CorrectOptionIndex = intPtr(0)
	v.Options = []OptionInput{{Text: "hidden"}, {Text: "hidden"}}
	v.SourceMeta = []byte(`{"learnerPresentation":{"showOptionLabels":true,"showOptionText":false}}`)
	if _, err := normalizeVersion(v); err != nil {
		t.Fatalf("hidden choice labels: %v", err)
	}
	row := question.Question{Version: question.QuestionVersion{QuestionType: question.QuestionMCQ, CorrectOptionIndex: intPtr(0), SourceMeta: v.SourceMeta}, Options: []question.Option{{Index: 0, Text: "hidden"}, {Index: 1, Text: "hidden"}}}
	if err := validatePublishable(row); err != nil {
		t.Fatalf("hidden choice approval: %v", err)
	}
	v.SourceMeta = nil
	v.OptionsEmbeddedInImage = true
	v.ImageAssetID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
	v.Explanation = "Reviewed diagram explanation"
	if _, err := normalizeVersion(v); err != nil {
		t.Fatalf("embedded choice compatibility: %v", err)
	}
	row.Version.SourceMeta = nil
	row.Version.OptionsEmbeddedInImage = true
	row.Version.ImageAssetID = v.ImageAssetID
	row.Version.Explanation = v.Explanation
	if err := validatePublishable(row); err != nil {
		t.Fatalf("embedded choice approval: %v", err)
	}
}

func TestVisibleChoiceIdentityAndLegacyPresentation(t *testing.T) {
	const asset = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
	const hidden = `{"learnerPresentation":{"showOptionLabels":true,"showOptionText":false}}`
	const bad = `{"learnerPresentation":{"showOptionText":"invalid"}}`
	for _, tc := range []struct {
		name, meta, first, second, otherAsset string
		invalid                               bool
	}{
		{"same figure trimmed", "", "٤", " ٤ ", asset, true},
		{"same figure blank", "", "", "", asset, true},
		{"same UUID different casing", "", "٤", "٤", strings.ToUpper(asset), true},
		{"same figure distinct text", "", "٤", "٥", asset, false},
		{"figure and plain", "", "٤", "٤", "", false},
		{"hidden text same figure", hidden, "٤", "٥", asset, true},
		{"hidden text distinct figures", hidden, "٤", "٤", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", false},
		{"invalid legacy presentation", bad, "٤", "٥", asset, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			v := baseVersion()
			v.CorrectOptionIndex = intPtr(0)
			if tc.meta != "" {
				v.SourceMeta = []byte(tc.meta)
			}
			v.Options = []OptionInput{{Text: tc.first, AssetID: asset}, {Text: tc.second, AssetID: tc.otherAsset}}
			row := question.Question{Version: question.QuestionVersion{QuestionType: v.QuestionType, CorrectOptionIndex: intPtr(0), SourceMeta: v.SourceMeta}, Options: []question.Option{{Index: 0, Text: tc.first, AssetID: asset}, {Index: 1, Text: tc.second, AssetID: tc.otherAsset}}}
			_, err := normalizeVersion(v)
			for stage, got := range map[string]error{"normalize": err, "publish": validatePublishable(row)} {
				if tc.invalid && !errors.Is(got, ErrInvalidInput) || !tc.invalid && got != nil {
					t.Errorf("%s: got %v, want invalid=%v", stage, got, tc.invalid)
				}
			}
		})
	}
}

func TestLegacyMalformedPresentationCannotApproveDuplicateText(t *testing.T) {
	repo := &repoStub{current: question.Question{
		ID: "11111111-1111-4111-8111-111111111111", CurrentVersion: 1, WorkflowStatus: question.WorkflowPendingReview, OwnerType: question.OwnerPlatform,
		Version: question.QuestionVersion{QuestionType: question.QuestionMCQ, CorrectOptionIndex: intPtr(0), SourceMeta: []byte(`{"learnerPresentation":{"showOptionText":"invalid"}}`)},
		Options: []question.Option{{Index: 0, Text: "٤"}, {Index: 1, Text: " ٤ "}},
	}}
	_, err := NewService(repo).SetWorkflow(context.Background(), actor(identity.RoleAdmin), repo.current.ID, WorkflowInput{ExpectedCurrentVersion: 1, Status: question.WorkflowApproved})
	if !errors.Is(err, ErrInvalidInput) || repo.workflowCall {
		t.Fatalf("legacy approval: err=%v write=%v", err, repo.workflowCall)
	}
}
