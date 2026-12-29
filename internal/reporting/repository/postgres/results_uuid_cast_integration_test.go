package postgres

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

const (
	uuidScopeStudent1   = "52000000-0000-4000-8000-000000000001"
	uuidScopeStudent2   = "52000000-0000-4000-8000-000000000002"
	uuidScopeMissing    = "52000000-0000-4000-8000-0000000000ff"
	uuidScopePath       = "52000000-0000-4000-8000-000000000010"
	uuidScopeSubject    = "52000000-0000-4000-8000-000000000011"
	uuidScopeAssessment = "52000000-0000-4000-8000-000000000021"
	uuidScopeAttempt1   = "52000000-0000-4000-8000-000000000041"
	uuidScopeAttempt3   = "52000000-0000-4000-8000-000000000043"
	uuidScopeSkill      = "52000000-0000-4000-8000-000000000051"
)

type reportingSQLRecorder struct {
	directorQueryer
	queries []string
}

func (r *reportingSQLRecorder) Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error) {
	r.queries = append(r.queries, sql)
	return r.directorQueryer.Query(ctx, sql, args...)
}

func (r *reportingSQLRecorder) QueryRow(ctx context.Context, sql string, args ...any) pgx.Row {
	r.queries = append(r.queries, sql)
	return r.directorQueryer.QueryRow(ctx, sql, args...)
}

