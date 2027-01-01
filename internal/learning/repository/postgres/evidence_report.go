package postgres

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

func (r *Repository) ReadLearningEvidence(
	ctx context.Context,
	actor identity.User,
	query learning.LearningEvidenceQuery,
) (learning.LearningEvidenceReport, error) {
	isAdmin := actor.HasRole(identity.RoleAdmin)
	var scope evidenceScope
	if !isAdmin {
		var err error
		scope, err = r.resolveEvidenceScope(ctx, actor, query)
		if err != nil {
			return learning.LearningEvidenceReport{}, err
		}
		if len(scope.schools) == 0 {
			return emptyEvidenceReport(query), nil
		}
	}

	students, err := r.loadEvidenceStudents(ctx, query, scope, isAdmin)
	if err != nil {
		return learning.LearningEvidenceReport{}, err
	}
	if len(students) == 0 {
		return emptyEvidenceReport(query), nil
	}

	studentIDs := make([]string, len(students))
	for i, s := range students {
		studentIDs[i] = s.id
	}

	// Memory bound: classification needs every student, but only one
	// aggregated status row per student — not every student×skill row.
	// Full skill detail is loaded afterwards for the requested page only.
	cutoff := time.Now().UTC().Add(-time.Duration(query.Days) * 24 * time.Hour)
	statuses, err := r.loadEvidenceStudentStatuses(ctx, query, scope, isAdmin, studentIDs, cutoff)
	if err != nil {
		return learning.LearningEvidenceReport{}, err
	}

	summary, filtered := classifyEvidenceStudentStatuses(students, statuses, query.Status)
	paged := paginateEvidenceStudents(filtered, query.Page, query.Limit)
	if len(paged) > 0 {
		pagedIDs := make([]string, len(paged))
		for i, s := range paged {
			pagedIDs[i] = s.ID
		}
		skillsByStudent, err := r.loadEvidenceSkills(ctx, query, scope, isAdmin, pagedIDs, cutoff)
		if err != nil {
			return learning.LearningEvidenceReport{}, err
		}
		for i := range paged {
			paged[i].Skills = rankedStudentSkills(skillsByStudent[paged[i].ID])
		}
	}

	return learning.LearningEvidenceReport{
		Source:        query.Source,
		SubjectID:     query.SubjectID,
		Days:          query.Days,
		Policy:        learning.DefaultLearningEvidencePolicy,
		Coverage:      "complete",
		Total:         len(students),
		FilteredTotal: len(filtered),
		Page:          query.Page,
		Limit:         query.Limit,
		Summary:       summary,
		Students:      paged,
	}, nil
}

type evidenceStudentRow struct {
	id   string
	name string
}

