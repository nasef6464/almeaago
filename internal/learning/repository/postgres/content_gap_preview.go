package postgres

import (
	"context"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
)

// A single read-only statement matches exact published goal coordinates and
// current active taxonomy, then counts canonical public platform inventory.
// There is no student query, no user-provided inventory and no assignment.
const contentGapPreviewSQL = `
WITH targets AS MATERIALIZED (
 SELECT k.skill_id,s.kind,k.subject_id,g.path_id
 FROM readiness_goal_versions g
 JOIN readiness_goal_skills k USING(goal_id,version)
 JOIN paths p ON p.id=g.path_id AND p.status='active'
 JOIN subjects sub ON sub.id=k.subject_id AND sub.path_id=p.id AND sub.status='active'
 JOIN skills s ON s.id=k.skill_id AND s.subject_id=sub.id AND s.status='active'
 WHERE g.goal_id=$1::uuid AND g.version=$2 AND g.path_id=$3::uuid AND sub.id=$4::uuid
 AND g.published_at<=CURRENT_TIMESTAMP
 AND s.parent_skill_id IS NOT DISTINCT FROM k.parent_skill_id
 AND k.skill_id::text=ANY($5::text[])
 AND EXISTS(SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id WHERE u.id=$6::uuid AND u.status='active' AND ur.role='admin')
), questions AS MATERIALIZED (
 SELECT t.skill_id,count(DISTINCT q.id)::int AS n
 FROM targets t JOIN published_question_skills l ON l.skill_id=t.skill_id AND l.relation_type=t.kind
 JOIN published_question_revisions q ON (q.id,q.version,q.path_id,q.subject_id)=(l.question_id,l.version,t.path_id,t.subject_id)
 JOIN question_versions v ON (v.question_id,v.version)=(q.id,q.version)
 WHERE q.owner_type='platform' AND q.owner_id IS NULL GROUP BY t.skill_id
), content AS MATERIALIZED (
 SELECT t.skill_id,count(DISTINCT les.id)::int AS n
 FROM targets t JOIN lesson_skill_links l ON l.skill_id=t.skill_id AND l.relation_type='target'
 JOIN lessons les ON (les.id,les.path_id,les.subject_id)=(l.lesson_id,t.path_id,t.subject_id)
 WHERE les.owner_type='platform' AND les.owner_user_id IS NULL AND les.owner_school_id IS NULL
 AND les.workflow_status='approved' AND les.is_visible GROUP BY t.skill_id
)
SELECT t.skill_id::text,coalesce(q.n,0),coalesce(c.n,0)
FROM targets t LEFT JOIN questions q USING(skill_id) LEFT JOIN content c USING(skill_id)
ORDER BY t.skill_id`

func (r *Repository) ReadContentGapPreviewInventory(ctx context.Context, actorID string, in learningapp.ContentGapPreviewInput, ids []string) ([]learningapp.ContentGapInventoryRow, error) {
	return readContentGapPreviewInventory(ctx, r.db, actorID, in, ids)
}
func readContentGapPreviewInventory(ctx context.Context, db coverageQueryer, actorID string, in learningapp.ContentGapPreviewInput, ids []string) ([]learningapp.ContentGapInventoryRow, error) {
	rows, err := db.Query(ctx, contentGapPreviewSQL, in.GoalID, in.GoalVersion, in.PathID, in.SubjectID, ids, actorID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []learningapp.ContentGapInventoryRow{}
	for rows.Next() {
		var v learningapp.ContentGapInventoryRow
		if err = rows.Scan(&v.SkillID, &v.PublishedQuestions, &v.ApprovedVisibleLessons); err != nil {
			return nil, err
		}
		result = append(result, v)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	return result, nil
}
