package postgres

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
)

func has(r []identity.Role, x identity.Role) bool {
	for _, v := range r {
		if v == x {
			return true
		}
	}
	return false
}
func (r *Repository) CreateAssignment(ctx context.Context, actor string, roles []identity.Role, aid string, w assessment.AssignmentWrite) (assessment.Assignment, error) {
	tx, e := r.db.Begin(ctx)
	if e != nil {
		return assessment.Assignment{}, e
	}
	defer tx.Rollback(ctx)
	definition, e := r.authorizeAssignmentDefinition(ctx, tx, actor, roles, aid, w)
	if e != nil {
		return assessment.Assignment{}, e
	}
	if w.ExpectedClassID != "" {
		if definition.BoundSchool == "" {
			return assessment.Assignment{}, assessment.ErrConflict
		}
		if err := lockSupportAssignmentRoster(ctx, tx, w); err != nil {
			return assessment.Assignment{}, err
		}
	}
	ver := definition.Version
	var id string
	e = tx.QueryRow(ctx, `INSERT INTO assessment_assignments(assessment_id,assessment_version,school_id,opens_at,closes_at,max_attempts_override,supervisor_message,created_by) VALUES($1::uuid,$2,$3::uuid,$4,$5,$6,$7,$8::uuid) RETURNING id::text`, aid, ver, w.SchoolID, w.OpensAt, w.ClosesAt, w.MaxAttemptsOverride, w.SupervisorMessage, actor).Scan(&id)
	if e != nil {
		return assessment.Assignment{}, mapError(e)
	}
	if definition.BoundSchool != "" {
		if err := insertSchoolBoundAssignmentTargets(ctx, tx, actor, id, definition, w); err != nil {
			return assessment.Assignment{}, err
		}
	} else if len(w.UserIDs) > 0 {
		tag, err := tx.Exec(ctx, `
			INSERT INTO assessment_assignment_users(assignment_id,user_id)
			SELECT $1::uuid, cm.user_id
			FROM unnest($2::uuid[]) AS requested(user_id)
			JOIN class_memberships cm ON cm.user_id=requested.user_id
			JOIN classes c ON c.id=cm.class_id
			WHERE cm.status='active' AND c.school_id=$3::uuid AND c.status='active'
			  AND EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=cm.user_id AND ur.role='student')
			  AND (NOT $4::boolean OR EXISTS(SELECT 1 FROM users u
			    JOIN school_memberships sm ON sm.user_id=u.id AND sm.school_id=$3::uuid
			      AND sm.role='student' AND sm.status='active'
			    WHERE u.id=cm.user_id AND u.status='active'))
			ON CONFLICT DO NOTHING
		`, id, w.UserIDs, w.SchoolID, definition.OwnerType == assessment.OwnerSchool && definition.Access == assessment.AccessPrivate)
		if err != nil {
			return assessment.Assignment{}, mapError(err)
		}
		if tag.RowsAffected() != int64(len(w.UserIDs)) {
			return assessment.Assignment{}, assessment.ErrConflict
		}
	}
	if definition.BoundSchool == "" && len(w.ClassIDs) > 0 {
		tag, err := tx.Exec(ctx, `
			INSERT INTO assessment_assignment_classes(assignment_id,class_id)
			SELECT $1::uuid, c.id
			FROM unnest($2::uuid[]) AS requested(class_id)
			JOIN classes c ON c.id=requested.class_id
			WHERE c.school_id=$3::uuid AND c.status='active'
			ON CONFLICT DO NOTHING
		`, id, w.ClassIDs, w.SchoolID)
		if err != nil {
			return assessment.Assignment{}, mapError(err)
		}
		if tag.RowsAffected() != int64(len(w.ClassIDs)) {
			return assessment.Assignment{}, assessment.ErrConflict
		}
	}
	if e = r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "assessment.assignment.create", ResourceType: "assessment_assignment", ResourceID: id, Metadata: map[string]any{"assessmentId": aid, "version": ver, "schoolId": w.SchoolID}}); e != nil {
		return assessment.Assignment{}, e
	}
	if e = tx.Commit(ctx); e != nil {
		return assessment.Assignment{}, e
	}
	return r.getAssignment(ctx, id)
}
func (r *Repository) getAssignment(ctx context.Context, id string) (assessment.Assignment, error) {
	var a assessment.Assignment
	e := r.db.QueryRow(ctx, `SELECT id::text,assessment_id::text,assessment_version,COALESCE(school_id::text,''),status,opens_at,closes_at,max_attempts_override,supervisor_message,created_at,updated_at FROM assessment_assignments WHERE id=$1::uuid`, id).Scan(&a.ID, &a.AssessmentID, &a.AssessmentVersion, &a.SchoolID, &a.Status, &a.OpensAt, &a.ClosesAt, &a.MaxAttemptsOverride, &a.SupervisorMessage, &a.CreatedAt, &a.UpdatedAt)
	if e != nil {
		return a, mapError(e)
	}
	rows, e := r.db.Query(ctx, `SELECT user_id::text FROM assessment_assignment_users WHERE assignment_id=$1::uuid ORDER BY user_id`, id)
	if e != nil {
		return a, e
	}
	for rows.Next() {
		var x string
		if e = rows.Scan(&x); e != nil {
			rows.Close()
			return a, e
		}
		a.UserIDs = append(a.UserIDs, x)
	}
	rows.Close()
	if e = rows.Err(); e != nil {
		return a, e
	}
	rows, e = r.db.Query(ctx, `SELECT class_id::text FROM assessment_assignment_classes WHERE assignment_id=$1::uuid ORDER BY class_id`, id)
	if e != nil {
		return a, e
	}
	for rows.Next() {
		var x string
		if e = rows.Scan(&x); e != nil {
			rows.Close()
			return a, e
		}
		a.ClassIDs = append(a.ClassIDs, x)
	}
	rows.Close()
	if e = rows.Err(); e != nil {
		return a, e
	}
	return a, nil
}
func (r *Repository) ListAssignments(ctx context.Context, actor string, roles []identity.Role, aid string, page, limit int) (assessment.AssignmentPage, error) {
	args := []any{aid, limit + 1, (page - 1) * limit}
	scope := ""
	if !has(roles, identity.RoleAdmin) {
		args = append(args, actor, has(roles, identity.RoleTeacher))
		scope = ` AND ((d.school_draft_school_id IS NULL AND (a.created_by=$4::uuid OR (a.school_id IS NOT NULL AND (
			EXISTS(` + activeTeacherAssessmentAssignmentsSQL("$4::uuid", "a.school_id") + `)
			OR ` + canManageSchoolScopeSQL("$4::uuid", "a.school_id") + `))))
			OR ($5::boolean AND ` + schoolBoundAssignmentManagementSQL("$4::uuid") + `))`
	}
	rows, e := r.db.Query(ctx, `SELECT a.id::text,a.assessment_id::text,a.assessment_version,COALESCE(a.school_id::text,''),a.status,a.opens_at,a.closes_at,a.max_attempts_override,a.supervisor_message,a.created_at,a.updated_at,d.school_draft_school_id IS NOT NULL
	  FROM assessment_assignments a JOIN assessments d ON d.id=a.assessment_id WHERE a.assessment_id=$1::uuid`+scope+` ORDER BY a.created_at DESC,a.id DESC LIMIT $2 OFFSET $3`, args...)
	if e != nil {
		return assessment.AssignmentPage{}, mapError(e)
	}
	defer rows.Close()
	out := assessment.AssignmentPage{Page: page, Limit: limit}
	var schoolBound bool
	for rows.Next() {
		var a assessment.Assignment
		if e = rows.Scan(&a.ID, &a.AssessmentID, &a.AssessmentVersion, &a.SchoolID, &a.Status, &a.OpensAt, &a.ClosesAt, &a.MaxAttemptsOverride, &a.SupervisorMessage, &a.CreatedAt, &a.UpdatedAt, &schoolBound); e != nil {
			return out, e
		}
		out.Items = append(out.Items, a)
	}
	rows.Close()
	if e = rows.Err(); e != nil {
		return assessment.AssignmentPage{}, e
	}
	if !has(roles, identity.RoleAdmin) && !schoolBound {
		ids := make([]string, len(out.Items))
		for i, item := range out.Items {
			ids[i] = item.ID
		}
		targetsByID, targetErr := assignmentTargetsFor(ctx, r.db, ids)
		if targetErr != nil {
			return assessment.AssignmentPage{}, targetErr
		}
		filtered := make([]assessment.Assignment, 0, len(out.Items))
		for _, item := range out.Items {
			targets := targetsByID[item.ID]
			if scopeErr := r.assignmentScopeAllows(ctx, r.db, actor, roles, item.SchoolID, aid, targets.classIDs, targets.userIDs, targets.wholeSchool); scopeErr != nil {
				if errors.Is(scopeErr, assessment.ErrConflict) {
					continue
				}
				return assessment.AssignmentPage{}, scopeErr
			}
			filtered = append(filtered, item)
		}
		out.Items = filtered
	}
	if len(out.Items) > limit {
		out.HasMore = true
		out.Items = out.Items[:limit]
	}
	return out, nil
}
func (r *Repository) SetAssignmentStatus(ctx context.Context, actor string, roles []identity.Role, id string, status assessment.AssignmentStatus) (assessment.Assignment, error) {
	tx, e := r.db.Begin(ctx)
	if e != nil {
		return assessment.Assignment{}, e
	}
	defer tx.Rollback(ctx)
	var school, aid, boundSchool string
	var owner assessment.OwnerType
	var version int
	e = tx.QueryRow(ctx, `SELECT COALESCE(aa.school_id::text,''),aa.assessment_id::text,aa.assessment_version,a.owner_type,COALESCE(a.school_draft_school_id::text,'')
	  FROM assessment_assignments aa JOIN assessments a ON a.id=aa.assessment_id WHERE aa.id=$1::uuid FOR UPDATE OF aa,a`, id).Scan(&school, &aid, &version, &owner, &boundSchool)
	if e != nil {
		return assessment.Assignment{}, mapError(e)
	}
	if boundSchool != "" && status != assessment.AssignmentActive {
		// Closing/cancelling is not a new licensed grant, but requires the
		// exact current subject/class authority (or platform admin oversight).
		if e = authorizeSchoolBoundAssignmentStop(ctx, tx, actor, roles, id); e != nil {
			return assessment.Assignment{}, e
		}
	} else {
		classIDs, userIDs, wholeSchool, e := assignmentTargetIDsFrom(ctx, tx, id)
		if e != nil {
			return assessment.Assignment{}, e
		}
		if e = r.assignmentScopeAllows(ctx, tx, actor, roles, school, aid, classIDs, userIDs, wholeSchool); e != nil {
			return assessment.Assignment{}, e
		}
		if status == assessment.AssignmentActive && (boundSchool != "" || owner == assessment.OwnerSchool) {
			w := assessment.AssignmentWrite{SchoolID: school, ClassIDs: classIDs, UserIDs: userIDs}
			if e = authorizeSchoolAssignmentReactivation(ctx, tx, actor, roles, aid, version, w, wholeSchool); e != nil {
				return assessment.Assignment{}, e
			}
		}
	}
	_, e = tx.Exec(ctx, `UPDATE assessment_assignments SET status=$2,updated_at=now() WHERE id=$1::uuid`, id, string(status))
	if e != nil {
		return assessment.Assignment{}, mapError(e)
	}
	if e = r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "assessment.assignment.status", ResourceType: "assessment_assignment", ResourceID: id, Metadata: map[string]any{"status": status}}); e != nil {
		return assessment.Assignment{}, e
	}
	if e = tx.Commit(ctx); e != nil {
		return assessment.Assignment{}, e
	}
	return r.getAssignment(ctx, id)
}
func (r *Repository) ListLearnerAssignments(ctx context.Context, student string, page, limit int) ([]assessment.LearnerAssignment, bool, error) {
	return listLearnerAssignmentsFrom(ctx, r.db, student, page, limit)
}

