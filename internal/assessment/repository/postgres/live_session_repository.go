package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

func (r *Repository) LiveByCode(ctx context.Context, student, code string) (assessment.LiveJoin, error) {
	var out assessment.LiveJoin
	err := r.db.QueryRow(ctx, `
		SELECT s.id::text,s.assessment_id::text,s.assessment_version,v.title,s.session_code,s.opens_at,s.closes_at,
		       (SELECT count(*)::int FROM assessment_attempts x WHERE x.session_id=s.id AND x.student_id=$1::uuid),
		       v.max_attempts
		  FROM assessment_sessions s
		  JOIN assessments a ON a.id=s.assessment_id
		  JOIN assessment_versions v ON v.assessment_id=s.assessment_id AND v.version=s.assessment_version
		 WHERE lower(s.session_code)=lower($2)
		   AND s.channel='live'
		   AND s.status='active'
		   AND (s.opens_at IS NULL OR s.opens_at<=now())
		   AND (s.closes_at IS NULL OR s.closes_at>now())
		   AND a.workflow_status='approved'
		   AND a.is_published=true
		   AND a.is_visible=true
		   AND ((a.owner_school_id IS NULL AND a.school_draft_school_id IS NULL)
		     OR s.school_id=COALESCE(a.owner_school_id,a.school_draft_school_id))
		   AND (s.school_id IS NULL OR NOT EXISTS(SELECT 1 FROM school_contracts sc WHERE sc.school_id=s.school_id)
		     OR `+schoolAssessmentContractActiveSQL("s.school_id")+`)
		   AND (
			 s.school_id IS NULL
			 OR EXISTS(
				SELECT 1 FROM school_memberships sm JOIN schools school ON school.id=sm.school_id AND school.status='active'
				 WHERE sm.school_id=s.school_id AND sm.user_id=$1::uuid AND sm.role='student' AND sm.status='active'
			 )
		   )
		   AND (
			 s.class_id IS NULL
			 OR EXISTS(
				SELECT 1 FROM class_memberships cm JOIN classes class ON class.id=cm.class_id AND class.status='active'
				 JOIN schools school ON school.id=class.school_id AND school.status='active'
				 WHERE cm.class_id=s.class_id AND cm.user_id=$1::uuid AND cm.status='active'
				 AND (s.school_id IS NULL OR class.school_id=s.school_id)
				 AND EXISTS (SELECT 1 FROM school_memberships pupil WHERE pupil.school_id=class.school_id AND pupil.user_id=$1::uuid AND pupil.role='student' AND pupil.status='active')
			 )
		   )
	`, student, code).Scan(
		&out.SessionID, &out.AssessmentID, &out.AssessmentVersion, &out.Title, &out.SessionCode,
		&out.OpensAt, &out.ClosesAt, &out.AttemptCount, &out.MaxAttempts,
	)
	if err != nil {
		return out, mapError(err)
	}
	out.CanStart = out.AttemptCount < out.MaxAttempts
	return out, nil
}

