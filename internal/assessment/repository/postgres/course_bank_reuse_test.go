package postgres

import (
	"context"
	"testing"

	"github.com/jackc/pgx/v5/pgxpool"
)

func verifyCourseBankReuse(t *testing.T, ctx context.Context, db *pgxpool.Pool, previousQuestionCount int) {
	t.Helper()
	var questionCount, members, snapshots, answers, originalBankMembership int
	err := db.QueryRow(ctx, `SELECT
	  (SELECT count(*)::int FROM questions),
	  (SELECT count(*)::int FROM assessment_version_questions aq JOIN assessments a ON a.id=aq.assessment_id
	    WHERE a.assessment_code='LIVE-COURSE-BLUE-BANK' AND aq.assessment_version=1),
	  (SELECT count(*)::int FROM assessment_attempts x JOIN assessments a ON a.id=x.assessment_id
	    JOIN assessment_learning_placements p ON p.id=x.placement_id
	    CROSS JOIN LATERAL assessment_attempt_questions(x.id,x.assessment_id,x.assessment_version) aq
	    WHERE a.assessment_code='LIVE-COURSE-BLUE-BANK' AND x.status='submitted' AND x.assessment_version=1
	      AND p.course_id='00000000-0000-0000-0000-000000000031' AND p.lesson_id='00000000-0000-0000-0000-000000000033'
	      AND aq.question_id='00000000-0000-0000-0000-000000000005' AND aq.question_version=1),
	  (SELECT count(*)::int FROM assessment_answers aa JOIN assessment_attempts x ON x.id=aa.attempt_id
	    JOIN assessments a ON a.id=x.assessment_id
	    WHERE a.assessment_code='LIVE-COURSE-BLUE-BANK' AND aa.question_id='00000000-0000-0000-0000-000000000005'
	      AND aa.question_version=1 AND aa.is_correct IS TRUE),
	  (SELECT count(*)::int FROM assessments a JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=1
	    JOIN question_collection_members m ON m.question_id='00000000-0000-0000-0000-000000000005' AND NOT m.is_excluded
	    JOIN question_collections c ON c.id=m.collection_id
	    WHERE a.assessment_code='LIVE-COURSE-BLUE-BANK' AND c.name='البنك الأزرق للدورة التجريبية'
	      AND v.presentation->'questionBankCollectionIds' ? c.id::text)
	`).Scan(&questionCount, &members, &snapshots, &answers, &originalBankMembership)
	if err != nil {
		t.Fatal(err)
	}
	if questionCount != previousQuestionCount || members != 1 || snapshots != 1 || answers != 1 || originalBankMembership != 1 {
		t.Fatalf("course reuse violated canonical identity: questions %d→%d, members=%d snapshots=%d answers=%d original bank=%d",
			previousQuestionCount, questionCount, members, snapshots, answers, originalBankMembership)
	}
	t.Log("course bank PostgreSQL: unchanged canonical question count, exactly one published member/attempt snapshot/correct answer pinned to original question v1 and source bank")
}