// Same audience contract in browsing and attempt-starting. A school_id is
// scope only; whole-school eligibility needs an explicit audience flag AND
// an active student membership at that exact school.
func learnerAssignmentAudienceSQL(studentPlaceholder string) string {
	return fmt.Sprintf(`(
		(a.school_id IS NULL AND EXISTS (
			SELECT 1 FROM assessment_assignment_users au WHERE au.assignment_id=a.id AND au.user_id=%[1]s::uuid
		))
		OR (a.school_id IS NOT NULL AND EXISTS (
			SELECT 1 FROM school_memberships sm JOIN schools s ON s.id=sm.school_id
			WHERE sm.school_id=a.school_id AND sm.user_id=%[1]s::uuid
			  AND sm.role='student' AND sm.status='active' AND s.status='active'
		)
		AND (NOT EXISTS(SELECT 1 FROM school_contracts sc WHERE sc.school_id=a.school_id)
			OR EXISTS(SELECT 1 FROM school_contracts sc
				JOIN school_contract_modules scm ON scm.contract_id=sc.id
				WHERE sc.school_id=a.school_id AND sc.status='active'
				 AND (sc.valid_from IS NULL OR sc.valid_from<=now())
				 AND (sc.valid_until IS NULL OR sc.valid_until>=now())
				 AND scm.module_code='SCHOOL_ASSESSMENTS' AND scm.enabled))
		AND (a.targets_entire_school OR EXISTS (
			SELECT 1 FROM assessment_assignment_users au WHERE au.assignment_id=a.id AND au.user_id=%[1]s::uuid
		) OR EXISTS (
			SELECT 1 FROM assessment_assignment_classes ac
			JOIN classes c ON c.id=ac.class_id AND c.school_id=a.school_id AND c.status='active'
			JOIN class_memberships cm ON cm.class_id=c.id
			WHERE ac.assignment_id=a.id AND cm.user_id=%[1]s::uuid AND cm.status='active'
		)))
	)`, studentPlaceholder)
}

