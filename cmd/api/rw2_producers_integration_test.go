package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	learningrepo "github.com/nasef6464/almeaago/internal/learning/repository/postgres"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
	rewardsrepo "github.com/nasef6464/almeaago/internal/rewards/repository/postgres"
)

type noopAudit struct{}

func (noopAudit) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error { return nil }

type stubLessonRepo struct {
	completedAt time.Time
}

func (s *stubLessonRepo) GetLessonProgress(context.Context, string, string, learning.LessonProgressContext, string, string) (learning.LessonProgress, error) {
	return learning.LessonProgress{}, learning.ErrNotFound
}
func (s *stubLessonRepo) SaveVideoProgress(context.Context, string, string, learning.LessonProgressContext, string, string, int) (learning.LessonProgress, error) {
	return learning.LessonProgress{}, nil
}
func (s *stubLessonRepo) CompleteLesson(_ context.Context, _ string, lessonID string, ctxType learning.LessonProgressContext, courseID, topicID string) (learning.LessonProgress, error) {
	return learning.LessonProgress{
		LessonID:    lessonID,
		ContextType: ctxType,
		CourseID:    courseID,
		TopicID:     topicID,
		Status:      learning.LessonCompleted,
		CompletedAt: &s.completedAt,
	}, nil
}

type stubLessonContent struct{}

func (stubLessonContent) ResolveLessonProgressTarget(context.Context, string, string, string) (bool, string, int, error) {
	return true, "article", 0, nil
}
func (stubLessonContent) ResolveCourseLessonProgressTarget(context.Context, identity.User, string, string) (bool, string, int, error) {
	return true, "article", 0, nil
}

type stubAttemptRepo struct {
	score float64
	ev    learning.SubmissionEvidence
}

func (s *stubAttemptRepo) GetPublishedAccessContext(context.Context, string) (assessment.AccessContext, error) {
	return assessment.AccessContext{}, nil
}
func (s *stubAttemptRepo) DirectPlacementAccessContexts(context.Context, string) (bool, []assessment.AccessContext, error) {
	return false, nil, nil
}
func (s *stubAttemptRepo) FindDirectStart(context.Context, string, string, string) (assessment.Attempt, bool, error) {
	return assessment.Attempt{}, false, nil
}
func (s *stubAttemptRepo) Start(context.Context, string, string, string) (assessment.Attempt, error) {
	return assessment.Attempt{}, nil
}
func (s *stubAttemptRepo) GetAttempt(context.Context, string) (assessment.Attempt, error) {
	return assessment.Attempt{}, nil
}
func (s *stubAttemptRepo) SaveAnswer(context.Context, string, string, string, assessment.AnswerWrite) (assessment.Attempt, error) {
	return assessment.Attempt{}, nil
}
func (s *stubAttemptRepo) Submit(_ context.Context, _ string, attemptID, _ string) (assessment.Result, error) {
	return assessment.Result{AttemptID: attemptID, Score: s.score, Passed: s.score >= 60}, nil
}
func (s *stubAttemptRepo) GetResult(context.Context, string) (assessment.Result, error) {
	return assessment.Result{}, nil
}
func (s *stubAttemptRepo) ListResults(context.Context, string, int, int) (assessment.ResultPage, error) {
	return assessment.ResultPage{}, nil
}
func (s *stubAttemptRepo) GetResultDetail(context.Context, string, string) (assessment.ResultDetail, error) {
	return assessment.ResultDetail{}, nil
}
func (s *stubAttemptRepo) SingleShotSubmit(context.Context, string, string, assessment.SingleShotSubmissionRequest) (assessment.ResultDetail, error) {
	return assessment.ResultDetail{}, nil
}
func (s *stubAttemptRepo) LearningSubmissionEvidence(context.Context, string, string) (learning.SubmissionEvidence, error) {
	return s.ev, nil
}

