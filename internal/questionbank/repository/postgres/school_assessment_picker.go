package postgres

import (
	"context"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
)

// CanPickSchoolAssessmentQuestions checks the chosen school, not merely an
// actor's global teacher author scope. Both school modules fund this picker;
// old uncontracted schools retain no new staff bank-authoring authority.
func (r *Repository) CanPickSchoolAssessmentQuestions(ctx context.Context, actor, school, path, subject, role string) (bool, error) {
	var allowed bool
	err := r.db.QueryRow(ctx, `
      WITH RECURSIVE `+orgpg.SchoolPathLicenseCTE("$3::uuid")+`
      SELECT EXISTS(
        SELECT 1 FROM schools school
        JOIN school_contracts contract ON contract.school_id=school.id AND contract.status='active'
        JOIN users u ON u.id=$1::uuid AND u.status='active'
        JOIN user_roles ur ON ur.user_id=u.id AND ur.role=$5
        JOIN school_memberships sm ON sm.user_id=u.id AND sm.school_id=school.id AND sm.role=$5 AND sm.status='active'
        JOIN subjects subject ON subject.id=$4::uuid AND subject.path_id=$3::uuid
        LEFT JOIN levels level ON level.id=subject.level_id
        WHERE school.id=$2::uuid AND school.status='active'
          AND (contract.valid_from IS NULL OR contract.valid_from<=now())
          AND (contract.valid_until IS NULL OR contract.valid_until>=now())
          AND EXISTS(SELECT 1 FROM school_contract_modules module WHERE module.contract_id=contract.id AND module.module_code='QUESTION_BANK' AND module.enabled)
          AND EXISTS(SELECT 1 FROM school_contract_modules module WHERE module.contract_id=contract.id AND module.module_code='SCHOOL_ASSESSMENTS' AND module.enabled)
          AND EXISTS(SELECT 1 FROM lineage WHERE parent_path_id IS NULL)
          AND NOT EXISTS(SELECT 1 FROM lineage JOIN paths p ON p.id=lineage.id WHERE COALESCE(p.presentation->>'isVisible','true')='false')
          AND `+orgpg.SchoolPathLicenseMetadataSQL("contract.metadata")+`
          AND subject.status='active' AND COALESCE(subject.presentation->>'isVisible','true')<>'false'
          AND (subject.level_id IS NULL OR (level.status='active' AND COALESCE(level.presentation->>'isVisible','true')<>'false'))
          AND CASE $5
            WHEN 'teacher' THEN EXISTS(
              SELECT 1 FROM teaching_assignments ta JOIN classes class ON class.id=ta.class_id
                AND class.school_id=ta.school_id AND class.status='active'
              WHERE ta.school_id=school.id AND ta.teacher_id=u.id AND ta.subject_id=subject.id AND ta.status='active'
            )
            WHEN 'supervisor' THEN EXISTS(
              SELECT 1 FROM school_supervisor_scopes ss
              WHERE ss.school_id=school.id AND ss.supervisor_user_id=u.id AND ss.status='active'
                AND (ss.scope_type='school' OR (ss.scope_type='class' AND EXISTS(
                  SELECT 1 FROM classes c WHERE c.id=ss.class_id AND c.school_id=school.id AND c.status='active'
                )))
            )
            WHEN 'school_admin' THEN EXISTS(
              SELECT 1 FROM school_membership_permissions p WHERE p.membership_id=sm.id AND p.permission='SCHOOL_ASSESSMENTS_MANAGE'
            )
            ELSE false
          END
      )
    `, actor, school, path, subject, role).Scan(&allowed)
	return allowed, mapError(err)
}