// The learner's list and entry points agree on which saved attempts may resume.
const liveAssignedAttempt = `x.status='in_progress' AND (x.expires_at IS NULL OR x.expires_at>clock_timestamp())`

type learnerAssignmentQueryer interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

func listLearnerAssignmentsFrom(ctx context.Context, q learnerAssignmentQueryer, student string, page, limit int) ([]assessment.LearnerAssignment, bool, error) {
	statement := `
		WITH latest AS MATERIALIZED (
		 SELECT DISTINCT ON (x.assignment_id) x.assignment_id,x.id AS attempt_id,z.score,z.finalized_at
		 FROM assessment_results z JOIN assessment_attempts x ON x.id=z.attempt_id
		 WHERE z.student_id=$1::uuid AND x.student_id=$1::uuid AND x.assignment_id IS NOT NULL
		 ORDER BY x.assignment_id,z.finalized_at DESC,x.id DESC
		), relevant AS (
		 SELECT a.id,true AS eligible FROM assessment_assignments a
		 JOIN assessment_versions v ON v.assessment_id=a.assessment_id AND v.version=a.assessment_version
		 JOIN assessments d ON d.id=a.assessment_id
		 WHERE a.status='active' AND d.workflow_status='approved' AND d.is_published AND d.is_visible
		 AND (a.opens_at IS NULL OR a.opens_at<=now()) AND (a.closes_at IS NULL OR a.closes_at>now())
		 AND ` + learnerAssignmentAudienceSQL("$1") + `
		 AND CASE WHEN EXISTS(SELECT 1 FROM prepared_quiz_distributions qd WHERE qd.assessment_id=a.assessment_id AND (qd.enabled OR qd.was_enabled))
		 THEN prepared_quiz_is_eligible(a.assessment_id,$1::uuid,a.assessment_version) ELSE true END
		 UNION ALL SELECT assignment_id,false FROM latest
		), candidates AS (SELECT id,bool_or(eligible) AS eligible FROM relevant GROUP BY id)
		SELECT a.id::text,a.assessment_id::text,a.assessment_version,v.title,COALESCE(a.school_id::text,''),
		 a.opens_at,a.closes_at,a.supervisor_message,
		 (SELECT count(*)::int FROM assessment_attempts x WHERE x.assignment_id=a.id AND x.student_id=$1::uuid),
		 COALESCE(a.max_attempts_override,v.max_attempts),
		 c.eligible AND EXISTS(SELECT 1 FROM assessment_attempts x WHERE x.assignment_id=a.id AND x.student_id=$1::uuid AND ` + liveAssignedAttempt + `),
		 c.eligible,l.attempt_id::text,l.score::float8,l.finalized_at,v.show_results_report,
		 CASE WHEN c.eligible AND a.school_id IS NOT NULL AND d.owner_type='teacher'
		 AND d.school_draft_school_id=a.school_id AND v.access_type='private' AND v.assessment_kind='normal'
		 AND v.version_status IN ('published','superseded') AND v.published_at IS NOT NULL
		 AND v.description<>'' AND octet_length(v.description)<=8000
		 AND EXISTS (WITH RECURSIVE ` + orgpg.SchoolPathLicenseCTE("v.path_id") + `
		   SELECT 1 FROM school_contracts sc JOIN school_contract_modules scm ON scm.contract_id=sc.id
		   WHERE sc.school_id=a.school_id AND sc.status='active' AND scm.module_code='SCHOOL_ASSESSMENTS' AND scm.enabled
		     AND (sc.valid_from IS NULL OR sc.valid_from<=now()) AND (sc.valid_until IS NULL OR sc.valid_until>=now())
		     AND EXISTS(SELECT 1 FROM lineage) AND ` + orgpg.SchoolPathLicenseMetadataSQL("sc.metadata") + `)
		 THEN v.description ELSE '' END
		 FROM candidates c JOIN assessment_assignments a ON a.id=c.id
		 JOIN assessment_versions v ON v.assessment_id=a.assessment_id AND v.version=a.assessment_version
		 JOIN assessments d ON d.id=a.assessment_id
		 LEFT JOIN latest l ON l.assignment_id=a.id
		 ORDER BY c.eligible DESC,a.created_at DESC,a.id DESC LIMIT $2 OFFSET $3`
	rows, e := q.Query(ctx, statement, student, limit+1, (page-1)*limit)
	if e != nil {
		return nil, false, e
	}
	defer rows.Close()
	out := []assessment.LearnerAssignment{}
	for rows.Next() {
		var x assessment.LearnerAssignment
		var eligible, showReport bool
		var resultID *string
		var resultScore *float64
		var resultAt *time.Time
		if e = rows.Scan(&x.AssignmentID, &x.AssessmentID, &x.AssessmentVersion, &x.Title, &x.SchoolID, &x.OpensAt, &x.ClosesAt, &x.SupervisorMessage, &x.AttemptCount, &x.MaxAttempts, &x.CanResume, &eligible, &resultID, &resultScore, &resultAt, &showReport, &x.Instructions); e != nil {
			return nil, false, e
		}
		x.CanStart = eligible && x.AttemptCount < x.MaxAttempts
		if !x.CanStart || x.CanResume {
			x.Instructions = ""
		}
		if resultID != nil && resultAt != nil {
			x.LatestResult = &assessment.LearnerAssignmentResult{AttemptID: *resultID, FinalizedAt: *resultAt, ShowResultsReport: showReport}
			if showReport {
				x.LatestResult.Score = resultScore
			}
		}
		out = append(out, x)
	}
	more := len(out) > limit
	if more {
		out = out[:limit]
	}
	return out, more, rows.Err()
}

