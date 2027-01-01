package postgres

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

// skillMasteryAggregate is one path/subject/skill bucket of mastery evidence.
type skillMasteryAggregate struct {
	pathID            string
	subjectID         string
	skillID           string
	mastery           float64
	evidenceCount     int
	distinctQuestions int
	attempts          int
	last              time.Time
}

// aggregateSkillMasteryTx reads the evidence aggregate for the requested skills.
// It deliberately only runs the query and scans rows: status transitions,
// progress upserts, and outbox events remain the responsibility of each caller.
//
// Unified mastery measurement rule (all screens): only answered evidence
// counts, and only evidence that has already occurred. A skipped question is
// not a wrong answer, and future-dated evidence is not a measurement made now.
func aggregateSkillMasteryTx(ctx context.Context, tx pgx.Tx, studentID string, skillIDs []string) ([]skillMasteryAggregate, error) {
	predicate, predicateArgs := uuidInPredicate("mes.skill_id", skillIDs, 2)
	queryArgs := []any{studentID}
	queryArgs = append(queryArgs, predicateArgs...)
	rows, err := tx.Query(ctx, `
			SELECT me.path_id::text,me.subject_id::text,mes.skill_id::text,
			       ROUND(100.0*AVG(CASE WHEN me.is_correct THEN 1.0 ELSE 0.0 END),3)::float8,
			       COUNT(*)::int,COUNT(DISTINCT me.question_id)::int,COUNT(DISTINCT COALESCE(me.source_attempt_id::text,me.review_submission_id::text))::int,MAX(me.occurred_at)
			FROM mastery_evidence me
			JOIN mastery_evidence_skills mes ON mes.evidence_id=me.id
			WHERE me.student_id=$1::uuid AND me.answered AND me.occurred_at <= now() AND (`+predicate+`)
			GROUP BY me.path_id,me.subject_id,mes.skill_id
		`, queryArgs...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var aggregates []skillMasteryAggregate
	for rows.Next() {
		var item skillMasteryAggregate
		if err = rows.Scan(
			&item.pathID, &item.subjectID, &item.skillID, &item.mastery,
			&item.evidenceCount, &item.distinctQuestions, &item.attempts, &item.last,
		); err != nil {
			return nil, err
		}
		aggregates = append(aggregates, item)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	return aggregates, nil
}
