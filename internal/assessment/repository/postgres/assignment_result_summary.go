package postgres

import (
	"context"
	"database/sql"
	"math"
	"strings"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// AssignmentResultSummary returns one bounded aggregate row for a directed
// assignment. Visibility is decided in the same query as the numbers:
// platform admin, the assignment creator, an authorized school director, a
// whole-school supervisor (or legacy supervisor membership with no scope
// rows) see the full audience; a class-scoped supervisor sees only targeted
// students in their scoped classes; a teacher sees only targeted students in
// classes they teach for the assessment's subject. Anyone else gets
// ErrNotFound so another school's assignment is indistinguishable from a
// missing one. No per-student rows leave the database.
func (r *Repository) AssignmentResultSummary(ctx context.Context, actor string, roles []identity.Role, assignmentID string) (assessment.AssignmentResultSummary, error) {
	return r.oneResultSummary(ctx, actor, roles, "a.id = $1::uuid", assignmentID)
}

// AssessmentResultSummary aggregates every directed assignment of one
// assessment that is visible to the actor, with the same scoping rules. It
// exists so staff cards need one bounded request instead of one per
// assignment. AssignmentID is empty and SchoolID is set only when the
// visible assignments belong to a single school.
func (r *Repository) AssessmentResultSummary(ctx context.Context, actor string, roles []identity.Role, assessmentID string) (assessment.AssignmentResultSummary, error) {
	return r.oneResultSummary(ctx, actor, roles, "a.assessment_id = $1::uuid", assessmentID)
}

// AssessmentResultSummaries is the bounded batch form for staff cards: one
// query for up to a page of assessments, silently omitting any assessment
// with no assignment visible to the actor.
func (r *Repository) AssessmentResultSummaries(ctx context.Context, actor string, roles []identity.Role, assessmentIDs []string) ([]assessment.AssignmentResultSummary, error) {
	return r.resultSummaries(ctx, actor, roles, "a.assessment_id = ANY($1::uuid[])", assessmentIDs)
}

func (r *Repository) oneResultSummary(ctx context.Context, actor string, roles []identity.Role, filter, id string) (assessment.AssignmentResultSummary, error) {
	summaries, err := r.resultSummaries(ctx, actor, roles, filter, id)
	if err != nil {
		return assessment.AssignmentResultSummary{}, err
	}
	if len(summaries) == 0 {
		return assessment.AssignmentResultSummary{}, assessment.ErrNotFound
	}
	return summaries[0], nil
}

func (r *Repository) resultSummaries(ctx context.Context, actor string, roles []identity.Role, filter string, id any) ([]assessment.AssignmentResultSummary, error) {
	// filter is one of two fixed clauses chosen above, never user input.
	query := `
WITH assignment AS (
  SELECT a.id, a.assessment_id, a.assessment_version, a.school_id,
         a.created_by, a.targets_entire_school, v.subject_id
  FROM assessment_assignments a
  JOIN assessment_versions v
    ON v.assessment_id = a.assessment_id AND v.version = a.assessment_version
  WHERE FILTER AND a.school_id IS NOT NULL
), access AS (
  SELECT a.id AS assignment_id,
    ($3::boolean
     OR a.created_by = $2::uuid
     OR EXISTS (
       SELECT 1 FROM school_memberships sm
       JOIN school_membership_permissions smp ON smp.membership_id = sm.id
       JOIN school_contracts sc ON sc.school_id = a.school_id
       JOIN school_contract_modules scm ON scm.contract_id = sc.id
       WHERE sm.school_id = a.school_id AND sm.user_id = $2::uuid
         AND sm.role = 'school_admin' AND sm.status = 'active'
         AND smp.permission = 'SCHOOL_ASSESSMENTS_MANAGE'
         AND sc.status = 'active'
         AND (sc.valid_from IS NULL OR sc.valid_from <= now())
         AND (sc.valid_until IS NULL OR sc.valid_until >= now())
         AND scm.module_code = 'SCHOOL_ASSESSMENTS' AND scm.enabled = true)
     OR EXISTS (
       SELECT 1 FROM school_supervisor_scopes ss
       WHERE ss.school_id = a.school_id AND ss.supervisor_user_id = $2::uuid
         AND ss.status = 'active' AND ss.scope_type = 'school')
     OR (EXISTS (
       SELECT 1 FROM school_memberships sm
       WHERE sm.school_id = a.school_id AND sm.user_id = $2::uuid
         AND sm.role = 'supervisor' AND sm.status = 'active')
       AND NOT EXISTS (
       SELECT 1 FROM school_supervisor_scopes ss
       WHERE ss.school_id = a.school_id AND ss.supervisor_user_id = $2::uuid
         AND ss.status = 'active'))
    ) AS full_audience
  FROM assignment a
), targeted AS (
  SELECT DISTINCT a.id AS assignment_id, a.assessment_id, students.user_id
  FROM assignment a
  JOIN school_memberships students
    ON students.school_id = a.school_id
   AND students.role = 'student' AND students.status = 'active'
  WHERE a.targets_entire_school
     OR EXISTS (
       SELECT 1 FROM assessment_assignment_users au
       WHERE au.assignment_id = a.id AND au.user_id = students.user_id)
     OR EXISTS (
       SELECT 1 FROM assessment_assignment_classes ac
       JOIN classes c ON c.id = ac.class_id
         AND c.school_id = a.school_id AND c.status = 'active'
       JOIN class_memberships cm ON cm.class_id = c.id
         AND cm.user_id = students.user_id AND cm.status = 'active'
       WHERE ac.assignment_id = a.id)
), visible AS (
  SELECT DISTINCT t.assignment_id, t.assessment_id, t.user_id
  FROM targeted t
  JOIN assignment a ON a.id = t.assignment_id
  JOIN access ON access.assignment_id = a.id
  WHERE access.full_audience
     OR EXISTS (
       SELECT 1 FROM class_memberships cm
       JOIN classes c ON c.id = cm.class_id
         AND c.school_id = a.school_id AND c.status = 'active'
       JOIN school_supervisor_scopes ss ON ss.class_id = c.id
       WHERE cm.user_id = t.user_id AND cm.status = 'active'
         AND ss.school_id = a.school_id AND ss.supervisor_user_id = $2::uuid
         AND ss.status = 'active' AND ss.scope_type = 'class')
     OR EXISTS (
       SELECT 1 FROM class_memberships cm
       JOIN classes c ON c.id = cm.class_id
         AND c.school_id = a.school_id AND c.status = 'active'
       JOIN teaching_assignments ta ON ta.class_id = c.id
       WHERE cm.user_id = t.user_id AND cm.status = 'active'
         AND ta.school_id = a.school_id AND ta.teacher_id = $2::uuid
         AND ta.status = 'active'
         AND (a.subject_id IS NULL OR ta.subject_id IS NULL
              OR ta.subject_id = a.subject_id))
), latest AS (
  SELECT DISTINCT ON (a.assessment_id, attempt.student_id)
         a.assessment_id, attempt.student_id, result.score, result.passed
  FROM assignment a
  JOIN assessment_attempts attempt
    ON attempt.assignment_id = a.id AND attempt.status = 'submitted'
  JOIN assessment_results result
    ON result.attempt_id = attempt.id
   AND result.assessment_id = attempt.assessment_id
   AND result.assessment_version = attempt.assessment_version
   AND result.student_id = attempt.student_id
  JOIN visible learner ON learner.assignment_id = a.id AND learner.user_id = attempt.student_id
  ORDER BY a.assessment_id, attempt.student_id, result.finalized_at DESC,
           attempt.started_at DESC, attempt.id DESC
), visible_totals AS (
  SELECT assessment_id, count(DISTINCT user_id)::int AS target_count
  FROM visible GROUP BY assessment_id
), latest_totals AS (
  SELECT assessment_id, count(*)::int AS submitted_count,
         count(*) FILTER (WHERE passed)::int AS passed_count,
         ROUND(AVG(score), 2)::float8 AS average_score,
         MAX(score)::float8 AS highest_score,
         MIN(score)::float8 AS lowest_score
  FROM latest GROUP BY assessment_id
)
SELECT CASE WHEN count(*) = 1 THEN (array_agg(a.id::text))[1] ELSE '' END,
       a.assessment_id::text,
       CASE WHEN count(DISTINCT a.school_id) = 1
            THEN (array_agg(a.school_id::text))[1] ELSE '' END,
       bool_or(access.full_audience),
       COALESCE(vt.target_count, 0),
       COALESCE(lt.submitted_count, 0),
       COALESCE(lt.passed_count, 0),
       lt.average_score, lt.highest_score, lt.lowest_score
FROM assignment a
JOIN access ON access.assignment_id = a.id
LEFT JOIN visible_totals vt ON vt.assessment_id = a.assessment_id
LEFT JOIN latest_totals lt ON lt.assessment_id = a.assessment_id
GROUP BY a.assessment_id, vt.target_count, lt.submitted_count,
         lt.passed_count, lt.average_score, lt.highest_score, lt.lowest_score`
	query = strings.Replace(query, "FILTER", filter, 1)
	rows, err := r.db.Query(ctx, query, id, actor, has(roles, identity.RoleAdmin))
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := []assessment.AssignmentResultSummary{}
	for rows.Next() {
		var summary assessment.AssignmentResultSummary
		var fullAudience bool
		var average, highest, lowest sql.NullFloat64
		if err := rows.Scan(&summary.AssignmentID, &summary.AssessmentID, &summary.SchoolID,
			&fullAudience, &summary.TargetCount, &summary.SubmittedCount,
			&summary.PassedCount, &average, &highest, &lowest); err != nil {
			return nil, err
		}
		// A class-scoped actor with no visible targeted student has no
		// business knowing this assignment exists.
		if !fullAudience && summary.TargetCount == 0 {
			continue
		}
		if average.Valid {
			summary.AverageScore = &average.Float64
		}
		if highest.Valid {
			summary.HighestScore = &highest.Float64
		}
		if lowest.Valid {
			summary.LowestScore = &lowest.Float64
		}
		if summary.TargetCount > 0 {
			summary.ParticipationRate = math.Round(float64(summary.SubmittedCount)*10000/float64(summary.TargetCount)) / 100
		}
		out = append(out, summary)
	}
	return out, rows.Err()
}

// AssessmentResultStudents returns one bounded, deduplicated row per visible
// targeted student across the assessment's directed assignments, with the
// same actor scoping as AssessmentResultSummary: full-audience actors see
// every targeted student, class-scoped supervisors and subject teachers see
// only students in their classes. Score is the latest submitted attempt's;
// status distinguishes submitted, in-progress and not-started. No answers or
// keys are selected. ErrNotFound when nothing is visible to the actor.
func (r *Repository) AssessmentResultStudents(ctx context.Context, actor string, roles []identity.Role, assessmentID string, page, limit int) (assessment.AssignmentResultStudentPage, error) {
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 50
	}
	if limit > 100 {
		limit = 100
	}
	const query = `
WITH assignment AS (
  SELECT a.id, a.assessment_id, a.school_id, a.created_by,
         a.targets_entire_school, v.subject_id
  FROM assessment_assignments a
  JOIN assessment_versions v
    ON v.assessment_id = a.assessment_id AND v.version = a.assessment_version
  WHERE a.assessment_id = $1::uuid AND a.school_id IS NOT NULL
), access AS (
  SELECT a.id AS assignment_id,
    ($3::boolean
     OR a.created_by = $2::uuid
     OR EXISTS (
       SELECT 1 FROM school_memberships sm
       JOIN school_membership_permissions smp ON smp.membership_id = sm.id
       JOIN school_contracts sc ON sc.school_id = a.school_id
       JOIN school_contract_modules scm ON scm.contract_id = sc.id
       WHERE sm.school_id = a.school_id AND sm.user_id = $2::uuid
         AND sm.role = 'school_admin' AND sm.status = 'active'
         AND smp.permission = 'SCHOOL_ASSESSMENTS_MANAGE'
         AND sc.status = 'active'
         AND (sc.valid_from IS NULL OR sc.valid_from <= now())
         AND (sc.valid_until IS NULL OR sc.valid_until >= now())
         AND scm.module_code = 'SCHOOL_ASSESSMENTS' AND scm.enabled = true)
     OR EXISTS (
       SELECT 1 FROM school_supervisor_scopes ss
       WHERE ss.school_id = a.school_id AND ss.supervisor_user_id = $2::uuid
         AND ss.status = 'active' AND ss.scope_type = 'school')
     OR (EXISTS (
       SELECT 1 FROM school_memberships sm
       WHERE sm.school_id = a.school_id AND sm.user_id = $2::uuid
         AND sm.role = 'supervisor' AND sm.status = 'active')
       AND NOT EXISTS (
       SELECT 1 FROM school_supervisor_scopes ss
       WHERE ss.school_id = a.school_id AND ss.supervisor_user_id = $2::uuid
         AND ss.status = 'active'))
    ) AS full_audience
  FROM assignment a
), targeted AS (
  SELECT DISTINCT a.id AS assignment_id, students.user_id
  FROM assignment a
  JOIN school_memberships students
    ON students.school_id = a.school_id
   AND students.role = 'student' AND students.status = 'active'
  WHERE a.targets_entire_school
     OR EXISTS (
       SELECT 1 FROM assessment_assignment_users au
       WHERE au.assignment_id = a.id AND au.user_id = students.user_id)
     OR EXISTS (
       SELECT 1 FROM assessment_assignment_classes ac
       JOIN classes c ON c.id = ac.class_id
         AND c.school_id = a.school_id AND c.status = 'active'
       JOIN class_memberships cm ON cm.class_id = c.id
         AND cm.user_id = students.user_id AND cm.status = 'active'
       WHERE ac.assignment_id = a.id)
), visible AS (
  SELECT DISTINCT t.assignment_id, t.user_id
  FROM targeted t
  JOIN assignment a ON a.id = t.assignment_id
  JOIN access ON access.assignment_id = a.id
  WHERE access.full_audience
     OR EXISTS (
       SELECT 1 FROM class_memberships cm
       JOIN classes c ON c.id = cm.class_id
         AND c.school_id = a.school_id AND c.status = 'active'
       JOIN school_supervisor_scopes ss ON ss.class_id = c.id
       WHERE cm.user_id = t.user_id AND cm.status = 'active'
         AND ss.school_id = a.school_id AND ss.supervisor_user_id = $2::uuid
         AND ss.status = 'active' AND ss.scope_type = 'class')
     OR EXISTS (
       SELECT 1 FROM class_memberships cm
       JOIN classes c ON c.id = cm.class_id
         AND c.school_id = a.school_id AND c.status = 'active'
       JOIN teaching_assignments ta ON ta.class_id = c.id
       WHERE cm.user_id = t.user_id AND cm.status = 'active'
         AND ta.school_id = a.school_id AND ta.teacher_id = $2::uuid
         AND ta.status = 'active'
         AND (a.subject_id IS NULL OR ta.subject_id IS NULL
              OR ta.subject_id = a.subject_id))
), learners AS (
  SELECT DISTINCT user_id FROM visible
), attempts AS (
  SELECT attempt.student_id, count(*)::int AS attempt_count,
         bool_or(attempt.status = 'submitted') AS has_submitted
  FROM assignment a
  JOIN assessment_attempts attempt ON attempt.assignment_id = a.id
  JOIN visible learner ON learner.assignment_id = a.id
       AND learner.user_id = attempt.student_id
  GROUP BY attempt.student_id
), latest AS (
  SELECT DISTINCT ON (attempt.student_id)
         attempt.student_id, result.score, result.passed, attempt.submitted_at
  FROM assignment a
  JOIN assessment_attempts attempt
    ON attempt.assignment_id = a.id AND attempt.status = 'submitted'
  JOIN assessment_results result
    ON result.attempt_id = attempt.id
   AND result.assessment_id = attempt.assessment_id
   AND result.assessment_version = attempt.assessment_version
   AND result.student_id = attempt.student_id
  JOIN visible learner ON learner.assignment_id = a.id
       AND learner.user_id = attempt.student_id
  ORDER BY attempt.student_id, result.finalized_at DESC,
           attempt.started_at DESC, attempt.id DESC
)
SELECT learner.user_id::text, u.name,
       COALESCE((SELECT c.name FROM class_memberships cm
                 JOIN classes c ON c.id = cm.class_id AND c.status = 'active'
                 JOIN assignment a ON a.school_id = c.school_id
                 WHERE cm.user_id = learner.user_id AND cm.status = 'active'
                 ORDER BY c.name LIMIT 1), ''),
       CASE WHEN latest.student_id IS NOT NULL THEN 'submitted'
            WHEN attempts.student_id IS NOT NULL THEN 'in_progress'
            ELSE 'not_started' END,
       latest.score, latest.passed,
       COALESCE(attempts.attempt_count, 0), latest.submitted_at,
       count(*) OVER ()::int
FROM learners learner
JOIN users u ON u.id = learner.user_id
LEFT JOIN attempts ON attempts.student_id = learner.user_id
LEFT JOIN latest ON latest.student_id = learner.user_id
ORDER BY u.name, learner.user_id
LIMIT $4 OFFSET $5`
	rows, err := r.db.Query(ctx, query, assessmentID, actor,
		has(roles, identity.RoleAdmin), limit, (page-1)*limit)
	if err != nil {
		return assessment.AssignmentResultStudentPage{}, mapError(err)
	}
	defer rows.Close()
	out := assessment.AssignmentResultStudentPage{
		Items: []assessment.AssignmentResultStudent{}, Page: page, Limit: limit,
	}
	for rows.Next() {
		var row assessment.AssignmentResultStudent
		var score sql.NullFloat64
		var passed sql.NullBool
		var submittedAt sql.NullTime
		if err := rows.Scan(&row.StudentID, &row.StudentName, &row.ClassName,
			&row.Status, &score, &passed, &row.AttemptCount, &submittedAt,
			&out.Total); err != nil {
			return assessment.AssignmentResultStudentPage{}, err
		}
		if score.Valid {
			row.Score = &score.Float64
		}
		if passed.Valid {
			row.Passed = &passed.Bool
		}
		if submittedAt.Valid {
			row.SubmittedAt = &submittedAt.Time
		}
		out.Items = append(out.Items, row)
	}
	if err := rows.Err(); err != nil {
		return assessment.AssignmentResultStudentPage{}, err
	}
	if out.Total == 0 {
		return assessment.AssignmentResultStudentPage{}, assessment.ErrNotFound
	}
	out.HasMore = page*limit < out.Total
	return out, nil
}
