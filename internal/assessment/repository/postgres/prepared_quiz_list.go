package postgres

import (
	"context"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// ListPreparedQuizzes returns the prepared quizzes a student may start, with
// the attempt budget the direct-start guard enforces. The attempt count uses
// the same filter as startDirect (direct rows only: no assignment, session or
// placement), so the card's CanStart matches what POST /attempts will allow.
// Only the budget is revision-specific. An eligible card can also resume an
// older immutable direct attempt owned by this learner; canonical Get checks
// ownership and reads the attempt's pinned revision.
func (r *Repository) ListPreparedQuizzes(ctx context.Context, student string) ([]assessment.PreparedQuizCard, error) {
	rows, err := r.db.Query(ctx, `SELECT a.id::text,v.title,COALESCE(s.name,''),d.mode,d.due_exclusive,
 (SELECT count(*)::int FROM assessment_version_questions aq JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version WHERE aq.assessment_id=a.id AND aq.assessment_version=v.version),
 v.max_attempts,
 (SELECT count(*)::int FROM assessment_attempts x WHERE x.assessment_id=a.id AND x.assessment_version=v.version AND x.student_id=$1::uuid AND x.assignment_id IS NULL AND x.session_id IS NULL AND x.placement_id IS NULL),
 COALESCE((SELECT x.id::text FROM assessment_attempts x WHERE x.assessment_id=a.id AND x.student_id=$1::uuid AND x.assignment_id IS NULL AND x.session_id IS NULL AND x.placement_id IS NULL AND x.status='in_progress' AND (x.expires_at IS NULL OR x.expires_at>clock_timestamp()) ORDER BY x.started_at DESC,x.id DESC LIMIT 1),'')
 FROM prepared_quiz_distributions d JOIN assessments a ON a.id=d.assessment_id
 JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=a.published_version
		LEFT JOIN subjects s ON s.id=v.subject_id
		WHERE prepared_quiz_is_eligible(a.id,$1::uuid,v.version) ORDER BY a.created_at DESC,a.id DESC`, student)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := []assessment.PreparedQuizCard{}
	for rows.Next() {
		var c assessment.PreparedQuizCard
		if err = rows.Scan(&c.ID, &c.Title, &c.SubjectName, &c.Mode, &c.DueExclusive, &c.QuestionCount, &c.MaxAttempts, &c.AttemptCount, &c.InProgressAttemptID); err != nil {
			return nil, err
		}
		c.CanStart = c.AttemptCount < c.MaxAttempts
		out = append(out, c)
	}
	return out, rows.Err()
}
