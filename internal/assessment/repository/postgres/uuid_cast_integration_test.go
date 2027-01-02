package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	ucStudent1        = "51000000-0000-4000-8000-000000000001"
	ucStudent2        = "51000000-0000-4000-8000-000000000002"
	ucPath            = "51000000-0000-4000-8000-000000000010"
	ucSubject         = "51000000-0000-4000-8000-000000000011"
	ucOtherSubject    = "51000000-0000-4000-8000-000000000012"
	ucCourse          = "51000000-0000-4000-8000-000000000013"
	ucOtherCourse     = "51000000-0000-4000-8000-000000000014"
	ucNormalExam      = "51000000-0000-4000-8000-000000000021"
	ucPractice        = "51000000-0000-4000-8000-000000000022"
	ucMock            = "51000000-0000-4000-8000-000000000023"
	ucCourseExam      = "51000000-0000-4000-8000-000000000024"
	ucFoundationExam  = "51000000-0000-4000-8000-000000000025"
	ucTestsPlacement  = "51000000-0000-4000-8000-000000000031"
	ucCoursePlacement = "51000000-0000-4000-8000-000000000032"
	ucFoundPlacement  = "51000000-0000-4000-8000-000000000033"
	ucAttempt1        = "51000000-0000-4000-8000-000000000041"
	ucAttempt2        = "51000000-0000-4000-8000-000000000042"
	ucTopic           = "51000000-0000-4000-8000-000000000051"
	ucLockedTopic     = "51000000-0000-4000-8000-000000000052"
	ucLesson          = "51000000-0000-4000-8000-000000000061"
)