type learnerAssignmentRowQueryer interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func loadStartAssignedTarget(ctx context.Context, q learnerAssignmentRowQueryer, student, assignmentID string) (aid string, version, max int, limit *int, err error) {
	statement := `SELECT a.assessment_id::text,a.assessment_version,COALESCE(a.max_attempts_override,v.max_attempts),v.time_limit_seconds FROM assessment_assignments a JOIN assessment_versions v ON v.assessment_id=a.assessment_id AND v.version=a.assessment_version JOIN assessments d ON d.id=a.assessment_id WHERE a.id=$1::uuid AND a.status='active' AND d.workflow_status='approved' AND d.is_published AND d.is_visible AND (a.opens_at IS NULL OR a.opens_at<=now()) AND (a.closes_at IS NULL OR a.closes_at>now()) AND ` + learnerAssignmentAudienceSQL("$2") + ` FOR SHARE OF a`
	err = q.QueryRow(ctx, statement, assignmentID, student).Scan(&aid, &version, &max, &limit)
	return
}

// An existing active attempt may be returned without an INSERT, so the
// prepared-quiz INSERT trigger alone is insufficient for fresh assignment
// entry/resume. Repeat its audience and activation checks under the same
// assessment, distribution and group locks. Exact-key idempotent retries are
// handled separately before this guard and preserve their existing semantics.
func guardPreparedAssignedEntry(ctx context.Context, tx pgx.Tx, student, assessmentID string, version int) error {
	if _, err := tx.Exec(ctx, `SELECT id FROM assessments WHERE id=$1::uuid FOR SHARE`, assessmentID); err != nil {
		return mapError(err)
	}
	var enabled, wasEnabled bool
	err := tx.QueryRow(ctx, `SELECT enabled,was_enabled FROM prepared_quiz_distributions WHERE assessment_id=$1::uuid FOR SHARE`, assessmentID).Scan(&enabled, &wasEnabled)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return mapError(err)
	}
	if !enabled {
		if wasEnabled {
			return assessment.ErrPreparedQuizAccessDenied
		}
		return nil
	}
	if _, err := tx.Exec(ctx, `SELECT g.id FROM prepared_quiz_groups g JOIN prepared_quiz_target_groups tg ON tg.group_id=g.id WHERE tg.assessment_id=$1::uuid ORDER BY g.id FOR SHARE OF g`, assessmentID); err != nil {
		return mapError(err)
	}
	var eligible bool
	if err := tx.QueryRow(ctx, `SELECT prepared_quiz_is_eligible($1::uuid,$2::uuid,$3)`, assessmentID, student, version).Scan(&eligible); err != nil {
		return mapError(err)
	}
	if !eligible {
		return assessment.ErrPreparedQuizAccessDenied
	}
	return nil
}

