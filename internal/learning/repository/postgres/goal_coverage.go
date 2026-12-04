package postgres

import (
	"context"
	"fmt"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// ReadGoalSkillEvidence projects the read-only platform-exam pilot policy.
// An answer must identify one target skill, optionally with its goal-defined parent.
func (r *Repository) ReadGoalSkillEvidence(ctx context.Context, input learning.GoalReadinessInput) ([]learning.GoalSkillEvidence, error) {
	return readGoalSkillEvidence(ctx, r.db, input, false)
}

func readGoalSkillEvidence(ctx context.Context, q coverageQueryer, input learning.GoalReadinessInput, published bool) ([]learning.GoalSkillEvidence, error) {
	subjectIDs := make([]string, 0, len(input.Goal.Skills))
	skillIDs := make([]string, 0, len(input.Goal.Skills))
	parentIDs := make([]string, 0, len(input.Goal.Skills))
	for _, target := range input.Goal.Skills {
		subjectIDs = append(subjectIDs, target.SubjectID)
		skillIDs = append(skillIDs, target.SkillID)
		parentIDs = append(parentIDs, target.ParentSkillID)
	}
	evaluatedAt := input.EvaluatedAt.UTC()
	cutoff := evaluatedAt.AddDate(0, 0, -input.Policy.MaxEvidenceAgeDays)

	args := []any{input.StudentID, input.Goal.PathID, subjectIDs, skillIDs, evaluatedAt, cutoff, parentIDs}
	evidenceKey := "me.question_id"
	familyJoins, familyFilter := "", ""
	if published {
		// A curated goal counts only reviewed versions and treats variants in
		// the same family as one item. Existing goal policies keep question IDs.
		args = append(args, input.Goal.ID, input.Goal.Version)
		evidenceKey = "CASE WHEN goal.require_reviewed_families THEN family.family_id ELSE me.question_id END"
		familyJoins = `
		JOIN readiness_goal_versions goal ON goal.goal_id = $8::uuid AND goal.version = $9
		LEFT JOIN readiness_goal_question_families family
		  ON goal.require_reviewed_families AND (family.goal_id, family.version) = (goal.goal_id, goal.version)
		  AND (family.question_id, family.question_version) = (me.question_id, me.question_version)`
		familyFilter = "AND (NOT goal.require_reviewed_families OR family.family_id IS NOT NULL)"
	}
	rows, err := q.Query(ctx, `
		SELECT target.subject_id, target.skill_id,
		       count(DISTINCT `+evidenceKey+`) FILTER (WHERE me.occurred_at >= $6),
		       max(me.occurred_at)
		FROM mastery_evidence me `+familyJoins+`
		JOIN mastery_evidence_skills link ON link.evidence_id = me.id
		JOIN unnest($3::text[], $4::text[], $7::text[]) AS target(subject_id, skill_id, parent_skill_id)
		  ON me.subject_id = target.subject_id::uuid AND link.skill_id = target.skill_id::uuid`+goalMeasurementEvidenceJoins+`
		WHERE me.student_id = $1::uuid AND me.path_id = $2::uuid
		  AND me.occurred_at <= $5 AND aa.submitted_at <= $5 `+familyFilter+goalMeasurementEvidencePredicate+`
		GROUP BY target.subject_id, target.skill_id
		ORDER BY target.subject_id, target.skill_id`,
		args...)
	if err != nil {
		return nil, fmt.Errorf("read goal coverage evidence: %w", err)
	}
	defer rows.Close()

	evidence := make([]learning.GoalSkillEvidence, 0, len(input.Goal.Skills))
	for rows.Next() {
		row := learning.GoalSkillEvidence{StudentID: input.StudentID, PathID: input.Goal.PathID}
		if err := rows.Scan(&row.SubjectID, &row.SkillID, &row.EligibleCount, &row.LastEvidenceAt); err != nil {
			return nil, fmt.Errorf("scan goal coverage evidence: %w", err)
		}
		evidence = append(evidence, row)
	}
	return evidence, rows.Err()
}

// These predicates define platform exam evidence for student coverage and aggregate cohorts.
const goalMeasurementEvidenceJoins = `
		JOIN assessment_attempts aa
		  ON aa.id = me.source_attempt_id AND aa.student_id = me.student_id
		  AND aa.assessment_id = me.assessment_id AND aa.assessment_version = me.assessment_version
		JOIN assessment_versions av ON av.assessment_id = aa.assessment_id AND av.version = aa.assessment_version
		JOIN assessments a ON a.id = aa.assessment_id
`
const goalMeasurementEvidencePredicate = `
		  AND me.evidence_type = 'assessment' AND me.self_attempt_id IS NULL
		  AND me.answered
		  AND aa.status = 'submitted'
		  AND aa.assignment_id IS NULL AND aa.session_id IS NULL
		  AND a.owner_type = 'platform'
		  AND av.version_status IN ('published', 'superseded') AND av.published_at <= aa.submitted_at
		  AND (av.assessment_kind = 'mock' OR av.normal_mode = 'exam')
		  AND NOT EXISTS (
		      SELECT 1 FROM mastery_evidence_skills other
		      WHERE other.evidence_id = me.id AND other.skill_id <> link.skill_id
		        AND other.skill_id IS DISTINCT FROM NULLIF(target.parent_skill_id::text, '')::uuid
		  )
`
