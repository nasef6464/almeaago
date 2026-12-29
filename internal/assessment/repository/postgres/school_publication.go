package postgres

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
)

// Exact current class/subject authority is independent from the entitlement
// to make a new delivery. Closing an existing test does not consume a license.
func activeTeacherSchoolSubjectScopeSQL(actorExpr, schoolExpr, subjectExpr, pathExpr string) string {
	return fmt.Sprintf(`
 FROM teaching_assignments ta
 JOIN schools s ON s.id=ta.school_id AND s.status='active'
 JOIN classes c ON c.id=ta.class_id AND c.school_id=s.id AND c.status='active'
 JOIN subjects sub ON sub.id=ta.subject_id AND sub.path_id=%[4]s AND sub.status='active'
 JOIN paths p ON p.id=sub.path_id AND p.status='active'
 JOIN school_memberships sm ON sm.school_id=s.id AND sm.user_id=ta.teacher_id AND sm.role='teacher' AND sm.status='active'
 JOIN users u ON u.id=ta.teacher_id AND u.status='active'
 JOIN user_roles ur ON ur.user_id=u.id AND ur.role='teacher'
 WHERE ta.teacher_id=%[1]s AND ta.school_id=%[2]s AND ta.subject_id=%[3]s AND ta.status='active'
 `, actorExpr, schoolExpr, subjectExpr, pathExpr)
}

var activeTeacherSchoolSubject = activeTeacherSchoolSubjectScopeSQL("$1::uuid", "$2::uuid", "$3::uuid", "$4::uuid") +
	" AND " + schoolAssessmentContractActiveSQL("ta.school_id")