func TestRW2ProductionProducersEndToEndPostgres(t *testing.T) {
	url := os.Getenv("REWARDS_TEST_DATABASE_URL")
	if url == "" {
		url = os.Getenv("DATABASE_URL")
	}
	if url == "" {
		t.Skip("REWARDS_TEST_DATABASE_URL / DATABASE_URL not set")
	}
	ctx := context.Background()
	db, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatalf("pgxpool.New: %v", err)
	}
	defer db.Close()

	suffix := fmt.Sprint(time.Now().UnixNano())
	var studentID, pathID, subjectID, skillID, qID, assessmentID, attempt1ID, attempt2ID string
	if err := db.QueryRow(ctx, `INSERT INTO users(email, name, password_hash) VALUES($1, 'rw2-e2e', 'not-a-login') RETURNING id::text`, "rw2e2e-"+suffix+"@example.invalid").Scan(&studentID); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO paths(code, name) VALUES($1, 'مسار') RETURNING id::text`, "P"+suffix).Scan(&pathID); err != nil {
		t.Fatalf("insert path: %v", err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO subjects(path_id, code, name) VALUES($1::uuid, $2, 'مادة') RETURNING id::text`, pathID, "S"+suffix).Scan(&subjectID); err != nil {
		t.Fatalf("insert subject: %v", err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO skills(subject_id, code, name, kind) VALUES($1::uuid, $2, 'مهارة', 'main') RETURNING id::text`, subjectID, "SK"+suffix).Scan(&skillID); err != nil {
		t.Fatalf("insert skill: %v", err)
	}
	qTx, err := db.Begin(ctx)
	if err != nil {
		t.Fatalf("begin qTx: %v", err)
	}
	defer qTx.Rollback(ctx)
	// MEAS mastered gate: >=5 evidence on >=5 distinct questions, so the
	// mastery producers below answer five distinct questions correctly.
	questionIDs := make([]string, 0, 5)
	for i := 0; i < 5; i++ {
		var id string
		if err := qTx.QueryRow(ctx, `INSERT INTO questions(question_code) VALUES($1) RETURNING id::text`, fmt.Sprintf("Q%d-%s", i, suffix)).Scan(&id); err != nil {
			t.Fatalf("insert question: %v", err)
		}
		if _, err := qTx.Exec(ctx, `INSERT INTO question_versions(question_id, version, question_type, text_content) VALUES($1::uuid, 1, 'mcq', 'سؤال اختبار')`, id); err != nil {
			t.Fatalf("insert question_version: %v", err)
		}
		questionIDs = append(questionIDs, id)
	}
	qID = questionIDs[0]
	evidenceFor := func(skill string) []learning.QuestionEvidence {
		out := make([]learning.QuestionEvidence, 0, len(questionIDs))
		for _, id := range questionIDs {
			out = append(out, learning.QuestionEvidence{QuestionID: id, QuestionVersion: 1, SkillIDs: []string{skill}, Answered: true, Correct: true})
		}
		return out
	}
	if err := qTx.QueryRow(ctx, `INSERT INTO assessments(assessment_code, current_version) VALUES($1, 1) RETURNING id::text`, "A-"+suffix).Scan(&assessmentID); err != nil {
		t.Fatalf("insert assessment: %v", err)
	}
	if _, err := qTx.Exec(ctx, `INSERT INTO assessment_versions(assessment_id, version, title, path_id, subject_id, assessment_kind, normal_mode) VALUES($1::uuid, 1, 'اختبار', $2::uuid, $3::uuid, 'normal', 'practice')`, assessmentID, pathID, subjectID); err != nil {
		t.Fatalf("insert assessment_version: %v", err)
	}
	if err := qTx.QueryRow(ctx, `INSERT INTO assessment_attempts(assessment_id, assessment_version, student_id, attempt_number, status, submitted_at) VALUES($1::uuid, 1, $2::uuid, 1, 'submitted', now()) RETURNING id::text`, assessmentID, studentID).Scan(&attempt1ID); err != nil {
		t.Fatalf("insert attempt1: %v", err)
	}
	if err := qTx.QueryRow(ctx, `INSERT INTO assessment_attempts(assessment_id, assessment_version, student_id, attempt_number, status, submitted_at) VALUES($1::uuid, 1, $2::uuid, 2, 'submitted', now()) RETURNING id::text`, assessmentID, studentID).Scan(&attempt2ID); err != nil {
		t.Fatalf("insert attempt2: %v", err)
	}
	if err := qTx.Commit(ctx); err != nil {
		t.Fatalf("commit qTx: %v", err)
	}

	rewardsSvc := rewardsapp.NewService(rewardsrepo.New(db, noopAudit{}))
	if _, err := rewardsSvc.SetNewGrantsEnabled(ctx, true, "", "rw2 producer integration test"); err != nil {
		t.Fatalf("SetNewGrantsEnabled: %v", err)
	}
	t.Cleanup(func() {
		_, _ = rewardsSvc.SetNewGrantsEnabled(context.Background(), false, "", "rw2 producer cleanup")
	})
	sink := rewardsProducerAdapter{svc: rewardsSvc}

	learningSvc := learningapp.NewService(learningrepo.New(db), nil).WithRewards(sink)
	lessonSvc := learningapp.NewLessonProgressService(&stubLessonRepo{completedAt: time.Now()}, stubLessonContent{}).WithRewards(sink)

	actor := identity.User{ID: studentID, Roles: []identity.Role{identity.RoleStudent}}

	// 1. Lesson completion producer -> 20 XP + first_milestone badge; duplicate completion deduplicates
	if _, err := lessonSvc.Complete(ctx, actor, "lesson-1-"+suffix, learning.LessonProgressContextInput{
		ContextType: learning.LessonProgressCourse,
		CourseID:    "course-1",
	}); err != nil {
		t.Fatalf("lessonSvc.Complete #1: %v", err)
	}
	if _, err := lessonSvc.Complete(ctx, actor, "lesson-1-"+suffix, learning.LessonProgressContextInput{
		ContextType: learning.LessonProgressCourse,
		CourseID:    "course-1",
	}); err != nil {
		t.Fatalf("lessonSvc.Complete #2: %v", err)
	}

	// 2. Assessment submission producer with 95% -> 50 XP (AttemptFinalized) + 100 XP (SkillMasteryChanged transition -> mastered)
	attemptRepo1 := &stubAttemptRepo{
		score: 95,
		ev: learning.SubmissionEvidence{
			StudentID:         studentID,
			AttemptID:         attempt1ID,
			AssessmentID:      assessmentID,
			AssessmentVersion: 1,
			PathID:            pathID,
			SubjectID:         subjectID,
			OccurredAt:        time.Now(),
			Questions:         evidenceFor(skillID),
		},
	}
	attemptSvc1 := assessmentapp.NewAttemptServiceWithLearning(attemptRepo1, learningSvc).WithRewards(sink)
	if _, err := attemptSvc1.Submit(ctx, actor, attempt1ID, "sub-1-"+suffix); err != nil {
		t.Fatalf("attemptSvc1.Submit: %v", err)
	}

	// 3. Second attempt with 70%: neither AttemptFinalized (<90%) nor SkillMasteryChanged (already mastered) should grant XP
	attemptRepo2 := &stubAttemptRepo{
		score: 70,
		ev: learning.SubmissionEvidence{
			StudentID:         studentID,
			AttemptID:         attempt2ID,
			AssessmentID:      assessmentID,
			AssessmentVersion: 1,
			PathID:            pathID,
			SubjectID:         subjectID,
			OccurredAt:        time.Now(),
			Questions: []learning.QuestionEvidence{
				{QuestionID: qID, QuestionVersion: 1, SkillIDs: []string{skillID}, Answered: true, Correct: true},
			},
		},
	}
	attemptSvc2 := assessmentapp.NewAttemptServiceWithLearning(attemptRepo2, learningSvc).WithRewards(sink)
	if _, err := attemptSvc2.Submit(ctx, actor, attempt2ID, "sub-2-"+suffix); err != nil {
		t.Fatalf("attemptSvc2.Submit: %v", err)
	}

	// Verify authoritative PostgreSQL account & achievements: 20 + 50 + 100 = 170 XP, 0 AP
	sum, err := rewardsSvc.GetMyAccountSummary(ctx, actor, 20)
	if err != nil {
		t.Fatalf("GetMyAccountSummary: %v", err)
	}
	if sum.Account.XPBalance != 170 || sum.Account.APAvailable != 0 {
		t.Fatalf("expected 170 XP and 0 AP in PG, got %+v", sum.Account)
	}
	badges, err := rewardsSvc.ListAchievements(ctx, actor)
	if err != nil {
		t.Fatalf("ListAchievements: %v", err)
	}
	unlocked := map[string]bool{}
	for _, b := range badges {
		unlocked[b.Code] = b.Unlocked
	}
	if !unlocked["first_milestone"] || !unlocked["skill_mastery_badge"] {
		t.Fatalf("expected first_milestone and skill_mastery_badge unlocked, got %+v", unlocked)
	}

	// 4. Real learningrepo PG transaction writes outbox even when rewards sink fails transiently;
	// duplicate evidence retry + restart recovery still grants XP exactly once.
	var skill2ID string
	if err := db.QueryRow(ctx, `INSERT INTO skills(subject_id, code, name, kind) VALUES($1::uuid, $2, 'مهارة 2', 'main') RETURNING id::text`, subjectID, "SK2"+suffix).Scan(&skill2ID); err != nil {
		t.Fatalf("insert skill2: %v", err)
	}
	var attempt3ID string
	if err := db.QueryRow(ctx, `INSERT INTO assessment_attempts(assessment_id, assessment_version, student_id, attempt_number, status, submitted_at) VALUES($1::uuid, 1, $2::uuid, 3, 'submitted', now()) RETURNING id::text`, assessmentID, studentID).Scan(&attempt3ID); err != nil {
		t.Fatalf("insert attempt3: %v", err)
	}
	rewardsSvc.SetBeforeOutboxDispatchHook(func(context.Context, rewards.EducationalEventInput) error {
		return errors.New("injected transient failure")
	})
	evSkill2 := learning.SubmissionEvidence{
		StudentID: studentID, AttemptID: attempt3ID, AssessmentID: assessmentID, AssessmentVersion: 1,
		PathID: pathID, SubjectID: subjectID, OccurredAt: time.Now(),
		Questions: evidenceFor(skill2ID),
	}
	if err := learningSvc.ApplyAssessmentSubmission(ctx, evSkill2); err != nil {
		t.Fatalf("ApplyAssessmentSubmission #1 should not fail domain path on transient reward error: %v", err)
	}
	// Duplicate evidence returns InsertedEvidence==0, yet outbox row was already persisted atomically
	if err := learningSvc.ApplyAssessmentSubmission(ctx, evSkill2); err != nil {
		t.Fatalf("ApplyAssessmentSubmission #2 duplicate: %v", err)
	}
	if _, err := db.Exec(ctx, `UPDATE reward_event_outbox SET next_attempt_at = now() - interval '1 second' WHERE event_id = $1`, "skill:"+studentID+":"+skill2ID); err != nil {
		t.Fatal(err)
	}
	restartedSvc := rewardsapp.NewService(rewardsrepo.New(db, noopAudit{}))
	if stats, err := restartedSvc.ProcessPendingOutbox(ctx, 50); err != nil || stats.Processed < 1 {
		t.Fatalf("expected outbox recovery to process skill2, got %+v err=%v", stats, err)
	}
	sumAfter, err := restartedSvc.GetMyAccountSummary(ctx, actor, 20)
	if err != nil || sumAfter.Account.XPBalance != 270 {
		t.Fatalf("expected 270 XP after skill2 outbox recovery, got %+v err=%v", sumAfter.Account, err)
	}
}
