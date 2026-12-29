package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
)

// A school-directed session must use authenticated learners in the school's
// real audience; school-private material must never become an anonymous code.
func validSchoolSessionChannel(boundSchool, schoolID string, channel assessment.SessionChannel) bool {
	if boundSchool != "" && boundSchool != schoolID {
		return false
	}
	if schoolID != "" && channel != assessment.SessionLive {
		return false
	}
	return true
}

func sessionAudience(classID string) ([]string, bool) {
	if classID == "" {
		return nil, true
	}
	return []string{classID}, false
}

// currentSchoolSessionScopeSQL matches the class/whole-school write audience
// and filters before LIMIT/OFFSET, not by repeated per-session DB reads. It
// uses trusted local aliases s (session) and c (classes) and actor $4.
func currentSchoolSessionScopeSQL() string {
	return `s.school_id IS NOT NULL
	AND EXISTS(SELECT 1 FROM schools school WHERE school.id=s.school_id AND school.status='active')
	AND ` + schoolAssessmentContractActiveSQL("s.school_id") + `
	AND (s.class_id IS NULL OR EXISTS(SELECT 1 FROM classes c WHERE c.id=s.class_id AND c.school_id=s.school_id AND c.status='active'))
	AND EXISTS(
		SELECT 1 FROM assessments a WHERE a.id=s.assessment_id
		AND (
		  (a.owner_type='school' AND a.owner_school_id=s.school_id AND (
		    ` + schoolAdminAssessmentScopeSQL("$4::uuid", "s.school_id") + ` OR
		    ` + supervisorAssessmentScopeSQL("$4::uuid", "s.school_id", true) + ` OR
		    (s.class_id IS NOT NULL AND EXISTS(
		      SELECT 1 FROM classes c WHERE c.id=s.class_id AND c.school_id=s.school_id AND c.status='active'
		        AND ` + orgpg.SupervisorClassScopeSQL("$4") + `
		    ))
		  ))
		  OR (s.class_id IS NOT NULL AND (
		    (a.owner_type='teacher' AND (a.owner_user_id=$4::uuid OR a.assigned_teacher_id=$4::uuid))
		    OR (a.owner_type='school' AND a.owner_school_id=s.school_id AND a.assigned_teacher_id=$4::uuid)
		  ) AND EXISTS(` + activeTeacherAssessmentAssignmentsSQL("$4::uuid", "s.school_id") + ` AND ta.class_id=s.class_id))
		)
	)`
}

func (r *Repository) CreateSession(ctx context.Context, actor string, roles []identity.Role, w assessment.SessionWrite, code string) (assessment.Session, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Session{}, err
	}
	defer tx.Rollback(ctx)

	if w.SchoolID != "" {
		classIDs, wholeSchool := sessionAudience(w.ClassID)
		if scopeErr := r.assignmentScopeAllows(ctx, tx, actor, roles, w.SchoolID, w.AssessmentID, classIDs, nil, wholeSchool); scopeErr != nil {
			return assessment.Session{}, scopeErr
		}
	}
	if w.ClassID != "" {
		var ok bool
		if err = tx.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1 FROM classes
			 WHERE id=$1::uuid AND school_id=$2::uuid AND status='active'
			)
		`, w.ClassID, w.SchoolID).Scan(&ok); err != nil {
			return assessment.Session{}, err
		}
		if !ok {
			return assessment.Session{}, assessment.ErrConflict
		}
	}

	var version int
	var boundSchool string
	err = tx.QueryRow(ctx, `
		SELECT published_version,COALESCE(owner_school_id::text,school_draft_school_id::text,'')
		  FROM assessments
		 WHERE id=$1::uuid
		   AND workflow_status='approved'
		   AND is_published=true
		   AND is_visible=true
		 FOR UPDATE
	`, w.AssessmentID).Scan(&version, &boundSchool)
	if err != nil {
		return assessment.Session{}, mapError(err)
	}
	if !validSchoolSessionChannel(boundSchool, w.SchoolID, w.Channel) {
		return assessment.Session{}, assessment.ErrConflict
	}

	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO assessment_sessions(
			assessment_id,assessment_version,channel,session_code,status,school_id,class_id,
			opens_at,closes_at,max_submissions,created_by
		) VALUES(
			$1::uuid,$2,$3,$4,'scheduled',NULLIF($5,'')::uuid,NULLIF($6,'')::uuid,
			$7,$8,$9,$10::uuid
		)
		RETURNING id::text
	`, w.AssessmentID, version, string(w.Channel), code, w.SchoolID, w.ClassID, w.OpensAt, w.ClosesAt, w.MaxSubmissions, actor).Scan(&id)
	if err != nil {
		return assessment.Session{}, mapError(err)
	}

	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actor,
		Action:       "assessment.session.create",
		ResourceType: "assessment_session",
		ResourceID:   id,
		Metadata: map[string]any{
			"assessmentId": w.AssessmentID,
			"version":      version,
			"channel":      w.Channel,
		},
	}); err != nil {
		return assessment.Session{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Session{}, err
	}
	return r.GetSession(ctx, id)
}

