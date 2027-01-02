package application

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func TestDailySpeedDrillCarriesNoKeyOrTrick(t *testing.T) {
	service := NewService(&repoStub{}, &questionReaderStub{})
	now := time.Date(2026, 12, 31, 12, 0, 0, 0, time.UTC)
	day, err := service.DailySpeedDrill(context.Background(), learner("student-1"), now)
	if err != nil {
		t.Fatal(err)
	}
	if day.DateKey != "2026-12-31" || len(day.Questions) != 5 {
		t.Fatalf("unexpected drill day: %#v", day)
	}
	for _, question := range day.Questions {
		if len(question.Options) != 4 || question.Question == "" {
			t.Fatalf("incomplete drill question: %#v", question)
		}
	}
	raw, err := json.Marshal(day)
	if err != nil {
		t.Fatal(err)
	}
	payload := string(raw)
	for _, secret := range []string{"correctAnswerIndex", "correctOptionIndex", "speedTrick"} {
		if strings.Contains(payload, secret) {
			t.Fatalf("drill payload leaked %q: %s", secret, payload)
		}
	}
	for _, item := range speedDrillItemsFor(day.DateKey) {
		if strings.Contains(payload, item.speedTrick) {
			t.Fatalf("drill payload leaked trick for %s", item.question.ID)
		}
	}
	if _, err := service.DailySpeedDrill(context.Background(), identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}, now); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden for non-student, got %v", err)
	}
}

func TestGradeSpeedDrillScoresOnServerAndRevealsAfterSubmission(t *testing.T) {
	service := NewService(&repoStub{}, &questionReaderStub{})
	now := time.Date(2026, 12, 31, 12, 0, 0, 0, time.UTC)
	day, err := service.DailySpeedDrill(context.Background(), learner("student-1"), now)
	if err != nil {
		t.Fatal(err)
	}
	items := speedDrillItemsFor(day.DateKey)
	answers := make([]int, len(items))
	for i, item := range items {
		answers[i] = item.correctIndex
	}
	answers[0] = -1 // timed out
	result, err := service.GradeSpeedDrill(context.Background(), learner("student-1"), now, learning.SpeedDrillGradeWrite{
		DateKey: day.DateKey, Answers: answers,
	})
	if err != nil {
		t.Fatal(err)
	}
	if result.Score != 4 || result.TotalQuestions != 5 || len(result.Items) != 5 {
		t.Fatalf("unexpected grade: %#v", result)
	}
	if !result.Recorded {
		t.Fatalf("first submission must be the recorded attempt: %#v", result)
	}
	if result.Items[0].Correct || result.Items[0].CorrectOptionIndex != items[0].correctIndex || result.Items[0].SpeedTrick == "" {
		t.Fatalf("post-submission reveal missing: %#v", result.Items[0])
	}
}

func TestGradeSpeedDrillRejectsOtherDayAndBadAnswers(t *testing.T) {
	service := NewService(&repoStub{}, &questionReaderStub{})
	now := time.Date(2026, 12, 31, 12, 0, 0, 0, time.UTC)
	for _, write := range []learning.SpeedDrillGradeWrite{
		{DateKey: "2026-12-30", Answers: []int{0, 0, 0, 0, 0}},
		{DateKey: "2027-01-01", Answers: []int{0, 0, 0, 0, 0}},
		{DateKey: "2026-12-31", Answers: []int{0, 0, 0, 0}},
		{DateKey: "2026-12-31", Answers: []int{0, 0, 0, 0, 4}},
		{DateKey: "2026-12-31", Answers: []int{0, 0, 0, 0, -2}},
	} {
		if _, err := service.GradeSpeedDrill(context.Background(), learner("student-1"), now, write); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("expected invalid input for %#v, got %v", write, err)
		}
	}
}

func TestSpeedDrillDateKeyUsesRiyadhDay(t *testing.T) {
	// 21:30 UTC is already the next day in Riyadh (UTC+3).
	now := time.Date(2026, 12, 31, 21, 30, 0, 0, time.UTC)
	if got := speedDrillDateKey(now); got != "2027-01-01" {
		t.Fatalf("expected Riyadh date key 2027-01-01, got %s", got)
	}
}

func TestGradeSpeedDrillReplayReturnsOriginalAttemptNotOracle(t *testing.T) {
	repo := &repoStub{}
	service := NewService(repo, &questionReaderStub{})
	ctx := context.Background()
	now := time.Date(2026, 12, 31, 12, 0, 0, 0, time.UTC)
	day, err := service.DailySpeedDrill(ctx, learner("student-1"), now)
	if err != nil {
		t.Fatal(err)
	}
	if day.Attempt != nil {
		t.Fatalf("attempt before submission: %#v", day.Attempt)
	}
	first, err := service.GradeSpeedDrill(ctx, learner("student-1"), now, learning.SpeedDrillGradeWrite{
		DateKey: day.DateKey, Answers: []int{0, 0, 0, 0, 0},
	})
	if err != nil {
		t.Fatal(err)
	}
	if !first.Recorded {
		t.Fatalf("first submission not recorded: %#v", first)
	}
	// Replay with the now-revealed key: must return the original attempt,
	// never a re-graded perfect score.
	items := speedDrillItemsFor(day.DateKey)
	key := make([]int, len(items))
	for i, item := range items {
		key[i] = item.correctIndex
	}
	replay, err := service.GradeSpeedDrill(ctx, learner("student-1"), now, learning.SpeedDrillGradeWrite{
		DateKey: day.DateKey, Answers: key,
	})
	if err != nil {
		t.Fatal(err)
	}
	if replay.Recorded || replay.Score != first.Score {
		t.Fatalf("replay re-graded instead of returning original: first=%#v replay=%#v", first, replay)
	}
	for i := range first.Items {
		if replay.Items[i] != first.Items[i] {
			t.Fatalf("replay item %d differs: %#v vs %#v", i, replay.Items[i], first.Items[i])
		}
	}
	// Today's drill now carries the saved attempt for review/reload.
	day, err = service.DailySpeedDrill(ctx, learner("student-1"), now)
	if err != nil {
		t.Fatal(err)
	}
	if day.Attempt == nil || day.Attempt.Recorded || day.Attempt.Score != first.Score {
		t.Fatalf("saved attempt missing from today: %#v", day.Attempt)
	}
	// Another student still has no attempt and grades independently.
	other, err := service.DailySpeedDrill(ctx, learner("student-2"), now)
	if err != nil {
		t.Fatal(err)
	}
	if other.Attempt != nil {
		t.Fatalf("attempt leaked across students: %#v", other.Attempt)
	}
}

func TestGradeSpeedDrillStoreFailureRevealsNothing(t *testing.T) {
	repo := &repoStub{speedErr: errors.New("store unavailable")}
	service := NewService(repo, &questionReaderStub{})
	now := time.Date(2026, 12, 31, 12, 0, 0, 0, time.UTC)
	result, err := service.GradeSpeedDrill(context.Background(), learner("student-1"), now, learning.SpeedDrillGradeWrite{
		DateKey: "2026-12-31", Answers: []int{0, 0, 0, 0, 0},
	})
	if err == nil {
		t.Fatal("expected store failure")
	}
	if len(result.Items) != 0 || result.Score != 0 {
		t.Fatalf("key revealed despite store failure: %#v", result)
	}
}
