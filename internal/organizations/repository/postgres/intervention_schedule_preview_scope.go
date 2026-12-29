package postgres

import (
	"context"
	"time"

	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// windowEndExpression is a trusted internal SQL expression; request values
// are always parameters. The GET options and POST preview use this exact scope.
func schedulePreviewScopeSQL(windowEndExpression string) string {
	return `WITH RECURSIVE ` + SchoolPathLicenseCTE("$4::uuid") + `, eligible AS (
 SELECT 1 FROM schools s
 JOIN classes c ON c.school_id=s.id AND c.id=$3::uuid AND c.status='active'
 JOIN subjects sub ON sub.id=$5::uuid AND sub.path_id=$4::uuid AND sub.status='active'
 JOIN skills k ON k.id=$6::uuid AND k.subject_id=sub.id AND k.status='active'
 LEFT JOIN skills parent ON parent.id=k.parent_skill_id AND parent.subject_id=k.subject_id AND parent.status='active'
 JOIN school_contracts sc ON sc.school_id=s.id AND sc.status='active'
 JOIN school_contract_modules m ON m.contract_id=sc.id AND m.module_code='INTERVENTION_CENTER' AND m.enabled
 JOIN users actor ON actor.id=$1::uuid AND actor.status='active'
 WHERE s.id=$2::uuid AND s.status='active' AND (k.parent_skill_id IS NULL OR parent.id IS NOT NULL)
 AND (sc.valid_from IS NULL OR sc.valid_from<=now()) AND (sc.valid_until IS NULL OR sc.valid_until>=` + windowEndExpression + `)
 AND EXISTS(SELECT 1 FROM lineage) AND ` + SchoolPathLicenseMetadataSQL("sc.metadata") + `
 AND (
  (EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=actor.id AND ur.role='school_admin')
   AND EXISTS(SELECT 1 FROM school_memberships sm JOIN school_membership_permissions p ON p.membership_id=sm.id
     WHERE sm.school_id=s.id AND sm.user_id=actor.id AND sm.role='school_admin' AND sm.status='active' AND p.permission='SCHOOL_INTERVENTIONS_MANAGE'))
  OR (EXISTS(SELECT 1 FROM user_roles ur WHERE ur.user_id=actor.id AND ur.role='supervisor') AND ` + activeSupervisorInterventionScope + `)
 )
)`
}

const schedulePreviewAssignmentFrom = ` FROM teaching_assignments ta JOIN users t ON t.id=ta.teacher_id AND t.status='active'
 JOIN user_roles ur ON ur.user_id=t.id AND ur.role='teacher'
 JOIN school_memberships sm ON sm.school_id=ta.school_id AND sm.user_id=t.id AND sm.role='teacher' AND sm.status='active'
 WHERE EXISTS(SELECT 1 FROM eligible) AND ta.school_id=$2::uuid AND ta.class_id=$3::uuid AND ta.subject_id=$5::uuid AND ta.status='active'`

// ResolveSchedulePreviewScope verifies the current manager role, school,
// exact active class/path/subject/skill, contract and assignments/roster in one
// bounded read. Scope is narrower than historical intervention visibility.
func (r *Repository) ResolveSchedulePreviewScope(ctx context.Context, actorID, schoolID, classID, pathID, subjectID, skillID string, assignmentIDs, studentIDs []string, windowEnd time.Time) (map[string]string, bool, error) {
	if len(assignmentIDs) > 50 || len(studentIDs) > 50 {
		return nil, false, nil
	}
	var allowed bool
	var assignments, teachers []string
	var students int
	err := r.db.QueryRow(ctx, schedulePreviewScopeSQL("$9::timestamptz")+`, matched_assignments AS (
 SELECT ta.id::text AS id,ta.teacher_id::text AS teacher
`+schedulePreviewAssignmentFrom+` AND ta.id=ANY($7::uuid[])
), matched_students AS (
 SELECT DISTINCT u.id FROM users u
 JOIN user_roles ur ON ur.user_id=u.id AND ur.role='student'
 JOIN school_memberships sm ON sm.user_id=u.id AND sm.school_id=$2::uuid AND sm.role='student' AND sm.status='active'
 JOIN class_memberships cm ON cm.user_id=u.id AND cm.class_id=$3::uuid AND cm.status='active'
 WHERE EXISTS(SELECT 1 FROM eligible) AND u.id=ANY($8::uuid[]) AND u.status='active'
)
 SELECT EXISTS(SELECT 1 FROM eligible),
 COALESCE((SELECT array_agg(id ORDER BY id) FROM matched_assignments),ARRAY[]::text[]),
 COALESCE((SELECT array_agg(teacher ORDER BY id) FROM matched_assignments),ARRAY[]::text[]),
 (SELECT count(*)::int FROM matched_students)
 `, actorID, schoolID, classID, pathID, subjectID, skillID, assignmentIDs, studentIDs, windowEnd).Scan(&allowed, &assignments, &teachers, &students)
	if err != nil {
		return nil, false, err
	}
	if !allowed || len(assignments) != len(assignmentIDs) || len(teachers) != len(assignments) || students != len(studentIDs) {
		return nil, false, nil
	}
	out := make(map[string]string, len(assignments))
	for i, id := range assignments {
		out[id] = teachers[i]
	}
	return out, true, nil
}

// ListSchedulePreviewAssignments returns only teacher identity/name and exact
// active assignment IDs, under the same current authority as the preview.
func (r *Repository) ListSchedulePreviewAssignments(ctx context.Context, actorID, schoolID, classID, pathID, subjectID, skillID string, limit int) ([]org.ScheduleAssignmentOption, bool, error) {
	if limit < 1 || limit > 51 {
		return nil, false, nil
	}
	var allowed bool
	var assignments, teachers, names []string
	err := r.db.QueryRow(ctx, schedulePreviewScopeSQL("now()")+`, matched_assignments AS (
 SELECT ta.id::text AS id,ta.teacher_id::text AS teacher,t.name AS name
 `+schedulePreviewAssignmentFrom+`
 ORDER BY t.name,ta.id LIMIT $7
 )
 SELECT EXISTS(SELECT 1 FROM eligible),
 COALESCE((SELECT array_agg(id ORDER BY name,id) FROM matched_assignments),ARRAY[]::text[]),
 COALESCE((SELECT array_agg(teacher ORDER BY name,id) FROM matched_assignments),ARRAY[]::text[]),
 COALESCE((SELECT array_agg(name ORDER BY name,id) FROM matched_assignments),ARRAY[]::text[])
 `, actorID, schoolID, classID, pathID, subjectID, skillID, limit).Scan(&allowed, &assignments, &teachers, &names)
	if err != nil {
		return nil, false, err
	}
	if !allowed {
		return nil, false, nil
	}
	out := make([]org.ScheduleAssignmentOption, 0, len(assignments))
	for i, id := range assignments {
		out = append(out, org.ScheduleAssignmentOption{AssignmentID: id, TeacherID: teachers[i], TeacherName: names[i]})
	}
	return out, true, nil
}
