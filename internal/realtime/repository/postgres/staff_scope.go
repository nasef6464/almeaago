package postgres

import "fmt"

// Session lists and remedial lists expose the same school/class metadata. Keep
// their current-contract and current-actor scope predicates identical. Resource
// expressions are fixed internal table names, not request data.
func activeRealtimeSchoolClassSQL(resource string) string {
	return fmt.Sprintf(`EXISTS(
 SELECT 1 FROM schools s
 JOIN classes c ON c.school_id=s.id AND c.id=%[1]s.class_id AND c.status='active'
 JOIN school_contracts contract ON contract.school_id=s.id AND contract.status='active'
 JOIN school_contract_modules module ON module.contract_id=contract.id AND module.enabled AND module.module_code='SMART_CLASSROOM'
 WHERE s.id=%[1]s.school_id AND s.status='active'
 AND (contract.valid_from IS NULL OR contract.valid_from<=now())
 AND (contract.valid_until IS NULL OR contract.valid_until>=now())
 )`, resource)
}
func teacherRealtimeScopeSQL(resource string) string {
	return fmt.Sprintf(`%[1]s.teacher_id=$1::uuid AND EXISTS(
 SELECT 1 FROM school_memberships sm
 JOIN teaching_assignments ta ON ta.school_id=sm.school_id AND ta.teacher_id=sm.user_id
 WHERE sm.user_id=$1::uuid AND sm.school_id=%[1]s.school_id AND sm.role='teacher' AND sm.status='active'
 AND ta.class_id=%[1]s.class_id AND ta.subject_id=%[1]s.subject_id AND ta.status='active'
 ) AND %[2]s`, resource, activeRealtimeSchoolClassSQL(resource))
}
func supervisorRealtimeScopeSQL(resource string) string {
	return fmt.Sprintf(`EXISTS(
 SELECT 1 FROM school_supervisor_scopes ss
 JOIN school_memberships sm ON sm.school_id=ss.school_id AND sm.user_id=ss.supervisor_user_id AND sm.role='supervisor' AND sm.status='active'
 WHERE ss.supervisor_user_id=$1::uuid AND ss.school_id=%[1]s.school_id AND ss.status='active'
 AND (ss.scope_type='school' OR (ss.scope_type='class' AND ss.class_id=%[1]s.class_id))
 ) AND %[2]s`, resource, activeRealtimeSchoolClassSQL(resource))
}
func directorRealtimeScopeSQL(resource string) string {
	return fmt.Sprintf(`EXISTS(
 SELECT 1 FROM school_memberships sm
 JOIN school_membership_permissions p ON p.membership_id=sm.id AND p.permission='SCHOOL_SMART_CLASSROOM_VIEW'
 WHERE sm.user_id=$1::uuid AND sm.school_id=%[1]s.school_id AND sm.role='school_admin' AND sm.status='active'
 ) AND %[2]s`, resource, activeRealtimeSchoolClassSQL(resource))
}