func activeAssignedAttemptID(ctx context.Context, tx pgx.Tx, student, assignmentID string) (string, error) {
	var id string
	err := tx.QueryRow(ctx, `SELECT x.id::text FROM assessment_attempts x
  WHERE x.assignment_id=$1::uuid AND x.student_id=$2::uuid AND `+liveAssignedAttempt+`
  ORDER BY x.attempt_number DESC,x.id DESC LIMIT 1`, assignmentID, student).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", nil
	}
	return id, err
}

func (r *Repository) ResumeAssigned(ctx context.Context, student, assignmentID string) (assessment.Attempt, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Attempt{}, err
	}
	defer tx.Rollback(ctx)
	if err := lockStudentStart(ctx, tx, "assigned", assignmentID, student); err != nil {
		return assessment.Attempt{}, err
	}
	aid, version, _, _, err := loadStartAssignedTarget(ctx, tx, student, assignmentID)
	if err != nil {
		return assessment.Attempt{}, mapError(err)
	}
	if err := guardPreparedAssignedEntry(ctx, tx, student, aid, version); err != nil {
		return assessment.Attempt{}, err
	}
	id, err := activeAssignedAttemptID(ctx, tx, student, assignmentID)
	if err != nil {
		return assessment.Attempt{}, err
	}
	if id == "" {
		return assessment.Attempt{}, assessment.ErrConflict
	}
	if err := tx.Commit(ctx); err != nil {
		return assessment.Attempt{}, err
	}
	return r.GetAttempt(ctx, id)
}