// TestAssessmentUUIDCastQueriesPostgres exercises the converted uuid[] predicates
// with real rows: parent snapshots, completed study-plan placements, study-plan
// catalog filters and completion buckets.
func TestAssessmentUUIDCastQueriesPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_ATTEMPT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("ASSESSMENT_ATTEMPT_TEST_DATABASE_URL required: use disposable local PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(ctx, `
CREATE TEMP TABLE paths(id uuid, parent_path_id uuid, status text, presentation jsonb);
CREATE TEMP TABLE subjects(id uuid, path_id uuid, status text, presentation jsonb, level_id uuid);
CREATE TEMP TABLE levels(id uuid, path_id uuid, status text, presentation jsonb);
CREATE TEMP TABLE assessments(id uuid, owner_type text, workflow_status text, is_published boolean, is_visible boolean, published_version integer, current_version integer);
CREATE TEMP TABLE assessment_versions(assessment_id uuid, version integer, title text, assessment_kind text, normal_mode text, version_status text, path_id uuid, subject_id uuid, access_type text, time_limit_seconds integer, max_attempts integer);
CREATE TEMP TABLE assessment_learning_placements(id uuid, assessment_id uuid, assessment_version integer, slot text, access_type text, path_id uuid, subject_id uuid, course_id uuid, topic_id uuid, is_visible boolean, sort_order integer);
CREATE TEMP TABLE assessment_attempts(id uuid, student_id uuid, assessment_id uuid, placement_id uuid, attempt_number integer, status text);
CREATE TEMP TABLE assessment_results(attempt_id uuid, student_id uuid, assessment_id uuid, assessment_version integer, score numeric, total_questions integer, correct_answers integer, wrong_answers integer, unanswered integer, passed boolean, time_spent_seconds integer, finalized_at timestamptz);
CREATE TEMP TABLE foundation_topics(id uuid, path_id uuid, subject_id uuid, parent_topic_id uuid, is_locked boolean, is_visible boolean, status text, sort_order integer);
CREATE TEMP TABLE lessons(id uuid, status text);
CREATE TEMP TABLE topic_lessons(topic_id uuid, lesson_id uuid);
CREATE TEMP TABLE lesson_progress(lesson_id uuid, student_id uuid, status text);
`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `
INSERT INTO paths VALUES (`+quote(ucPath)+`,NULL,'active','{}'::jsonb);
INSERT INTO subjects VALUES (`+quote(ucSubject)+`,`+quote(ucPath)+`,'active','{}'::jsonb,NULL),(`+quote(ucOtherSubject)+`,`+quote(ucPath)+`,'active','{}'::jsonb,NULL);
INSERT INTO assessments VALUES
 (`+quote(ucNormalExam)+`,'platform','approved',true,true,1,1),
 (`+quote(ucPractice)+`,'platform','approved',true,true,1,1),
 (`+quote(ucMock)+`,'platform','approved',true,true,1,1),
 (`+quote(ucCourseExam)+`,'platform','approved',true,true,1,1),
 (`+quote(ucFoundationExam)+`,'platform','approved',true,true,1,1);
INSERT INTO assessment_versions VALUES
 (`+quote(ucNormalExam)+`,1,'Normal exam','normal','exam','published',`+quote(ucPath)+`,`+quote(ucSubject)+`,'free',600,3),
 (`+quote(ucPractice)+`,1,'Practice','normal','practice','published',`+quote(ucPath)+`,`+quote(ucSubject)+`,'free',NULL,3),
 (`+quote(ucMock)+`,1,'Mock','mock',NULL,'published',`+quote(ucPath)+`,`+quote(ucSubject)+`,'free',NULL,3),
 (`+quote(ucCourseExam)+`,1,'Course exam','normal','exam','published',`+quote(ucPath)+`,`+quote(ucSubject)+`,'free',NULL,3),
 (`+quote(ucFoundationExam)+`,1,'Foundation practice','normal','practice','published',`+quote(ucPath)+`,`+quote(ucSubject)+`,'free',NULL,3);
INSERT INTO foundation_topics VALUES
 (`+quote(ucTopic)+`,`+quote(ucPath)+`,`+quote(ucSubject)+`,NULL,false,true,'active',1),
 (`+quote(ucLockedTopic)+`,`+quote(ucPath)+`,`+quote(ucSubject)+`,NULL,true,true,'active',2);
INSERT INTO lessons VALUES (`+quote(ucLesson)+`,'active');
INSERT INTO topic_lessons VALUES (`+quote(ucTopic)+`,`+quote(ucLesson)+`);
INSERT INTO lesson_progress VALUES (`+quote(ucLesson)+`,`+quote(ucStudent1)+`,'completed');
INSERT INTO assessment_learning_placements VALUES
 (`+quote(ucTestsPlacement)+`,`+quote(ucNormalExam)+`,1,'tests','free',`+quote(ucPath)+`,`+quote(ucSubject)+`,NULL,NULL,true,1),
 (`+quote(ucCoursePlacement)+`,`+quote(ucCourseExam)+`,1,'course','free',`+quote(ucPath)+`,`+quote(ucSubject)+`,`+quote(ucCourse)+`,NULL,true,2),
 (`+quote(ucFoundPlacement)+`,`+quote(ucFoundationExam)+`,1,'foundation','free',`+quote(ucPath)+`,`+quote(ucSubject)+`,NULL,`+quote(ucTopic)+`,true,3);
INSERT INTO assessment_attempts VALUES
 (`+quote(ucAttempt1)+`,`+quote(ucStudent1)+`,`+quote(ucNormalExam)+`,`+quote(ucTestsPlacement)+`,1,'submitted'),
 (`+quote(ucAttempt2)+`,`+quote(ucStudent2)+`,`+quote(ucNormalExam)+`,`+quote(ucTestsPlacement)+`,1,'submitted');
INSERT INTO assessment_results VALUES
 (`+quote(ucAttempt1)+`,`+quote(ucStudent1)+`,`+quote(ucNormalExam)+`,1,80,10,8,2,0,true,300,now()-interval '5 minutes'),
 (`+quote(ucAttempt2)+`,`+quote(ucStudent2)+`,`+quote(ucNormalExam)+`,1,60,10,6,3,1,true,200,now()-interval '4 minutes');
`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `ALTER TABLE assessment_versions ADD COLUMN mock_category text`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `ALTER TABLE assessments ADD COLUMN school_draft_school_id uuid`); err != nil {
		t.Fatal(err)
	}
	repo := New(db, zeroScoreAudit{})

	t.Run("parent snapshots filter student_id uuid[]", func(t *testing.T) {
		snapshots, err := repo.ParentStudentAssessmentSnapshots(ctx, []string{ucStudent1, ucStudent2}, time.Now().Add(-time.Hour), time.Now(), 3)
		if err != nil {
			t.Fatalf("ParentStudentAssessmentSnapshots: %v", err)
		}
		for _, student := range []string{ucStudent1, ucStudent2} {
			snapshot, ok := snapshots[student]
			if !ok || snapshot.WeeklyAssessmentCount != 1 || len(snapshot.RecentResults) != 1 {
				t.Fatalf("snapshot %s: %+v", student, snapshot)
			}
		}
		one, err := repo.ParentStudentAssessmentSnapshots(ctx, []string{ucStudent1}, time.Now().Add(-time.Hour), time.Now(), 3)
		if err != nil || len(one) != 1 {
			t.Fatalf("single student uuid[] filter: len=%d err=%v", len(one), err)
		}
	})

	t.Run("completed study plan placements use uuid[]", func(t *testing.T) {
		completed, err := repo.CompletedStudyPlanAssessments(ctx, ucStudent1, []string{ucTestsPlacement, ucCoursePlacement})
		if err != nil {
			t.Fatalf("CompletedStudyPlanAssessments: %v", err)
		}
		if !completed[ucTestsPlacement] || completed[ucCoursePlacement] {
			t.Fatalf("completed placements = %v", completed)
		}
	})

	t.Run("study plan catalog uuid filters", func(t *testing.T) {
		items, err := repo.ListStudyPlanResources(ctx, ucStudent1, ucPath, []string{ucSubject}, nil, 20)
		if err != nil {
			t.Fatalf("ListStudyPlanResources: %v", err)
		}
		if len(items) != 3 {
			t.Fatalf("want 3 visible placements for the subject filter, got %d: %+v", len(items), items)
		}
		matchingCourse, err := repo.ListStudyPlanResources(ctx, ucStudent1, ucPath, []string{ucSubject}, []string{ucCourse}, 20)
		if err != nil || len(matchingCourse) != 3 {
			t.Fatalf("matching course filter: len=%d err=%v", len(matchingCourse), err)
		}
		otherCourse, err := repo.ListStudyPlanResources(ctx, ucStudent1, ucPath, []string{ucSubject}, []string{ucOtherCourse}, 20)
		if err != nil || len(otherCourse) != 2 {
			t.Fatalf("non-matching course filter must drop only the course slot: len=%d err=%v", len(otherCourse), err)
		}
		otherSubject, err := repo.ListStudyPlanResources(ctx, ucStudent1, ucPath, []string{ucOtherSubject}, nil, 20)
		if err != nil || len(otherSubject) != 0 {
			t.Fatalf("non-matching subject filter: len=%d err=%v", len(otherSubject), err)
		}
	})

	t.Run("completion buckets use uuid[]", func(t *testing.T) {
		completedIDs := []string{ucNormalExam, ucMock, ucFoundationExam}
		training, tests, err := repo.GetTrainingAndTestsCompletion(ctx, ucPath, ucSubject, completedIDs)
		if err != nil {
			t.Fatalf("GetTrainingAndTestsCompletion: %v", err)
		}
		// Standalone practice → training; subject tests placement → tests. Course and foundation-only assessments remain in their own contexts.
		if training.Total != 1 || training.Completed != 0 || tests.Total != 1 || tests.Completed != 1 {
			t.Fatalf("completion buckets: training=%+v tests=%+v", training, tests)
		}
		mock, err := repo.GetMockExamsCompletion(ctx, ucPath, completedIDs)
		if err != nil || mock.Total != 1 || mock.Completed != 1 {
			t.Fatalf("mock completion: %+v err=%v", mock, err)
		}
		foundation, locked, err := repo.GetFoundationCompletion(ctx, ucStudent1, ucPath, ucSubject, completedIDs)
		if err != nil {
			t.Fatalf("GetFoundationCompletion: %v", err)
		}
		detail, ok := foundation[ucTopic]
		if !ok || detail.Total != 2 || detail.Completed != 2 || detail.Percent != 100 || !detail.Complete {
			t.Fatalf("foundation topic detail: %+v ok=%v", detail, ok)
		}
		if len(locked) != 1 || locked[0] != ucLockedTopic {
			t.Fatalf("locked foundation topics = %v", locked)
		}
	})
	t.Run("read-only study plan preview catalog and HTTP", func(t *testing.T) {
		verifyStudyPlanPreviewHTTPPostgres(t, ctx, db, repo)
	})
	t.Run("parent weekly totals span result pages per child", func(t *testing.T) {
		const first = "51000000-0000-4000-8000-000000000081"
		const second = "51000000-0000-4000-8000-000000000082"
		children := []struct {
			id           string
			count, score int
		}{{first, 21, 70}, {second, 25, 90}}
		for _, child := range children {
			_, err := db.Exec(ctx, `
 WITH attempts AS (
 INSERT INTO assessment_attempts
 SELECT gen_random_uuid(),$1::uuid,$2::uuid,NULL,n,'completed'
 FROM generate_series(0,$3::int) n
 RETURNING *)
 INSERT INTO assessment_results
 SELECT id,student_id,assessment_id,1,$4::int,10,$4::int/10,10-$4::int/10,0,true,60,CASE WHEN attempt_number=0 THEN now()+interval '1 day' ELSE now()-attempt_number*interval '1 minute' END
 FROM attempts`, child.id, ucNormalExam, child.count, child.score)
			if err != nil {
				t.Fatal(err)
			}
		}
		rows, err := repo.ParentStudentAssessmentSnapshots(ctx, []string{first, second}, time.Now().Add(-7*24*time.Hour), time.Now(), 1)
		if err != nil {
			t.Fatal(err)
		}
		for _, child := range children {
			s := rows[child.id]
			if s.WeeklyAssessmentCount != child.count || s.WeeklyStudySeconds != child.count*60 || s.WeeklyAverageScore != float64(child.score) || len(s.RecentResults) != 1 || s.RecentResults[0].AttemptNumber != 1 {
				t.Fatalf("wrong weekly totals: %+v", s)
			}
			for page, want := range []int{20, child.count - 20} {
				p, err := repo.ParentStudentResults(ctx, child.id, page+1, 20)
				if err != nil || len(p.Items) != want || p.HasMore != (page == 0) {
					t.Fatalf("page %d: items=%d more=%v err=%v", page+1, len(p.Items), p.HasMore, err)
				}
				for i, row := range p.Items {
					if row.AttemptNumber != 20*page+i+1 || row.Score != float64(child.score) {
						t.Fatalf("unexpected attempt: %+v", row)
					}
				}
			}
		}
	})

	t.Run("parent results page forty-five past results and exclude future", func(t *testing.T) {
		const child = "51000000-0000-4000-8000-000000000083"
		if _, err := db.Exec(ctx, `
 WITH attempts AS (
 INSERT INTO assessment_attempts
 SELECT gen_random_uuid(),$1::uuid,$2::uuid,NULL,n,'completed'
 FROM generate_series(1,46) n
 RETURNING *)
 INSERT INTO assessment_results
 SELECT id,student_id,assessment_id,1,80,10,8,2,0,true,60,
   CASE WHEN attempt_number=46 THEN now()+interval '1 day' ELSE now()-attempt_number*interval '1 minute' END
 FROM attempts`, child, ucNormalExam); err != nil {
			t.Fatal(err)
		}
		for page, want := range []int{20, 20, 5} {
			out, err := repo.ParentStudentResults(ctx, child, page+1, 20)
			if err != nil || len(out.Items) != want || out.HasMore != (page < 2) {
				t.Fatalf("45-result page %d: items=%d hasMore=%v err=%v", page+1, len(out.Items), out.HasMore, err)
			}
			for i, row := range out.Items {
				if row.AttemptNumber != page*20+i+1 {
					t.Fatalf("45-result page %d item %d attempt=%d", page+1, i, row.AttemptNumber)
				}
			}
		}
	})

	t.Run("parent weekly window includes exact boundaries only", func(t *testing.T) {
		const child = "51000000-0000-4000-8000-000000000084"
		end := time.Now().UTC().Truncate(time.Second)
		start := end.Add(-7 * 24 * time.Hour)
		if _, err := db.Exec(ctx, `
 WITH attempts AS (
 INSERT INTO assessment_attempts
 SELECT gen_random_uuid(),$1::uuid,$2::uuid,NULL,n,'completed'
 FROM generate_series(1,4) n
 RETURNING *)
 INSERT INTO assessment_results
 SELECT id,student_id,assessment_id,1,attempt_number*10,10,attempt_number,10-attempt_number,0,true,60,
   CASE attempt_number
     WHEN 1 THEN $3::timestamptz-interval '1 second'
     WHEN 2 THEN $3::timestamptz
     WHEN 3 THEN $4::timestamptz
     ELSE $4::timestamptz+interval '1 second' END
 FROM attempts`, child, ucNormalExam, start, end); err != nil {
			t.Fatal(err)
		}
		rows, err := repo.ParentStudentAssessmentSnapshots(ctx, []string{child}, start, end, 10)
		if err != nil {
			t.Fatal(err)
		}
		snapshot := rows[child]
		if snapshot.WeeklyAssessmentCount != 2 || snapshot.WeeklyAverageScore != 25 || snapshot.WeeklyStudySeconds != 120 {
			t.Fatalf("boundary weekly totals: %+v", snapshot)
		}
		if len(snapshot.RecentResults) != 3 || snapshot.RecentResults[0].AttemptNumber != 3 || snapshot.RecentResults[2].AttemptNumber != 1 {
			t.Fatalf("recent results must include up to the exact end and exclude after it: %+v", snapshot.RecentResults)
		}
	})

}

func quote(value string) string { return "'" + value + "'" }