// loadEvidenceStudents returns the active students matching the scope and
// report filters, ordered by display name then id.
func (r *Repository) loadEvidenceStudents(
	ctx context.Context,
	query learning.LearningEvidenceQuery,
	scope evidenceScope,
	isAdmin bool,
) ([]evidenceStudentRow, error) {
	studentSQL, args := buildEvidenceStudentQuery(query, scope, isAdmin)
	rows, err := r.db.Query(ctx, studentSQL, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var students []evidenceStudentRow
	for rows.Next() {
		var s evidenceStudentRow
		if err := rows.Scan(&s.id, &s.name); err != nil {
			return nil, err
		}
		students = append(students, s)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return students, nil
}

// buildEvidenceStudentQuery assembles the scoped-student SQL and its positional
// arguments. The filter order below defines the numbered placeholders; keep
// both in lockstep.
func buildEvidenceStudentQuery(
	query learning.LearningEvidenceQuery,
	scope evidenceScope,
	isAdmin bool,
) (string, []any) {
	studentSQL := `
		SELECT DISTINCT u.id::text, COALESCE(NULLIF(btrim(u.name), ''), u.email) AS display_name
		FROM users u
		JOIN user_roles ur ON ur.user_id = u.id AND ur.role = 'student'
		WHERE u.status = 'active'
	`
	args := []any{}
	if query.SchoolID != "" {
		argIdx := len(args) + 1
		studentSQL += fmt.Sprintf(` AND EXISTS (
			SELECT 1 FROM school_memberships sm
			WHERE sm.user_id=u.id AND sm.school_id=$%d::uuid AND sm.role='student' AND sm.status='active'
		)`, argIdx)
		args = append(args, query.SchoolID)
	}
	if query.ClassID != "" {
		argIdx := len(args) + 1
		studentSQL += fmt.Sprintf(` AND EXISTS (
			SELECT 1 FROM class_memberships cm
			JOIN classes c ON c.id=cm.class_id AND c.status='active'
			JOIN school_memberships sm ON sm.school_id=c.school_id AND sm.user_id=cm.user_id
				AND sm.role='student' AND sm.status='active'
			WHERE cm.user_id=u.id AND c.id=$%d::uuid AND cm.status='active'
				AND ($%d='' OR c.school_id=NULLIF($%d,'')::uuid)
		)`, argIdx, argIdx+1, argIdx+1)
		args = append(args, query.ClassID, query.SchoolID)
	} else if !isAdmin {
		argIdx := len(args) + 1
		studentSQL += fmt.Sprintf(` AND (
			EXISTS (
				SELECT 1 FROM class_memberships cm
				JOIN classes c ON c.id=cm.class_id AND c.status='active'
				JOIN school_memberships sm ON sm.school_id=c.school_id AND sm.user_id=cm.user_id
					AND sm.role='student' AND sm.status='active'
				WHERE cm.user_id=u.id AND c.id=ANY($%d::uuid[]) AND cm.status='active'
			)
			OR EXISTS (
				SELECT 1 FROM school_memberships sm
				WHERE sm.user_id=u.id AND sm.school_id=ANY($%d::uuid[])
					AND sm.role='student' AND sm.status='active'
			)
		)`, argIdx, argIdx+1)
		args = append(args, scope.classes, scope.wholeSchools)
	}
	if query.Search != "" {
		argIdx := len(args) + 1
		studentSQL += fmt.Sprintf(` AND COALESCE(NULLIF(btrim(u.name), ''), u.email) ILIKE $%d`, argIdx)
		args = append(args, "%"+query.Search+"%")
	}
	studentSQL += ` ORDER BY display_name ASC, 1 ASC`
	return studentSQL, args
}

// loadEvidenceSkills aggregates mastery evidence within the cutoff window,
// grouped per student and skill, and classifies each skill.
func (r *Repository) loadEvidenceSkills(
	ctx context.Context,
	query learning.LearningEvidenceQuery,
	scope evidenceScope,
	isAdmin bool,
	studentIDs []string,
	cutoff time.Time,
) (map[string][]learning.LearningEvidenceSkill, error) {
	evSQL, evArgs := buildEvidenceAggregateQuery(query, scope, isAdmin, studentIDs, cutoff)
	evRows, err := r.db.Query(ctx, evSQL, evArgs...)
	if err != nil {
		return nil, err
	}
	defer evRows.Close()

	skillsByStudent := map[string][]learning.LearningEvidenceSkill{}
	for evRows.Next() {
		var stID, skID, skName string
		var qCount, cCount, tCount int
		var latest *time.Time
		if err := evRows.Scan(&stID, &skID, &skName, &qCount, &cCount, &tCount, &latest); err != nil {
			return nil, err
		}
		acc, status := learning.ClassifySkillEvidence(qCount, cCount, 0)
		skillsByStudent[stID] = append(skillsByStudent[stID], learning.LearningEvidenceSkill{
			ID:        skID,
			Name:      skName,
			Accuracy:  acc,
			Questions: qCount,
			Correct:   cCount,
			Tests:     tCount,
			LatestAt:  latest,
			Status:    status,
		})
	}
	if err := evRows.Err(); err != nil {
		return nil, err
	}
	return skillsByStudent, nil
}

type evidenceStudentStatus struct {
	skillCount int
	status     learning.EvidenceStatus
}

// loadEvidenceStudentStatuses aggregates the per-skill evidence rows in SQL
// down to one classification row per student, mirroring
// domain.ClassifySkillEvidence/ClassifyStudentEvidence with the policy
// thresholds passed as parameters (never hard-coded in SQL).
func (r *Repository) loadEvidenceStudentStatuses(
	ctx context.Context,
	query learning.LearningEvidenceQuery,
	scope evidenceScope,
	isAdmin bool,
	studentIDs []string,
	cutoff time.Time,
) (map[string]evidenceStudentStatus, error) {
	statusSQL, args := buildEvidenceStatusQuery(query, scope, isAdmin, studentIDs, cutoff)
	rows, err := r.db.Query(ctx, statusSQL, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]evidenceStudentStatus{}
	for rows.Next() {
		var studentID string
		var skillCount int
		var hasSupport, hasInsufficient, allReady bool
		if scanErr := rows.Scan(&studentID, &skillCount, &hasSupport, &hasInsufficient, &allReady); scanErr != nil {
			return nil, scanErr
		}
		out[studentID] = evidenceStudentStatus{
			skillCount: skillCount,
			status:     evidenceStatusFromFlags(skillCount, hasSupport, hasInsufficient, allReady),
		}
	}
	return out, rows.Err()
}

// evidenceStatusFromFlags mirrors domain.ClassifyStudentEvidence over the
// SQL-aggregated per-skill flags.
func evidenceStatusFromFlags(skillCount int, hasSupport, hasInsufficient, allReady bool) learning.EvidenceStatus {
	if skillCount == 0 {
		return learning.EvidenceUnmeasured
	}
	if hasSupport {
		return learning.EvidenceSupport
	}
	if hasInsufficient {
		return learning.EvidenceInsufficient
	}
	if allReady {
		return learning.EvidenceReady
	}
	return learning.EvidenceDeveloping
}

// buildEvidenceStatusQuery wraps the per-skill aggregate and folds it to
// one row per student. A skill is support when it has at least
// MinimumAnswers answers and rounded accuracy below SupportBelow,
// insufficient/unmeasured below MinimumAnswers, and ready at ReadyFrom.
func buildEvidenceStatusQuery(
	query learning.LearningEvidenceQuery,
	scope evidenceScope,
	isAdmin bool,
	studentIDs []string,
	cutoff time.Time,
) (string, []any) {
	aggregateSQL, args := buildEvidenceAggregateQuery(query, scope, isAdmin, studentIDs, cutoff)
	policy := learning.DefaultLearningEvidencePolicy
	minIdx := len(args) + 1
	supportIdx := len(args) + 2
	readyIdx := len(args) + 3
	statusSQL := fmt.Sprintf(`
		SELECT
			per_skill.student_id,
			count(*)::int AS skill_count,
			COALESCE(bool_or(per_skill.questions >= $%d AND round(per_skill.correct * 100.0 / NULLIF(per_skill.questions, 0)) < $%d), false) AS has_support,
			COALESCE(bool_or(per_skill.questions < $%d), false) AS has_insufficient,
			COALESCE(bool_and(per_skill.questions >= $%d AND round(per_skill.correct * 100.0 / NULLIF(per_skill.questions, 0)) >= $%d), false) AS all_ready
		FROM (%s) per_skill
		GROUP BY per_skill.student_id
	`, minIdx, supportIdx, minIdx, minIdx, readyIdx, aggregateSQL)
	args = append(args, policy.MinimumAnswers, policy.SupportBelow, policy.ReadyFrom)
	return statusSQL, args
}

// buildEvidenceAggregateQuery assembles the mastery-evidence aggregate SQL and
// its positional arguments. The first three arguments are always the student
// IDs, subject, and cutoff.
func buildEvidenceAggregateQuery(
	query learning.LearningEvidenceQuery,
	scope evidenceScope,
	isAdmin bool,
	studentIDs []string,
	cutoff time.Time,
) (string, []any) {
	evSQL := `
		SELECT
			me.student_id::text,
			mes.skill_id::text,
			COALESCE(NULLIF(btrim(sk.name), ''), mes.skill_id::text) AS skill_name,
			COUNT(*) FILTER (WHERE me.answered)::int AS questions,
			COUNT(*) FILTER (WHERE me.answered AND me.is_correct)::int AS correct,
			COUNT(DISTINCT COALESCE(me.source_attempt_id,me.self_attempt_id)) FILTER (WHERE me.answered)::int AS tests,
			MAX(me.occurred_at) FILTER (WHERE me.answered) AS latest_at
		FROM mastery_evidence me
		JOIN mastery_evidence_skills mes ON mes.evidence_id = me.id
		LEFT JOIN skills sk ON sk.id = mes.skill_id
		LEFT JOIN assessments a ON a.id = me.assessment_id
		LEFT JOIN assessment_attempts source_attempt
		  ON source_attempt.id=me.source_attempt_id AND source_attempt.student_id=me.student_id
		  AND source_attempt.assessment_id=me.assessment_id AND source_attempt.assessment_version=me.assessment_version
		  AND source_attempt.status='submitted'
		LEFT JOIN assessment_assignments school_assignment
		  ON school_assignment.id=source_attempt.assignment_id
		  AND school_assignment.assessment_id=source_attempt.assessment_id
		  AND school_assignment.assessment_version=source_attempt.assessment_version
		CROSS JOIN LATERAL (SELECT CASE
		  WHEN source_attempt.assignment_id IS NOT NULL
		    AND (a.owner_type<>'school' OR a.owner_school_id=school_assignment.school_id)
		    THEN school_assignment.school_id
		  WHEN source_attempt.id IS NOT NULL AND source_attempt.assignment_id IS NULL
		    AND a.owner_type='school' THEN a.owner_school_id
		END AS school_id) source_school
		WHERE me.student_id = ANY($1::uuid[])
		  AND me.subject_id = $2::uuid
		  AND me.occurred_at >= $3
		  AND me.occurred_at <= now()
	`
	evArgs := []any{studentIDs, query.SubjectID, cutoff}
	if query.Source == "school_assessment" {
		evSQL += ` AND source_school.school_id IS NOT NULL AND EXISTS (
			SELECT 1 FROM school_memberships sm
			WHERE sm.user_id=me.student_id AND sm.school_id=source_school.school_id
				AND sm.role='student' AND sm.status='active'
		)`
		if query.SchoolID != "" {
			argIdx := len(evArgs) + 1
			evSQL += fmt.Sprintf(` AND source_school.school_id = $%d::uuid`, argIdx)
			evArgs = append(evArgs, query.SchoolID)
		} else if query.ClassID != "" {
			argIdx := len(evArgs) + 1
			evSQL += fmt.Sprintf(` AND source_school.school_id=(SELECT school_id FROM classes WHERE id=$%d::uuid)`, argIdx)
			evArgs = append(evArgs, query.ClassID)
		} else if !isAdmin {
			argIdx := len(evArgs) + 1
			evSQL += fmt.Sprintf(` AND source_school.school_id = ANY($%d::uuid[])`, argIdx)
			evArgs = append(evArgs, scope.schools)
		}
	} else {
		// A platform/teacher assessment assigned to a school is not personal
		// study. Unknown or ambiguous assignment scope fails closed instead
		// of silently leaking a school outcome into self-study.
		evSQL += ` AND (me.self_attempt_id IS NOT NULL OR
		    (source_attempt.id IS NOT NULL AND source_attempt.assignment_id IS NULL AND a.owner_type<>'school'))`
	}
	if query.PathID != "" {
		argIdx := len(evArgs) + 1
		evSQL += fmt.Sprintf(` AND me.path_id = $%d::uuid`, argIdx)
		evArgs = append(evArgs, query.PathID)
	}
	if query.QuizID != "" {
		argIdx := len(evArgs) + 1
		evSQL += fmt.Sprintf(` AND me.assessment_id = $%d::uuid`, argIdx)
		evArgs = append(evArgs, query.QuizID)
	}
	evSQL += ` GROUP BY me.student_id, mes.skill_id, sk.name`
	return evSQL, evArgs
}

// classifyEvidenceStudentStatuses fills the unfiltered status summary and
// applies the optional status filter, preserving student order. Skill
// detail is attached later for the requested page only.
func classifyEvidenceStudentStatuses(
	students []evidenceStudentRow,
	statuses map[string]evidenceStudentStatus,
	statusFilter string,
) (map[learning.EvidenceStatus]int, []learning.LearningEvidenceStudent) {
	summary := newEvidenceSummary()
	filtered := make([]learning.LearningEvidenceStudent, 0, len(students))
	for _, st := range students {
		row := statuses[st.id]
		status := row.status
		if row.skillCount == 0 {
			status = learning.EvidenceUnmeasured
		}
		summary[status]++
		if statusFilter != "" && string(status) != statusFilter {
			continue
		}
		filtered = append(filtered, learning.LearningEvidenceStudent{
			ID:         st.id,
			Name:       st.name,
			Status:     status,
			SkillCount: row.skillCount,
			Skills:     []learning.LearningEvidenceSkill{},
		})
	}
	return summary, filtered
}

const maxEvidenceSkillsPerStudent = 24

// rankedStudentSkills orders skills by accuracy ascending (missing accuracy
// last, then by name) and caps the list at 24 skills.
func rankedStudentSkills(skills []learning.LearningEvidenceSkill) []learning.LearningEvidenceSkill {
	if skills == nil {
		skills = []learning.LearningEvidenceSkill{}
	}
	sort.Slice(skills, func(i, j int) bool {
		ai, aj := 101, 101
		if skills[i].Accuracy != nil {
			ai = *skills[i].Accuracy
		}
		if skills[j].Accuracy != nil {
			aj = *skills[j].Accuracy
		}
		if ai != aj {
			return ai < aj
		}
		return skills[i].Name < skills[j].Name
	})
	if len(skills) > maxEvidenceSkillsPerStudent {
		skills = skills[:maxEvidenceSkillsPerStudent]
	}
	return skills
}

// paginateEvidenceStudents slices the filtered students for the requested page.
// An out-of-range page returns an empty, non-nil slice.
func paginateEvidenceStudents(filtered []learning.LearningEvidenceStudent, page, limit int) []learning.LearningEvidenceStudent {
	offset := (page - 1) * limit
	if offset >= len(filtered) {
		return []learning.LearningEvidenceStudent{}
	}
	end := offset + limit
	if end > len(filtered) {
		end = len(filtered)
	}
	return filtered[offset:end]
}

func newEvidenceSummary() map[learning.EvidenceStatus]int {
	return map[learning.EvidenceStatus]int{
		learning.EvidenceUnmeasured:   0,
		learning.EvidenceInsufficient: 0,
		learning.EvidenceSupport:      0,
		learning.EvidenceDeveloping:   0,
		learning.EvidenceReady:        0,
	}
}

func emptyEvidenceReport(query learning.LearningEvidenceQuery) learning.LearningEvidenceReport {
	return learning.LearningEvidenceReport{
		Source:    query.Source,
		SubjectID: query.SubjectID,
		Days:      query.Days,
		Policy:    learning.DefaultLearningEvidencePolicy,
		Coverage:  "complete",
		Page:      query.Page,
		Limit:     query.Limit,
		Summary:   newEvidenceSummary(),
		Students:  []learning.LearningEvidenceStudent{},
	}
}

func containsStr(list []string, target string) bool {
	target = strings.TrimSpace(target)
	for _, item := range list {
		if item == target {
			return true
		}
	}
	return false
}
