package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// Snapshot the approved bank versions in a single statement before the Start
// transaction commits. None of the attempt readers consult the bank head again.
// Only platform-authored direct and placement starts use the live bank; school,
// assignment, and live-session versions retain the existing authored contract.
// If the bank has no publication in scope, preserve the revision explicitly
// published with the assessment rather than read an editorial head.
func snapshotPreparedAttemptQuestions(ctx context.Context, tx pgx.Tx, attemptID, assessmentID string, version int) error {
	var valid bool
	err := tx.QueryRow(ctx, `
		WITH resolved AS MATERIALIZED (
			SELECT aq.question_id, aq.question_version AS authored_version,
			       COALESCE(p.version, aq.question_version) AS attempt_version
			FROM assessment_version_questions aq
			JOIN assessments a ON a.id=aq.assessment_id
			JOIN assessment_versions v ON (v.assessment_id,v.version)=(aq.assessment_id,aq.assessment_version)
			LEFT JOIN assessment_sections s
			  ON (s.id,s.assessment_id,s.assessment_version)=(aq.section_id,aq.assessment_id,aq.assessment_version)
			LEFT JOIN published_question_revisions p ON p.id=aq.question_id
			  AND a.owner_type='platform' AND p.owner_type IN ('platform','teacher') AND p.path_id=v.path_id
			  AND (COALESCE(s.subject_id,v.subject_id) IS NULL OR p.subject_id=COALESCE(s.subject_id,v.subject_id))
			WHERE aq.assessment_id=$2::uuid AND aq.assessment_version=$3
		), scorable AS MATERIALIZED (
			SELECT r.* FROM resolved r
			JOIN question_versions qv ON (qv.question_id,qv.version)=(r.question_id,r.attempt_version)
			JOIN question_options qo ON (qo.question_id,qo.version,qo.option_index)=(qv.question_id,qv.version,qv.correct_option_index)
		), snapshotted AS (
			INSERT INTO assessment_attempt_question_overrides(attempt_id,assessment_id,assessment_version,question_id,question_version)
			SELECT $1::uuid,$2::uuid,$3,question_id,attempt_version FROM scorable WHERE attempt_version<>authored_version
		)
		SELECT count(*)>0 AND count(*)=(SELECT count(*) FROM scorable) FROM resolved
	`, attemptID, assessmentID, version).Scan(&valid)
	if err != nil {
		return mapError(err)
	}
	if !valid {
		return assessment.ErrConflict
	}
	return nil
}
