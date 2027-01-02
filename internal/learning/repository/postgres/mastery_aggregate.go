package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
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

// skillProgressAsOf preserves valid past evidence when a stored aggregate
// also contains future-dated evidence. Only rows whose last evidence is after
// asOf are recomputed, directly from mastery_evidence at or before asOf;
// dropping such a row would also drop its valid past, while trusting it
// would let the future raise mastery and confidence.
func skillProgressAsOf(ctx context.Context, q coverageQueryer, studentID, pathID, subjectID string, rows []learning.SkillProgress, asOf time.Time) ([]learning.SkillProgress, error) {
	var futureSkillIDs []string
	seen := map[string]struct{}{}
	for _, row := range rows {
		if row.LastEvidenceAt.After(asOf) && row.SkillID != "" {
			if _, ok := seen[row.SkillID]; !ok {
				seen[row.SkillID] = struct{}{}
				futureSkillIDs = append(futureSkillIDs, row.SkillID)
			}
		}
	}
	if len(futureSkillIDs) == 0 {
		return rows, nil
	}
	predicate, predicateArgs := uuidInPredicate("mes.skill_id", futureSkillIDs, 4)
	args := []any{studentID, pathID, asOf}
	args = append(args, predicateArgs...)
	subjectFilter := ""
	if strings.TrimSpace(subjectID) != "" {
		args = append(args, subjectID)
		subjectFilter = fmt.Sprintf(" AND me.subject_id=$%d::uuid", len(args))
	}
	sourceRows, err := q.Query(ctx, `
		SELECT me.subject_id::text,mes.skill_id::text,
		       ROUND(100.0*AVG(CASE WHEN me.is_correct THEN 1.0 ELSE 0.0 END),3)::float8,
		       COUNT(*)::int,COUNT(DISTINCT me.question_id)::int,
		       COUNT(DISTINCT COALESCE(me.source_attempt_id::text,me.review_submission_id::text))::int,
		       MAX(me.occurred_at)
		FROM mastery_evidence me
		JOIN mastery_evidence_skills mes ON mes.evidence_id=me.id
		WHERE me.student_id=$1::uuid AND me.path_id=$2::uuid AND me.answered
		  AND me.occurred_at <= $3 AND (`+predicate+`)`+subjectFilter+`
		GROUP BY me.subject_id,mes.skill_id
	`, args...)
	if err != nil {
		return nil, err
	}
	defer sourceRows.Close()
	bySkill := map[string]skillMasteryAggregate{}
	for sourceRows.Next() {
		var item skillMasteryAggregate
		if err = sourceRows.Scan(&item.subjectID, &item.skillID, &item.mastery,
			&item.evidenceCount, &item.distinctQuestions, &item.attempts, &item.last); err != nil {
			return nil, err
		}
		bySkill[item.subjectID+"\x00"+item.skillID] = item
	}
	if err = sourceRows.Err(); err != nil {
		return nil, err
	}
	out := append([]learning.SkillProgress(nil), rows...)
	for i := range out {
		if !out[i].LastEvidenceAt.After(asOf) {
			continue
		}
		item := bySkill[out[i].SubjectID+"\x00"+out[i].SkillID]
		out[i].Mastery = item.mastery
		out[i].Attempts = item.attempts
		out[i].EvidenceCount = item.evidenceCount
		out[i].LastEvidenceAt = item.last
		out[i].Status = learning.SkillStatusFor(item.mastery, item.evidenceCount, item.distinctQuestions, item.last, asOf)
		out[i].RecommendedAction = learning.RecommendedAction(item.mastery, item.attempts)
	}
	return out, nil
}