// TestReportingOverviewUUIDArrayPredicatesPostgres exercises the converted
// student_id uuid[] predicates in the result, attempt, and mastery-evidence
// branches of Overview against real PostgreSQL rows in session temp tables.
func TestReportingOverviewUUIDArrayPredicatesPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	// Session temp tables must stay on the same connection for the repository.
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	if _, err = db.Exec(ctx, `
CREATE TEMP TABLE users(id uuid PRIMARY KEY, name text NOT NULL);
CREATE TEMP TABLE assessment_versions(
	assessment_id uuid NOT NULL,
	version integer NOT NULL,
	title text NOT NULL,
	path_id uuid,
	subject_id uuid,
	PRIMARY KEY (assessment_id, version)
);
CREATE TEMP TABLE assessment_attempts(
	id uuid PRIMARY KEY,
	assessment_id uuid,
	assessment_version integer,
	student_id uuid NOT NULL,
	attempt_kind text NOT NULL DEFAULT 'prepared',
	started_at timestamptz NOT NULL DEFAULT now()
);
CREATE TEMP TABLE self_quiz_settings(attempt_id uuid, path_id uuid, subject_id uuid);
CREATE TEMP TABLE assessment_results(
	attempt_id uuid PRIMARY KEY,
	assessment_id uuid,
	assessment_version integer,
	student_id uuid NOT NULL,
	score numeric NOT NULL,
	correct_answers integer NOT NULL,
	wrong_answers integer NOT NULL,
	unanswered integer NOT NULL,
	passed boolean NOT NULL,
	time_spent_seconds integer NOT NULL DEFAULT 0,
	finalized_at timestamptz NOT NULL DEFAULT now()
);
CREATE TEMP TABLE skills(id uuid PRIMARY KEY, name text NOT NULL, subject_id uuid);
CREATE TEMP TABLE subjects(id uuid PRIMARY KEY, path_id uuid NOT NULL);
CREATE TEMP TABLE courses(id uuid PRIMARY KEY, owner_user_id uuid, assigned_teacher_id uuid, workflow_status text);
CREATE TEMP TABLE commerce_entitlements(user_id uuid, product_id uuid, status text, subject_type text, expires_at timestamptz);
CREATE TEMP TABLE commerce_products(id uuid, course_id uuid);
CREATE TEMP TABLE commerce_packages(id uuid, product_id uuid);
CREATE TEMP TABLE commerce_package_items(package_id uuid, scope_type text, course_id uuid);
CREATE TEMP TABLE lesson_progress(course_id uuid, status text, context_type text);
CREATE TEMP TABLE assessments(id uuid PRIMARY KEY, owner_user_id uuid, assigned_teacher_id uuid);
CREATE TEMP TABLE lessons(owner_user_id uuid, assigned_teacher_id uuid, lesson_type text);
CREATE TEMP TABLE questions(owner_type text, owner_id uuid, assigned_teacher_id uuid);
CREATE TEMP TABLE content_trainer_path_scopes(user_id uuid, path_id uuid);
CREATE TEMP TABLE content_trainer_subject_scopes(user_id uuid, subject_id uuid);
CREATE TEMP TABLE commerce_revenue_entries(trainer_user_id uuid, allocation_status text, trainer_share_minor bigint);
CREATE TEMP TABLE mastery_evidence(
	id uuid PRIMARY KEY,
	student_id uuid NOT NULL,
	source_attempt_id uuid,
	is_correct boolean NOT NULL,
	answered boolean NOT NULL DEFAULT true,
	occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE TEMP TABLE mastery_evidence_skills(evidence_id uuid NOT NULL, skill_id uuid NOT NULL);
`); err != nil {
		t.Fatalf("create reporting temp schema: %v", err)
	}

	if _, err = db.Exec(ctx, `
INSERT INTO users(id,name) VALUES
	('52000000-0000-4000-8000-000000000001','Scope Student One'),
	('52000000-0000-4000-8000-000000000002','Scope Student Two');
INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id) VALUES
	('52000000-0000-4000-8000-000000000021',1,'UUID Scope Assessment','52000000-0000-4000-8000-000000000010','52000000-0000-4000-8000-000000000011');
INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,started_at) VALUES
	('52000000-0000-4000-8000-000000000041','52000000-0000-4000-8000-000000000021',1,'52000000-0000-4000-8000-000000000001',now()-interval '2 hours'),
	('52000000-0000-4000-8000-000000000042','52000000-0000-4000-8000-000000000021',1,'52000000-0000-4000-8000-000000000001',now()-interval '1 hour'),
	('52000000-0000-4000-8000-000000000043','52000000-0000-4000-8000-000000000021',1,'52000000-0000-4000-8000-000000000002',now()-interval '90 minutes');
INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,correct_answers,wrong_answers,unanswered,passed,time_spent_seconds,finalized_at) VALUES
	('52000000-0000-4000-8000-000000000041','52000000-0000-4000-8000-000000000021',1,'52000000-0000-4000-8000-000000000001',40,1,2,0,false,60,now()-interval '90 minutes'),
	('52000000-0000-4000-8000-000000000043','52000000-0000-4000-8000-000000000021',1,'52000000-0000-4000-8000-000000000002',90,9,1,0,true,20,now()-interval '80 minutes');
INSERT INTO subjects(id,path_id) VALUES ('52000000-0000-4000-8000-000000000011','52000000-0000-4000-8000-000000000010');
INSERT INTO skills(id,name,subject_id) VALUES
	('52000000-0000-4000-8000-000000000051','UUID Scope Skill','52000000-0000-4000-8000-000000000011'),
	('52000000-0000-4000-8000-000000000052','Skipped Only','52000000-0000-4000-8000-000000000011'),
	('52000000-0000-4000-8000-000000000053','Mixed Skill','52000000-0000-4000-8000-000000000011');
INSERT INTO content_trainer_path_scopes(user_id,path_id) VALUES ('52000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000010');
INSERT INTO content_trainer_subject_scopes(user_id,subject_id) VALUES ('52000000-0000-4000-8000-000000000002','52000000-0000-4000-8000-000000000011');
INSERT INTO mastery_evidence(id,student_id,source_attempt_id,is_correct,occurred_at) VALUES
	('52000000-0000-4000-8000-000000000061','52000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000041',false,now()-interval '30 minutes'),
	('52000000-0000-4000-8000-000000000062','52000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000041',false,now()-interval '29 minutes'),
	('52000000-0000-4000-8000-000000000063','52000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000041',false,now()-interval '28 minutes'),
	('52000000-0000-4000-8000-000000000071','52000000-0000-4000-8000-000000000002','52000000-0000-4000-8000-000000000043',false,now()-interval '20 minutes'),
	('52000000-0000-4000-8000-000000000072','52000000-0000-4000-8000-000000000002','52000000-0000-4000-8000-000000000043',false,now()-interval '19 minutes'),
	('52000000-0000-4000-8000-000000000073','52000000-0000-4000-8000-000000000002','52000000-0000-4000-8000-000000000043',false,now()-interval '18 minutes');
INSERT INTO mastery_evidence_skills(evidence_id,skill_id) VALUES
	('52000000-0000-4000-8000-000000000061','52000000-0000-4000-8000-000000000051'),
	('52000000-0000-4000-8000-000000000062','52000000-0000-4000-8000-000000000051'),
	('52000000-0000-4000-8000-000000000063','52000000-0000-4000-8000-000000000051'),
	('52000000-0000-4000-8000-000000000071','52000000-0000-4000-8000-000000000051'),
	('52000000-0000-4000-8000-000000000072','52000000-0000-4000-8000-000000000051'),
	('52000000-0000-4000-8000-000000000073','52000000-0000-4000-8000-000000000051'),
	('52000000-0000-4000-8000-000000000061','52000000-0000-4000-8000-000000000053');
INSERT INTO mastery_evidence(id,student_id,source_attempt_id,is_correct,answered,occurred_at) VALUES
	('52000000-0000-4000-8000-000000000081','52000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000041',false,false,now()-interval '3 minutes'),
	('52000000-0000-4000-8000-000000000082','52000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000041',false,false,now()-interval '2 minutes'),
	('52000000-0000-4000-8000-000000000083','52000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000041',false,false,now()-interval '1 minute'),
	('52000000-0000-4000-8000-000000000084','52000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000041',true,true,now()-interval '40 minutes');
INSERT INTO mastery_evidence_skills(evidence_id,skill_id) VALUES
	('52000000-0000-4000-8000-000000000081','52000000-0000-4000-8000-000000000051'),
	('52000000-0000-4000-8000-000000000081','52000000-0000-4000-8000-000000000052'),
	('52000000-0000-4000-8000-000000000082','52000000-0000-4000-8000-000000000052'),
	('52000000-0000-4000-8000-000000000083','52000000-0000-4000-8000-000000000052'),
	('52000000-0000-4000-8000-000000000081','52000000-0000-4000-8000-000000000053'),
	('52000000-0000-4000-8000-000000000082','52000000-0000-4000-8000-000000000053'),
	('52000000-0000-4000-8000-000000000083','52000000-0000-4000-8000-000000000053'),
	('52000000-0000-4000-8000-000000000084','52000000-0000-4000-8000-000000000053');
`); err != nil {
		t.Fatalf("insert reporting temp fixtures: %v", err)
	}

	recorder := &reportingSQLRecorder{directorQueryer: db}
	repo := &ReportRepository{db: recorder}

	scope := reporting.ResolvedScope{
		Kind: reporting.ScopePlatform, ActorUserID: uuidScopeStudent1,
		StudentIDs: []string{uuidScopeStudent1}, StudentCount: 1,
	}
	single, err := repo.Overview(ctx, scope, reporting.Query{ResultLimit: 100, AttemptLimit: 100})
	if err != nil {
		t.Fatalf("overview with uuid[] scope: %v", err)
	}
	if single.Scope.SampledStudentCount != 1 || single.Scope.StudentCount != 1 || single.Scope.IsTruncated {
		t.Fatalf("scope summary: %+v", single.Scope)
	}
	if single.Assessment.ResultCount != 1 || single.Assessment.SampledResultCount != 1 ||
		single.Assessment.AverageScore != 40 || single.Assessment.Passed != 0 ||
		single.Assessment.Failed != 1 || single.Assessment.ResultsTruncated {
		t.Fatalf("result branch uuid[]: %+v", single.Assessment)
	}
	if single.Assessment.AttemptCount != 2 || single.Assessment.SampledAttemptCount != 2 || single.Assessment.AttemptsTruncated {
		t.Fatalf("attempt branch uuid[]: %+v", single.Assessment)
	}
	if len(single.WeakestSkills) != 1 {
		t.Fatalf("mastery branch uuid[]: %+v", single.WeakestSkills)
	}
	skill := single.WeakestSkills[0]
	if skill.SkillID != uuidScopeSkill || skill.SkillName != "UUID Scope Skill" ||
		skill.EvidenceCount != 3 || skill.AffectedStudents != 1 || skill.Mastery != 0 ||
		skill.EvidenceStatus != reporting.EvidenceInsufficient {
		t.Fatalf("weakest skill uuid[]: %+v", skill)
	}

	uuidPredicates := 0
	for _, query := range recorder.queries {
		if strings.Contains(query, "::text[]") {
			t.Fatalf("reporting query still compares student_id as text: %s", query)
		}
		if strings.Contains(query, "ANY($1::uuid[])") {
			uuidPredicates++
		}
	}
	if uuidPredicates != 3 {
		t.Fatalf("expected result, attempt, and mastery predicates to bind uuid[]; got %d in %d queries", uuidPredicates, len(recorder.queries))
	}

	bothScope := scope
	bothScope.StudentIDs = []string{uuidScopeStudent1, uuidScopeStudent2}
	bothScope.StudentCount = 2
	both, err := repo.Overview(ctx, bothScope, reporting.Query{ResultLimit: 100, AttemptLimit: 100})
	if err != nil {
		t.Fatalf("overview with two-student uuid[] scope: %v", err)
	}
	if both.Assessment.ResultCount != 2 || both.Assessment.AverageScore != 65 ||
		both.Assessment.Passed != 1 || both.Assessment.Failed != 1 ||
		both.Assessment.AttemptCount != 3 {
		t.Fatalf("two-student scope aggregates: %+v", both.Assessment)
	}
	if len(both.WeakestSkills) != 1 || both.WeakestSkills[0].EvidenceCount != 6 || both.WeakestSkills[0].AffectedStudents != 2 {
		t.Fatalf("two-student mastery scope: %+v", both.WeakestSkills)
	}

	missingScope := scope
	missingScope.StudentIDs = []string{uuidScopeMissing}
	empty, err := repo.Overview(ctx, missingScope, reporting.Query{ResultLimit: 100, AttemptLimit: 100})
	if err != nil {
		t.Fatalf("overview with unmatched uuid[] scope: %v", err)
	}
	if empty.Assessment.ResultCount != 0 || empty.Assessment.AttemptCount != 0 || len(empty.WeakestSkills) != 0 {
		t.Fatalf("unmatched uuid[] scope leaked rows: %+v", empty)
	}

	// Recent skipped questions must not consume the answered-evidence sample.
	bounded, err := repo.Overview(ctx, scope, reporting.Query{ResultLimit: 100, AttemptLimit: 3})
	if err != nil {
		t.Fatalf("bounded answered evidence: %v", err)
	}
	if len(bounded.WeakestSkills) != 1 || bounded.WeakestSkills[0].SkillID != uuidScopeSkill || bounded.WeakestSkills[0].EvidenceCount != 3 {
		t.Fatalf("skips consumed the answered evidence sample: %+v", bounded.WeakestSkills)
	}

	// Trainer cross-learner aggregates are privacy-held in the default repository mode.
	// The modern synthetic preview query is independently exercised by
	// TestIntelligenceOverviewDistinctSourceAndSuppressionPostgres (qualified cohort,
	// separate sources and exact subject scope). The legacy two-student fixture must
	// never release aggregate skills or execute the held reader.
	for _, trainerID := range []string{uuidScopeStudent1, uuidScopeStudent2} {
		before := len(recorder.queries)
		overview, err := repo.TrainerOverview(ctx, identity.User{ID: trainerID})
		if err != nil {
			t.Fatalf("trainer skill overview: %v", err)
		}
		if len(overview.Skills) != 0 {
			t.Fatalf("default trainer aggregate leaked for %s: %+v", trainerID, overview.Skills)
		}
		for _, query := range recorder.queries[before:] {
			if query == trainerScopedSkillSampleSQL {
				t.Fatal("privacy-held trainer reader executed")
			}
		}
	}

	// The student scope clause continues to bound the result page by actor.
	for _, tc := range []struct {
		studentID, attemptID, name string
		score                      float64
		passed                     bool
		correct, wrong, spent      int
	}{
		{uuidScopeStudent1, uuidScopeAttempt1, "Scope Student One", 40, false, 1, 2, 60},
		{uuidScopeStudent2, uuidScopeAttempt3, "Scope Student Two", 90, true, 9, 1, 20},
	} {
		studentScope := reporting.ResolvedScope{
			Kind: reporting.ScopeStudent, ActorUserID: tc.studentID,
			StudentIDs: []string{tc.studentID}, StudentCount: 1,
		}
		page, err := repo.Results(ctx, studentScope, reporting.Query{}, 1, 20)
		if err != nil {
			t.Fatalf("student result page %s: %v", tc.studentID, err)
		}
		if page.Total != 1 || len(page.Items) != 1 || page.HasMore {
			t.Fatalf("student result page scope %s: %+v", tc.studentID, page)
		}
		item := page.Items[0]
		if item.AttemptID != tc.attemptID || item.StudentID != tc.studentID || item.StudentName != tc.name ||
			item.AssessmentID != uuidScopeAssessment || item.AssessmentVersion != 1 ||
			item.Title != "UUID Scope Assessment" || item.PathID != uuidScopePath || item.SubjectID != uuidScopeSubject ||
			item.Score != tc.score || item.Passed != tc.passed ||
			item.CorrectAnswers != tc.correct || item.WrongAnswers != tc.wrong || item.TimeSpentSeconds != tc.spent ||
			item.FinalizedAt.IsZero() {
			t.Fatalf("student result page item %s: %+v", tc.studentID, item)
		}
	}
}