func scanSession(row pgx.Row) (assessment.Session, error) {
	var s assessment.Session
	err := row.Scan(
		&s.ID, &s.AssessmentID, &s.AssessmentVersion, &s.Title, &s.Channel, &s.SessionCode,
		&s.Status, &s.SchoolID, &s.ClassID, &s.OpensAt, &s.ClosesAt, &s.MaxSubmissions,
		&s.CreatedAt, &s.UpdatedAt,
	)
	return s, err
}

func (r *Repository) GetSession(ctx context.Context, id string) (assessment.Session, error) {
	row := r.db.QueryRow(ctx, `
		SELECT s.id::text,s.assessment_id::text,s.assessment_version,v.title,s.channel,s.session_code,s.status,
		       COALESCE(s.school_id::text,''),COALESCE(s.class_id::text,''),s.opens_at,s.closes_at,s.max_submissions,
		       s.created_at,s.updated_at
		  FROM assessment_sessions s
		  JOIN assessment_versions v ON v.assessment_id=s.assessment_id AND v.version=s.assessment_version
		 WHERE s.id=$1::uuid
	`, id)
	out, err := scanSession(row)
	if err != nil {
		return out, mapError(err)
	}
	return out, nil
}

func (r *Repository) ListSessions(ctx context.Context, assessmentID, actor string, roles []identity.Role, page, limit int) (assessment.SessionPage, error) {
	args := []any{assessmentID, limit + 1, (page - 1) * limit}
	scope := ""
	if !has(roles, identity.RoleAdmin) {
		args = append(args, actor)
		scope = ` AND (
			(s.school_id IS NULL AND (
				s.created_by=$4::uuid OR EXISTS(
				  SELECT 1 FROM assessments a WHERE a.id=s.assessment_id
				  AND (a.owner_user_id=$4::uuid OR a.assigned_teacher_id=$4::uuid)
				)
			)) OR (` + currentSchoolSessionScopeSQL() + `)
		)`
	}
	rows, err := r.db.Query(ctx, `
		SELECT s.id::text,s.assessment_id::text,s.assessment_version,v.title,s.channel,s.session_code,s.status,
		       COALESCE(s.school_id::text,''),COALESCE(s.class_id::text,''),s.opens_at,s.closes_at,s.max_submissions,
		       s.created_at,s.updated_at
		  FROM assessment_sessions s
		  JOIN assessment_versions v ON v.assessment_id=s.assessment_id AND v.version=s.assessment_version
		 WHERE s.assessment_id=$1::uuid`+scope+`
		 ORDER BY s.created_at DESC,s.id DESC
		 LIMIT $2 OFFSET $3
	`, args...)
	if err != nil {
		return assessment.SessionPage{}, err
	}
	defer rows.Close()

	out := assessment.SessionPage{Page: page, Limit: limit}
	for rows.Next() {
		var s assessment.Session
		if err = rows.Scan(
			&s.ID, &s.AssessmentID, &s.AssessmentVersion, &s.Title, &s.Channel, &s.SessionCode,
			&s.Status, &s.SchoolID, &s.ClassID, &s.OpensAt, &s.ClosesAt, &s.MaxSubmissions,
			&s.CreatedAt, &s.UpdatedAt,
		); err != nil {
			return out, err
		}
		out.Items = append(out.Items, s)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	if len(out.Items) > limit {
		out.HasMore = true
		out.Items = out.Items[:limit]
	}
	return out, nil
}

func (r *Repository) SetSessionStatus(ctx context.Context, actor string, roles []identity.Role, id string, status assessment.SessionStatus) (assessment.Session, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Session{}, err
	}
	defer tx.Rollback(ctx)

	var assessmentID, schoolID, classID, boundSchool string
	var channel assessment.SessionChannel
	err = tx.QueryRow(ctx, `
		SELECT s.assessment_id::text,COALESCE(s.school_id::text,''),COALESCE(s.class_id::text,''),s.channel,
		  COALESCE(a.owner_school_id::text,a.school_draft_school_id::text,'')
		  FROM assessment_sessions s JOIN assessments a ON a.id=s.assessment_id
		 WHERE s.id=$1::uuid
		 FOR UPDATE OF s,a
	`, id).Scan(&assessmentID, &schoolID, &classID, &channel, &boundSchool)
	if err != nil {
		return assessment.Session{}, mapError(err)
	}
	if status == assessment.SessionActive && !validSchoolSessionChannel(boundSchool, schoolID, channel) {
		return assessment.Session{}, assessment.ErrConflict
	}
	if schoolID != "" {
		classIDs, wholeSchool := sessionAudience(classID)
		if scopeErr := r.assignmentScopeAllows(ctx, tx, actor, roles, schoolID, assessmentID, classIDs, nil, wholeSchool); scopeErr != nil {
			return assessment.Session{}, scopeErr
		}
	}
	tag, err := tx.Exec(ctx, `
		UPDATE assessment_sessions
		   SET status=$2,updated_at=now()
		 WHERE id=$1::uuid
	`, id, string(status))
	if err != nil {
		return assessment.Session{}, mapError(err)
	}
	if tag.RowsAffected() != 1 {
		return assessment.Session{}, assessment.ErrNotFound
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actor,
		Action:       "assessment.session.status",
		ResourceType: "assessment_session",
		ResourceID:   id,
		Metadata:     map[string]any{"status": status},
	}); err != nil {
		return assessment.Session{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Session{}, err
	}
	return r.GetSession(ctx, id)
}