func (r *Repository) StartAssigned(ctx context.Context, student, assignmentID, startKey string) (assessment.Attempt, error) {
	tx, e := r.db.Begin(ctx)
	if e != nil {
		return assessment.Attempt{}, e
	}
	defer tx.Rollback(ctx)
	if err := lockStudentStart(ctx, tx, "assigned", assignmentID, student); err != nil {
		return assessment.Attempt{}, err
	}
	var existingID, existingStudent, existingAssignment string
	e = tx.QueryRow(ctx, `SELECT id::text,student_id::text,COALESCE(assignment_id::text,'') FROM assessment_attempts WHERE start_key=$1`, startKey).Scan(&existingID, &existingStudent, &existingAssignment)
	if e == nil {
		if existingStudent != student || existingAssignment != assignmentID {
			return assessment.Attempt{}, assessment.ErrConflict
		}
		if e = tx.Commit(ctx); e != nil {
			return assessment.Attempt{}, e
		}
		return r.GetAttempt(ctx, existingID)
	}
	if !errors.Is(e, pgx.ErrNoRows) {
		return assessment.Attempt{}, e
	}
	var aid string
	var ver, max int
	var limit *int
	aid, ver, max, limit, e = loadStartAssignedTarget(ctx, tx, student, assignmentID)
	if e != nil {
		return assessment.Attempt{}, mapError(e)
	}
	if e = guardPreparedAssignedEntry(ctx, tx, student, aid, ver); e != nil {
		return assessment.Attempt{}, e
	}
	if id, err := activeAssignedAttemptID(ctx, tx, student, assignmentID); err != nil {
		return assessment.Attempt{}, err
	} else if id != "" {
		if err := tx.Commit(ctx); err != nil {
			return assessment.Attempt{}, err
		}
		return r.GetAttempt(ctx, id)
	}
	var used int
	if e = tx.QueryRow(ctx, `SELECT count(*)::int FROM assessment_attempts WHERE assignment_id=$1::uuid AND student_id=$2::uuid`, assignmentID, student).Scan(&used); e != nil {
		return assessment.Attempt{}, e
	}
	if used >= max {
		return assessment.Attempt{}, assessment.ErrConflict
	}
	var invalid bool
	if e = tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_version_questions aq JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2 AND qv.correct_option_index IS NULL) OR NOT EXISTS(SELECT 1 FROM assessment_version_questions WHERE assessment_id=$1::uuid AND assessment_version=$2)`, aid, ver).Scan(&invalid); e != nil {
		return assessment.Attempt{}, e
	}
	if invalid {
		return assessment.Attempt{}, assessment.ErrConflict
	}
	var id string
	var expires *time.Time
	e = tx.QueryRow(ctx, `INSERT INTO assessment_attempts(assessment_id,assessment_version,student_id,assignment_id,attempt_number,start_key,expires_at,source_context) VALUES($1::uuid,$2,$3::uuid,$4::uuid,$5,$6,CASE WHEN $7::int IS NULL THEN NULL ELSE now()+make_interval(secs=>$7) END,jsonb_build_object('type','assignment','assignmentId',$4::text)) RETURNING id::text,expires_at`, aid, ver, student, assignmentID, used+1, startKey, limit).Scan(&id, &expires)
	if e != nil {
		return assessment.Attempt{}, mapError(e)
	}
	if e = r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: student, Action: "assessment.assignment.attempt.start", ResourceType: "assessment_attempt", ResourceID: id, Metadata: map[string]any{"assignmentId": assignmentID, "assessmentId": aid, "version": ver}}); e != nil {
		return assessment.Attempt{}, e
	}
	if e = tx.Commit(ctx); e != nil {
		return assessment.Attempt{}, e
	}
	return r.GetAttempt(ctx, id)
}