func teacherHasSchoolSubject(ctx context.Context, tx pgx.Tx, actor, school, subject, path string) (bool, error) {
	var allowed bool
	err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1`+activeTeacherSchoolSubject+`)`, actor, school, subject, path).Scan(&allowed)
	if err != nil || !allowed {
		return allowed, mapError(err)
	}
	if err := schoolAssessmentPathLicensed(ctx, tx, school, path); err != nil {
		if err == assessment.ErrConflict {
			return false, nil
		}
		return false, err
	}
	return true, nil
}

func schoolDraftQuestionsInScope(ctx context.Context, tx pgx.Tx, id string, version int, school string) (bool, error) {
	var allowed bool
	err := tx.QueryRow(ctx, `SELECT NOT EXISTS (
  SELECT 1 FROM assessment_version_questions avq JOIN questions q ON q.id=avq.question_id
  WHERE avq.assessment_id=$1::uuid AND avq.assessment_version=$2 AND q.owner_type='school'
   AND (q.owner_id IS DISTINCT FROM $3::uuid OR q.workflow_status <> 'approved')
)`, id, version, school).Scan(&allowed)
	return allowed, mapError(err)
}

// schoolDraftQuestionsPublishable is the publish-time content gate. Unlike
// draft saving, every learner-facing question must already be approved and
// any school-owned question must belong to the draft's school. It runs for both
// teacher and supervisor publication paths.
func schoolDraftQuestionsPublishable(ctx context.Context, tx pgx.Tx, id string, version int, school string) (bool, error) {
	var allowed bool
	err := tx.QueryRow(ctx, `SELECT NOT EXISTS (
  SELECT 1 FROM assessment_version_questions avq JOIN questions q ON q.id=avq.question_id
  WHERE avq.assessment_id=$1::uuid AND avq.assessment_version=$2
   AND (q.workflow_status <> 'approved'
    OR (q.owner_type='school' AND q.owner_id IS DISTINCT FROM $3::uuid))
 )`, id, version, school).Scan(&allowed)
	return allowed, mapError(err)
}

func (r *Repository) SupervisorPublicationClasses(ctx context.Context, actor, school string) ([]assessment.PublicationClass, error) {
	rows, err := r.db.Query(ctx, `SELECT c.id::text,c.name FROM classes c JOIN schools s ON s.id=c.school_id AND s.status='active'
  WHERE c.school_id=$1::uuid AND c.status='active' AND `+orgpg.SupervisorClassScopeSQL("$2")+` AND `+schoolAssessmentContractActiveSQL("s.id")+` ORDER BY c.name,c.id`, school, actor)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := make([]assessment.PublicationClass, 0)
	for rows.Next() {
		var x assessment.PublicationClass
		if err := rows.Scan(&x.ID, &x.Name); err != nil {
			return nil, err
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

// PublishSchoolDraft pins one version and assigns it to exactly the selected
// classes in the same transaction. A failed validation leaves the draft intact.
func (r *Repository) PublishSchoolDraft(ctx context.Context, actor, id string, revision int, ownerType assessment.OwnerType, classes []string) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var school, subject, path string
	var version int
	err = tx.QueryRow(ctx, `SELECT COALESCE(a.owner_school_id,a.school_draft_school_id)::text,
  COALESCE(v.subject_id::text,''),v.path_id::text,a.current_version
  FROM assessments a JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=a.current_version
  WHERE a.id=$1::uuid AND a.revision=$2 AND a.owner_type=$3 AND a.workflow_status='draft'
   AND NOT a.is_published AND v.access_type='private'
   AND ((a.owner_type='teacher' AND a.owner_user_id=$4::uuid AND a.school_draft_school_id IS NOT NULL)
     OR (a.owner_type='school' AND a.owner_school_id IS NOT NULL))
   AND EXISTS (SELECT 1 FROM assessment_version_questions q WHERE q.assessment_id=a.id AND q.assessment_version=a.current_version)
   AND NOT EXISTS (SELECT 1 FROM assessment_assignments aa WHERE aa.assessment_id=a.id AND aa.status='active')
  FOR UPDATE OF a`, id, revision, string(ownerType), actor).Scan(&school, &subject, &path, &version)
	if err != nil {
		return r.mapUpdate(ctx, tx, id, revision, err)
	}
	if ownerType == assessment.OwnerSchool {
		if err := authorizeSchoolDeliveryMutationTx(ctx, tx, actor, id); err != nil {
			return err
		}
	}
	if err := schoolAssessmentPathLicensed(ctx, tx, school, path); err != nil {
		return err
	}
	var allowedCount int
	if ownerType == assessment.OwnerTeacher {
		if subject == "" {
			return assessment.ErrConflict
		}
		err = tx.QueryRow(ctx, `SELECT count(DISTINCT ta.class_id)`+activeTeacherSchoolSubject+`
   AND ta.class_id=ANY($5::uuid[])`, actor, school, subject, path, classes).Scan(&allowedCount)
		if err != nil {
			return mapError(err)
		}
	} else {
		allowed, err := canManageSchoolScope(ctx, tx, actor, school)
		if err != nil {
			return err
		}
		if !allowed {
			return assessment.ErrConflict
		}
		err = tx.QueryRow(ctx, `SELECT count(*) FROM classes c WHERE c.school_id=$1::uuid AND c.status='active' AND c.id=ANY($2::uuid[]) AND `+orgpg.SupervisorClassScopeSQL("$3"), school, classes, actor).Scan(&allowedCount)
		if err != nil {
			return mapError(err)
		}
	}
	if allowedCount != len(classes) || allowedCount == 0 {
		return assessment.ErrConflict
	}
	publishable, err := schoolDraftQuestionsPublishable(ctx, tx, id, version, school)
	if err != nil {
		return err
	}
	if !publishable {
		return assessment.ErrConflict
	}
	if err = publishAssessmentVersion(ctx, tx, id, actor); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `UPDATE assessments SET workflow_status='approved',approved_by=$2::uuid,approved_at=now(),is_published=true,is_visible=true,published_version=current_version,revision=revision+1,updated_at=now() WHERE id=$1::uuid`, id, actor); err != nil {
		return mapError(err)
	}
	var assignment string
	err = tx.QueryRow(ctx, `INSERT INTO assessment_assignments(assessment_id,assessment_version,school_id,created_by)
  VALUES($1::uuid,$2,$3::uuid,$4::uuid) RETURNING id::text`, id, version, school, actor).Scan(&assignment)
	if err != nil {
		return mapError(err)
	}
	if _, err = tx.Exec(ctx, `INSERT INTO assessment_assignment_classes(assignment_id,class_id) SELECT $1::uuid,unnest($2::uuid[])`, assignment, classes); err != nil {
		return mapError(err)
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "assessment.publication", ResourceType: "assessment", ResourceID: id, Metadata: map[string]any{"isPublished": true, "schoolId": school, "version": version, "assignmentId": assignment}}); err != nil {
		return err
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "assessment.assignment.create", ResourceType: "assessment_assignment", ResourceID: assignment, Metadata: map[string]any{"assessmentId": id, "schoolId": school, "version": version}}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
