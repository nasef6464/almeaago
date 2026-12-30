package application

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	"github.com/nasef6464/almeaago/internal/platform/checkpoints"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type checkpointBankStub struct {
	version                 int
	scopePath, scopeSubject string
	calls                   int
}

func (s *checkpointBankStub) ResolvePlatformCheckpointQuestion(_ context.Context, _ identity.User, path, subject, id string) (question.ClassroomQuestion, error) {
	s.calls++
	if path != s.scopePath || subject != s.scopeSubject || id != "bank-1" {
		return question.ClassroomQuestion{}, errors.New("not accessible")
	}
	correct := 1
	return question.ClassroomQuestion{ID: id, Version: s.version, PathCode: "TAH-MATH", Passage: "canonical-passage", QuestionType: question.QuestionMCQ, TextContent: "canonical", CorrectOptionIndex: &correct, Options: []question.Option{{Index: 0, Text: "A"}, {Index: 1, Text: "B"}}}, nil
}

func TestCheckpointBankPinCanonicalAndImmutable(t *testing.T) {
	ctx := context.Background()
	bank := &checkpointBankStub{version: 2, scopePath: "path-1", scopeSubject: "subject-1"}
	svc := NewService(&repoStub{}).WithCheckpointBank(bank)
	actor := staffActor(identity.RoleAdmin)
	body := `{"text":"description","interactiveQuestions":[{"id":"checkpoint-1","sourceQuestionId":"bank-1","sourceQuestionVersion":2,"timestamp":10,"rewatchTimestamp":0,"actionOnFail":"continue","mustPass":true,"inlineQuestion":{"text":"tampered","options":["fake","fake2"],"correctOptionIndex":0}}]}`
	write := content.LessonWrite{LessonType: content.LessonVideo, PathID: "path-1", SubjectID: "subject-1", ContentText: body}
	resolved, err := svc.resolveCheckpointBankPins(ctx, actor, content.Lesson{}, write)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := checkpoints.Parse(resolved.ContentText)
	if err != nil || len(rows) != 1 {
		t.Fatalf("canonical definition: %v %v", rows, err)
	}
	if rows[0].SourceQuestionVersion != 2 || rows[0].InlineQuestion.Text != "canonical" || rows[0].InlineQuestion.PathCode != "TAH-MATH" || rows[0].InlineQuestion.Passage != "canonical-passage" || !rows[0].Correct(1) {
		t.Fatalf("tampered client won: %+v", rows[0])
	}
	first := rows[0].Fingerprint
	bank.version = 3
	old := content.Lesson{LessonType: content.LessonVideo, PathID: write.PathID, SubjectID: write.SubjectID, ContentText: resolved.ContentText, CheckpointPins: []content.LessonCheckpointPin{{CheckpointID: "checkpoint-1", QuestionID: "bank-1", QuestionVersion: 2}}}
	resolved2, err := svc.resolveCheckpointBankPins(ctx, actor, old, write)
	if err != nil {
		t.Fatal(err)
	}
	rows2, err := checkpoints.Parse(resolved2.ContentText)
	if err != nil || rows2[0].SourceQuestionVersion != 2 || rows2[0].Fingerprint != first || bank.calls != 1 {
		t.Fatalf("pin changed without reselect: %+v, %v", rows2, err)
	}
	var input map[string]any
	if err := json.Unmarshal([]byte(body), &input); err != nil {
		t.Fatal(err)
	}
	q := input["interactiveQuestions"].([]any)[0].(map[string]any)
	q["id"] = "checkpoint-reselected"
	q["sourceQuestionVersion"] = 3
	encoded, _ := json.Marshal(input)
	write.ContentText = string(encoded)
	resolved3, err := svc.resolveCheckpointBankPins(ctx, actor, old, write)
	if err != nil {
		t.Fatal(err)
	}
	rows3, err := checkpoints.Parse(resolved3.ContentText)
	if err != nil || rows3[0].SourceQuestionVersion != 3 || rows3[0].Fingerprint == first {
		t.Fatalf("reselection did not update pin: %+v, %v", rows3, err)
	}
	write.PathID = "wrong-path"
	if _, err := svc.resolveCheckpointBankPins(ctx, actor, old, write); err == nil {
		t.Fatal("cross-path pin accepted")
	}
}

func TestLegacyCheckpointIsNotAssignedInventedSource(t *testing.T) {
	ctx := context.Background()
	bank := &checkpointBankStub{}
	svc := NewService(&repoStub{}).WithCheckpointBank(bank)
	body := validCheckpointBody
	old := content.Lesson{LessonType: content.LessonVideo, PathID: "p", SubjectID: "s", ContentText: body}
	write := content.LessonWrite{LessonType: content.LessonVideo, PathID: "p", SubjectID: "s", ContentText: body}
	resolved, err := svc.resolveCheckpointBankPins(ctx, staffActor(identity.RoleAdmin), old, write)
	if err != nil || resolved.ContentText != body || bank.calls != 0 {
		t.Fatalf("legacy changed: %s %v", resolved.ContentText, err)
	}
	if _, err := svc.resolveCheckpointBankPins(ctx, staffActor(identity.RoleAdmin), content.Lesson{}, write); err == nil {
		t.Fatal("new inline duplicate accepted")
	}
}

func TestCheckpointBankPinRejectsStaleDisplayedVersion(t *testing.T) {
	ctx := context.Background()
	bank := &checkpointBankStub{version: 2, scopePath: "path-1", scopeSubject: "subject-1"}
	svc := NewService(&repoStub{}).WithCheckpointBank(bank)
	body := `{"interactiveQuestions":[{"id":"checkpoint-1","sourceQuestionId":"bank-1","sourceQuestionVersion":1,"timestamp":10,"rewatchTimestamp":0,"actionOnFail":"continue","mustPass":true}]}`
	for _, tc := range []struct {
		name, body string
		err        error
	}{
		{"stale", body, content.ErrVersionConflict},
		{"forged", strings.Replace(body, `"sourceQuestionVersion":1`, `"sourceQuestionVersion":999`, 1), content.ErrVersionConflict},
		{"missing", strings.Replace(body, `"sourceQuestionVersion":1,`, "", 1), ErrInvalidInput},
		{"zero", strings.Replace(body, `"sourceQuestionVersion":1`, `"sourceQuestionVersion":0`, 1), ErrInvalidInput},
	} {
		t.Run(tc.name, func(t *testing.T) {
			write := content.LessonWrite{LessonType: content.LessonVideo, PathID: "path-1", SubjectID: "subject-1", ContentText: tc.body}
			if _, err := svc.resolveCheckpointBankPins(ctx, staffActor(identity.RoleAdmin), content.Lesson{}, write); !errors.Is(err, tc.err) {
				t.Fatalf("invalid displayed version accepted or wrong error: %v", err)
			}
		})
	}
}
