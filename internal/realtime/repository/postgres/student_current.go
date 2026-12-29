package postgres

import (
	"context"
	"time"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// StudentCurrentFingerprint reads only the active published pins and this
// learner's answers. The version/option row identities also invalidate the
// projection if a pinned question is repaired in place; no large question
// text or image bytes need detoasting or transfer. One SQL snapshot covers
// every component, including competition expiry at the service's clock.
func (r *Repository) StudentCurrentFingerprint(ctx context.Context, sessionID, studentID string, now time.Time) (realtime.StudentCurrentFingerprint, error) {
	var out realtime.StudentCurrentFingerprint
	err := r.db.QueryRow(ctx, `
	  SELECT s.status,s.revision,encode(sha256(convert_to(jsonb_build_array(
	    s.status,s.revision,s.published_mode,s.active_batch_id,s.active_question_ordinal,
	    b.competition_enabled,b.challenge_duration_seconds,b.timer_started_at,b.timer_ends_at,
	    COALESCE(b.timer_ends_at<=$3::timestamptz,false),
	    COALESCE((
	      SELECT jsonb_agg(jsonb_build_array(
	        q.ordinal,q.question_id,q.question_version,q.published_at,q.revealed_at,q.challenge_duration_seconds,
	        v.xmin::text,
	        (SELECT jsonb_agg(jsonb_build_array(o.option_index,o.xmin::text) ORDER BY o.option_index)
	         FROM question_options o WHERE o.question_id=q.question_id AND o.version=q.question_version),
	        response.selected_option_index,response.updated_at,response.xmin::text
	      ) ORDER BY q.ordinal)
	      FROM classroom_questions q
	      LEFT JOIN question_versions v ON v.question_id=q.question_id AND v.version=q.question_version
	      LEFT JOIN classroom_responses response ON response.session_id=q.session_id
	        AND response.question_ordinal=q.ordinal AND response.student_id=$2::uuid
	      WHERE q.session_id=s.id AND q.published_at IS NOT NULL
	        AND ((s.published_mode='single' AND q.ordinal=s.active_question_ordinal)
	          OR (s.published_mode='batch' AND q.batch_id=s.active_batch_id))
	    ),'[]'::jsonb)
	  )::text,'UTF8')),'hex')
	  FROM classroom_sessions s
	  LEFT JOIN classroom_batches b ON b.id=s.active_batch_id AND b.session_id=s.id
	  WHERE s.id=$1::uuid
	`, sessionID, studentID, now).Scan(&out.Status, &out.Revision, &out.Digest)
	return out, mapError(err)
}
