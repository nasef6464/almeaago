package postgres

// Report reads may include an explicitly school-assigned teacher/platform
// assessment. This is not ownership and gives no authority to edit its
// definition or see any personal/foreign-school submissions.
const directorAssessmentReportAudience = `(
 (a.owner_type='school' AND a.owner_school_id=$1::uuid)
 OR ((a.owner_type='platform' OR (a.owner_type='teacher' AND
      (a.school_draft_school_id IS NULL OR a.school_draft_school_id=$1::uuid)))
 AND EXISTS (
   SELECT 1 FROM assessment_assignments assigned
   WHERE assigned.assessment_id=a.id AND assigned.school_id=$1::uuid
     AND assigned.status IN ('active','closed')
     AND (assigned.targets_entire_school
       OR EXISTS(SELECT 1 FROM assessment_assignment_classes ac WHERE ac.assignment_id=assigned.id)
       OR EXISTS(SELECT 1 FROM assessment_assignment_users au WHERE au.assignment_id=assigned.id))
 ))
)`
