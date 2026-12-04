package postgres

import (
	"context"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// ParentSchoolSupportSummaries applies school-link and roster scope in the
// same PostgreSQL snapshot as the plan projection, including after revocation.
func (r *Repository) ParentSchoolSupportSummaries(ctx context.Context, parentID string, studentIDs []string) (map[string]learning.ParentSchoolSupport, error) {
	out := make(map[string]learning.ParentSchoolSupport, len(studentIDs))
	if len(studentIDs) == 0 {
		return out, nil
	}
	rows, err := r.db.Query(ctx, `
		SELECT DISTINCT ON (school_interventions.student_id)
		       school_interventions.student_id::text,school.name,skill.name,school_interventions.status,
		       school_interventions.activated_at,school_interventions.follow_up_at
		FROM school_interventions
		JOIN schools school ON school.id=school_interventions.school_id AND school.status='active'
		JOIN users student ON student.id=school_interventions.student_id AND student.status='active'
		JOIN user_roles student_role ON student_role.user_id=student.id AND student_role.role='student'
		JOIN skills skill ON skill.id=school_interventions.skill_id AND skill.subject_id=school_interventions.subject_id
		JOIN study_plans plan ON plan.id=school_interventions.study_plan_id
		   AND plan.student_id=student.id AND plan.path_id=school_interventions.path_id
		WHERE school_interventions.student_id IN (SELECT id::uuid FROM unnest($2::text[]) AS selected(id))
		  AND school_interventions.status IN ('active','completed')
		  AND school_interventions.activated_at IS NOT NULL
		  AND EXISTS (`+interventionRosterQuery+`)
		  AND EXISTS (
		      SELECT 1 FROM parent_student_relationships link
		      JOIN users parent ON parent.id=link.parent_user_id AND parent.status='active'
		      JOIN user_roles parent_role ON parent_role.user_id=parent.id AND parent_role.role='parent'
		      WHERE link.parent_user_id=$1 AND link.student_user_id=student.id
		        AND link.school_id=school.id AND link.status='active'
		  )
		ORDER BY school_interventions.student_id,school_interventions.activated_at DESC,school_interventions.id DESC
	`, parentID, studentIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var row learning.ParentSchoolSupport
		if err := rows.Scan(&id, &row.SchoolName, &row.SkillName, &row.Status, &row.AssignedAt, &row.FollowUpAt); err != nil {
			return nil, err
		}
		out[id] = row
	}
	return out, rows.Err()
}

func (r *Repository) ParentStudentLearningSnapshots(
	ctx context.Context,
	studentIDs []string,
	weakLimit int,
) (map[string]learning.ParentStudentLearningSnapshot, error) {
	out := make(map[string]learning.ParentStudentLearningSnapshot, len(studentIDs))
	for _, id := range studentIDs {
		out[id] = learning.ParentStudentLearningSnapshot{StudentID: id, WeakSkills: []learning.ParentWeakSkill{}}
	}
	if len(studentIDs) == 0 {
		return out, nil
	}
	if weakLimit < 1 {
		weakLimit = 5
	}
	if weakLimit > 10 {
		weakLimit = 10
	}

	rows, err := r.db.Query(ctx, `
		WITH ranked AS (
			SELECT
				sp.student_id,
				sp.path_id,
				sp.subject_id,
				sp.skill_id,
				s.name AS skill_name,
				sp.mastery,
				sp.status,
				sp.attempts,
				sp.evidence_count,
				sp.recommended_action,
				COALESCE(sp.last_evidence_at,sp.created_at) AS last_evidence_at,
				ROW_NUMBER() OVER(
					PARTITION BY sp.student_id
					ORDER BY sp.mastery ASC,sp.last_evidence_at DESC NULLS LAST,sp.skill_id
				) AS rn
			FROM skill_progress sp
			JOIN skills s ON s.id=sp.skill_id
			WHERE sp.student_id::text=ANY($1::text[])
			  AND sp.mastery < 75
			  AND s.status='active'
		)
		SELECT student_id::text,path_id::text,subject_id::text,skill_id::text,skill_name,
		       mastery::float8,status,attempts,evidence_count,recommended_action,last_evidence_at
		FROM ranked
		WHERE rn <= $2
		ORDER BY student_id,rn
	`, studentIDs, weakLimit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	for rows.Next() {
		var studentID string
		var item learning.ParentWeakSkill
		if err = rows.Scan(
			&studentID,
			&item.PathID,
			&item.SubjectID,
			&item.SkillID,
			&item.SkillName,
			&item.Mastery,
			&item.Status,
			&item.Attempts,
			&item.EvidenceCount,
			&item.RecommendedAction,
			&item.LastEvidenceAt,
		); err != nil {
			return nil, err
		}
		snapshot := out[studentID]
		snapshot.WeakSkills = append(snapshot.WeakSkills, item)
		out[studentID] = snapshot
	}
	return out, rows.Err()
}
