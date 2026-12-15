package application

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// Batch mode: a newly published batch must not hide earlier published
// questions from the student; revealed earlier questions stay readable.
func TestStudentStateBatchKeepsPreviousPublishedQuestions(t *testing.T) {
	now := time.Date(2026, 12, 13, 9, 0, 0, 0, time.UTC)
	active := 5
	repo := &repoStub{
		session: realtime.Session{
			ID: "session-1", SchoolID: "school-1", ClassID: "class-1", SubjectID: "subject-1",
			TeacherID: "teacher-1", Status: realtime.SessionLive, PublishedMode: realtime.PublishedBatch,
			ActiveBatchID: "batch-2", ActiveQuestionOrdinal: &active,
		},
		participant: realtime.Participant{SessionID: "session-1", StudentID: "student-1", JoinedAt: &now},
	}
	rows := make([]question.ClassroomQuestion, 0, 8)
	for ordinal := 0; ordinal < 8; ordinal++ {
		batchID := "batch-1"
		if ordinal >= 5 {
			batchID = "batch-2"
		}
		pinned := realtime.PinnedQuestion{
			Ordinal: ordinal, BatchID: batchID,
			QuestionID: fmt.Sprintf("question-%d", ordinal), QuestionVersion: 1,
		}
		if ordinal < 7 {
			pinned.PublishedAt = &now
		}
		if ordinal == 0 {
			pinned.RevealedAt = &now
		}
		repo.pinned = append(repo.pinned, pinned)
		correct := 1
		rows = append(rows, question.ClassroomQuestion{
			ID: pinned.QuestionID, Version: 1, QuestionType: question.QuestionMCQ,
			TextContent: "q", CorrectOptionIndex: &correct, Explanation: "why",
			Options: []question.Option{{Index: 0, Text: "a"}, {Index: 1, Text: "b"}},
		})
	}
	service := NewService(repo, &orgStub{moduleEnabled: true, scopeOK: true, teacherOK: true, studentOK: true},
		&questionStub{rows: rows}, &eventStub{}, "pin-secret")

	state, err := service.StudentState(context.Background(), student(), "session-1")
	if err != nil {
		t.Fatal(err)
	}
	if len(state.Questions) != 7 {
		t.Fatalf("student sees %d questions, want 7 (previous batch kept, unpublished hidden): %+v",
			len(state.Questions), state.Questions)
	}
	for i, item := range state.Questions {
		if item.Ordinal != i {
			t.Fatalf("question %d has ordinal %d", i, item.Ordinal)
		}
		if item.Ordinal == 0 {
			if !item.Revealed || item.CorrectOptionIndex == nil {
				t.Fatalf("revealed previous question lost its key: %+v", item)
			}
		} else if item.CorrectOptionIndex != nil || item.Explanation != "" {
			t.Fatalf("unrevealed question %d leaked key/explanation", item.Ordinal)
		}
		wantActive := item.Ordinal >= 5
		if item.Active != wantActive || item.BatchID == "" {
			t.Fatalf("question %d active=%v batch=%q, want active=%v with batch id",
				item.Ordinal, item.Active, item.BatchID, wantActive)
		}
	}
}

