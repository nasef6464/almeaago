package postgres

import (
	"context"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// ListSchedulePreviewInterventions returns only the exact active requested
// interventions, never learning evidence or an unrelated student's identity.
func (r *Repository) ListSchedulePreviewInterventions(ctx context.Context, school, class, path, subject, skill string, ids []string) ([]learning.SchoolIntervention, error) {
	if len(ids) < 1 || len(ids) > 50 {
		return nil, learning.ErrConflict
	}
	rows, err := r.db.Query(ctx, `SELECT id::text,school_id::text,class_id::text,path_id::text,subject_id::text,skill_id::text,student_id::text,status,updated_at
 FROM school_interventions WHERE id=ANY($6::uuid[]) AND school_id=$1::uuid AND class_id=$2::uuid AND path_id=$3::uuid AND subject_id=$4::uuid AND skill_id=$5::uuid AND status='active' ORDER BY id`,
		school, class, path, subject, skill, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []learning.SchoolIntervention{}
	for rows.Next() {
		var i learning.SchoolIntervention
		if err := rows.Scan(&i.ID, &i.SchoolID, &i.ClassID, &i.PathID, &i.SubjectID, &i.SkillID, &i.StudentID, &i.Status, &i.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, i)
	}
	return out, rows.Err()
}