func (r *Repository) StartLive(ctx context.Context, student, sessionID, startKey string) (assessment.Attempt, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Attempt{}, err
	}
	defer tx.Rollback(ctx)
	if err := lockStudentStart(ctx, tx, "live", sessionID, student); err != nil {
		return assessment.Attempt{}, err
	}

	var existingID, existingStudent, existingSession string
	err = tx.QueryRow(ctx, `
		SELECT id::text,student_id::text,COALESCE(session_id::text,'')
		  FROM assessment_attempts
		 WHERE start_key=$1
	`, startKey).Scan(&existingID, &existingStudent, &existingSession)
	if err == nil {
		if existingStudent != student || existingSession != sessionID {
			return assessment.Attempt{}, assessment.ErrConflict
		}
		if err = tx.Commit(ctx); err != nil {
			return assessment.Attempt{}, err
		}
		return r.GetAttempt(ctx, existingID)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return assessment.Attempt{}, err
	}

	var assessmentID string
	var version, maxAttempts int
	var timeLimit *int
	var closesAt *time.Time
	err = tx.QueryRow(ctx, `
		SELECT s.assessment_id::text,s.assessment_version,v.max_attempts,v.time_limit_seconds,s.closes_at
		  FROM assessment_sessions s
		  JOIN assessments a ON a.id=s.assessment_id
		  JOIN assessment_versions v ON v.assessment_id=s.assessment_id AND v.version=s.assessment_version
		 WHERE s.id=$1::uuid
		   AND s.channel='live'
		   AND s.status='active'
		   AND (s.opens_at IS NULL OR s.opens_at<=now())
		   AND (s.closes_at IS NULL OR s.closes_at>now())
		   AND a.workflow_status='approved'
		   AND a.is_published=true
		   AND a.is_visible=true
		   AND ((a.owner_school_id IS NULL AND a.school_draft_school_id IS NULL)
		     OR s.school_id=COALESCE(a.owner_school_id,a.school_draft_school_id))
		   AND (s.school_id IS NULL OR NOT EXISTS(SELECT 1 FROM school_contracts sc WHERE sc.school_id=s.school_id)
		     OR `+schoolAssessmentContractActiveSQL("s.school_id")+`)
		   AND (
			 s.school_id IS NULL
			 OR EXISTS(SELECT 1 FROM school_memberships sm JOIN schools school ON school.id=sm.school_id AND school.status='active' WHERE sm.school_id=s.school_id AND sm.user_id=$2::uuid AND sm.role='student' AND sm.status='active')
		   )
		   AND (
			 s.class_id IS NULL
			 OR EXISTS(SELECT 1 FROM class_memberships cm JOIN classes class ON class.id=cm.class_id AND class.status='active' JOIN schools school ON school.id=class.school_id AND school.status='active' WHERE cm.class_id=s.class_id AND cm.user_id=$2::uuid AND cm.status='active' AND (s.school_id IS NULL OR class.school_id=s.school_id) AND EXISTS (SELECT 1 FROM school_memberships pupil WHERE pupil.school_id=class.school_id AND pupil.user_id=$2::uuid AND pupil.role='student' AND pupil.status='active'))
		   )
		 FOR SHARE OF s
	`, sessionID, student).Scan(&assessmentID, &version, &maxAttempts, &timeLimit, &closesAt)
	if err != nil {
		return assessment.Attempt{}, mapError(err)
	}

	var invalid bool
	if err = tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM assessment_version_questions aq
			JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version
			WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2 AND qv.correct_option_index IS NULL
		) OR NOT EXISTS(
			SELECT 1 FROM assessment_version_questions WHERE assessment_id=$1::uuid AND assessment_version=$2
		)
	`, assessmentID, version).Scan(&invalid); err != nil {
		return assessment.Attempt{}, err
	}
	if invalid {
		return assessment.Attempt{}, assessment.ErrConflict
	}

	var used int
	if err = tx.QueryRow(ctx, `
		SELECT count(*)::int FROM assessment_attempts
		 WHERE session_id=$1::uuid AND student_id=$2::uuid
	`, sessionID, student).Scan(&used); err != nil {
		return assessment.Attempt{}, err
	}
	if used >= maxAttempts {
		return assessment.Attempt{}, assessment.ErrConflict
	}

	var id string
	var expiresAt *time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO assessment_attempts(
			assessment_id,assessment_version,student_id,session_id,attempt_number,start_key,expires_at,source_context
		) VALUES(
			$1::uuid,$2,$3::uuid,$4::uuid,$5,$6,
			CASE
				WHEN $7::int IS NULL THEN $8::timestamptz
				WHEN $8::timestamptz IS NULL THEN now()+make_interval(secs=>$7)
				ELSE LEAST(now()+make_interval(secs=>$7),$8::timestamptz)
			END,
			jsonb_build_object('type','session','channel','live','sessionId',$4::text)
		)
		RETURNING id::text,expires_at
	`, assessmentID, version, student, sessionID, used+1, startKey, timeLimit, closesAt).Scan(&id, &expiresAt)
	if err != nil {
		return assessment.Attempt{}, mapError(err)
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  student,
		Action:       "assessment.session.attempt.start",
		ResourceType: "assessment_attempt",
		ResourceID:   id,
		Metadata: map[string]any{
			"sessionId":    sessionID,
			"assessmentId": assessmentID,
			"version":      version,
		},
	}); err != nil {
		return assessment.Attempt{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Attempt{}, err
	}
	return r.GetAttempt(ctx, id)
}