// While a competition is still running, standings with names/results must
// not leave the service; only the respondent count is visible.
func TestCompetitionLeaderboardLockedWhileRunning(t *testing.T) {
	now := time.Date(2026, 12, 13, 9, 0, 0, 0, time.UTC)
	ends := now.Add(time.Minute)
	repo := &repoStub{
		session: liveSession(),
		competition: realtime.Competition{
			State: realtime.CompetitionState{
				SessionID: "session-1", ActiveBatchID: "batch-1", CompetitionEnabled: true,
				TimerStartedAt: &now, TimerEndsAt: &ends, Expired: false, ServerNow: now,
			},
			ParticipantCount: 2,
			Leaderboard: []realtime.CompetitionStanding{
				{StudentID: "student-1", StudentName: "طالب أول", Answered: 5, Correct: 5, Accuracy: 100, Score: 500},
				{StudentID: "student-2", StudentName: "طالب ثان", Answered: 5, Correct: 3, Accuracy: 60, Score: 300},
			},
		},
	}
	service := NewService(repo, &orgStub{moduleEnabled: true, scopeOK: true, teacherOK: true},
		&questionStub{}, &eventStub{}, "pin-secret")

	out, err := service.Competition(context.Background(), teacher(), "session-1")
	if err != nil {
		t.Fatal(err)
	}
	if len(out.Leaderboard) != 0 {
		t.Fatalf("leaderboard leaked while competition running: %+v", out.Leaderboard)
	}
	if out.ParticipantCount != 2 {
		t.Fatalf("respondent count = %d, want 2", out.ParticipantCount)
	}

	// After the teacher ends the competition (timer expired) standings show.
	repo.competition.State.Expired = true
	out, err = service.Competition(context.Background(), teacher(), "session-1")
	if err != nil {
		t.Fatal(err)
	}
	if len(out.Leaderboard) != 2 || out.Leaderboard[0].StudentName == "" {
		t.Fatalf("leaderboard hidden after competition ended: %+v", out.Leaderboard)
	}
}

// State reads resolve at most realtime.MaxSessionQuestions refs, so appends
// (30 at creation + batches of 20) must never push a session past that total:
// a session above the read bound would become unreadable for every role.
func TestAppendBatchNeverExceedsSessionQuestionReadBound(t *testing.T) {
	makeService := func(existing, batch int) (*Service, *repoStub, []string) {
		repo := &repoStub{session: liveSession()}
		for i := 0; i < existing; i++ {
			repo.pinned = append(repo.pinned, realtime.PinnedQuestion{
				Ordinal: i, BatchID: "batch-1",
				QuestionID: fmt.Sprintf("question-%d", i), QuestionVersion: 1,
			})
		}
		rows := make([]question.ClassroomQuestion, 0, batch)
		ids := make([]string, 0, batch)
		for i := 0; i < batch; i++ {
			id := fmt.Sprintf("new-question-%d", i)
			ids = append(ids, id)
			correct := 0
			rows = append(rows, question.ClassroomQuestion{
				ID: id, Version: 1, QuestionType: question.QuestionMCQ,
				CorrectOptionIndex: &correct,
				Options:            []question.Option{{Index: 0, Text: "a"}},
			})
		}
		service := NewService(repo, &orgStub{moduleEnabled: true, scopeOK: true, teacherOK: true},
			&questionStub{rows: rows}, &eventStub{}, "pin-secret")
		return service, repo, ids
	}

	// 190 existing + 20 new = 210 > 200 read bound: reject, write nothing.
	service, repo, ids := makeService(190, 20)
	_, err := service.AppendBatch(context.Background(), teacher(), "session-1",
		AppendBatchInput{Label: "دفعة", QuestionIDs: ids})
	if !errors.Is(err, realtime.ErrSessionQuestionLimit) {
		t.Fatalf("append past read bound err = %v, want ErrSessionQuestionLimit", err)
	}
	if repo.appendCalls != 0 {
		t.Fatalf("rejected append reached repository %d times", repo.appendCalls)
	}

	// 181 + 20 = 201 also exceeds; 180 + 20 = 200 exactly fits the read bound.
	service, repo, ids = makeService(181, 20)
	if _, err := service.AppendBatch(context.Background(), teacher(), "session-1",
		AppendBatchInput{QuestionIDs: ids}); !errors.Is(err, realtime.ErrSessionQuestionLimit) {
		t.Fatalf("append to 201 err = %v, want ErrSessionQuestionLimit", err)
	}
	if repo.appendCalls != 0 {
		t.Fatalf("rejected append reached repository %d times", repo.appendCalls)
	}
	service, repo, ids = makeService(180, 20)
	if _, err := service.AppendBatch(context.Background(), teacher(), "session-1",
		AppendBatchInput{QuestionIDs: ids}); err != nil {
		t.Fatalf("append to exactly %d must succeed: %v", realtime.MaxSessionQuestions, err)
	}
	if repo.appendCalls != 1 {
		t.Fatalf("accepted append reached repository %d times, want 1", repo.appendCalls)
	}
}
