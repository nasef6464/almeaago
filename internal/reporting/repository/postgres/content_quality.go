package postgres

import (
	"context"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

// Published bank inventory is deliberately distinct from the editorial coverage
// read model: a pending revision must not remove its older published question.
// Active skill rows supply the denominator, including zero-count skills. The
// single statement is one consistent snapshot; no question bodies or users.
const contentQualitySQL = `
WITH scope AS (
 SELECT sub.id, sub.path_id FROM subjects sub JOIN paths p ON p.id=sub.path_id
 WHERE sub.id=$2::uuid AND p.id=$1::uuid AND sub.status='active' AND p.status='active'
), bank AS MATERIALIZED (
 SELECT q.id,q.version FROM published_question_revisions q
 JOIN scope sc ON (q.path_id,q.subject_id)=(sc.path_id,sc.id)
 JOIN question_versions v ON (v.question_id,v.version)=(q.id,q.version)
 WHERE q.owner_type='platform' AND q.owner_id IS NULL
), taxonomy AS MATERIALIZED (
 SELECT s.id,s.name,s.kind,s.sort_order,s.parent_skill_id FROM skills s JOIN scope sc ON s.subject_id=sc.id
 WHERE s.status='active'
), direct AS MATERIALIZED (
 SELECT DISTINCT b.id AS question_id,s.id AS skill_id FROM bank b
 JOIN published_question_skills l ON (l.question_id,l.version)=(b.id,b.version)
 JOIN taxonomy s ON s.id=l.skill_id AND s.kind=l.relation_type
), counts AS (
 SELECT skill_id,count(*)::int AS question_count FROM direct GROUP BY skill_id
), skill_rows AS MATERIALIZED (
 SELECT s.id,s.name,s.kind,s.sort_order,
 EXISTS(SELECT 1 FROM taxonomy c WHERE c.parent_skill_id=s.id) AS has_children,
 COALESCE(c.question_count,0)::int AS question_count
 FROM taxonomy s LEFT JOIN counts c ON c.skill_id=s.id
), summary AS (
 SELECT (SELECT count(*)::int FROM bank) AS published_questions,
 (SELECT count(*)::int FROM bank b WHERE NOT EXISTS (SELECT 1 FROM direct d WHERE d.question_id=b.id)) AS unlinked_questions,
 count(*)::int AS active_skills,count(*) FILTER(WHERE question_count=0)::int AS uncovered_skills
 FROM skill_rows
)
SELECT sc.path_id::text,sc.id::text,sm.published_questions,sm.unlinked_questions,sm.active_skills,sm.uncovered_skills,
 COALESCE(r.id::text,''),COALESCE(r.name,''),COALESCE(r.kind,''),COALESCE(r.has_children,false),COALESCE(r.question_count,0)
FROM scope sc CROSS JOIN summary sm LEFT JOIN LATERAL (
 SELECT id,name,kind,sort_order,has_children,question_count FROM skill_rows
 ORDER BY question_count ASC,sort_order ASC,id ASC LIMIT $3 OFFSET $4
) r ON true
ORDER BY r.question_count ASC,r.sort_order ASC,r.id ASC`

func (r *ReportRepository) ContentQuality(ctx context.Context, q reporting.ContentQualityQuery) (reporting.ContentQualityPage, error) {
	rows, err := r.db.Query(ctx, contentQualitySQL, q.PathID, q.SubjectID, q.Limit+1, (q.Page-1)*q.Limit)
	if err != nil {
		return reporting.ContentQualityPage{}, err
	}
	defer rows.Close()
	out := reporting.ContentQualityPage{Page: q.Page, Limit: q.Limit, Items: []reporting.ContentQualitySkill{}}
	for rows.Next() {
		var item reporting.ContentQualitySkill
		if err := rows.Scan(&out.PathID, &out.SubjectID, &out.PublishedQuestions, &out.QuestionsWithoutDirectSkill, &out.ActiveSkills, &out.SkillsWithoutQuestions, &item.SkillID, &item.Name, &item.Kind, &item.HasActiveChildren, &item.PublishedQuestionCount); err != nil {
			return reporting.ContentQualityPage{}, err
		}
		if item.SkillID != "" {
			out.Items = append(out.Items, item)
		}
	}
	if err := rows.Err(); err != nil {
		return reporting.ContentQualityPage{}, err
	}
	if out.SubjectID == "" {
		return reporting.ContentQualityPage{}, reporting.ErrNotFound
	}
	if len(out.Items) > q.Limit {
		out.HasMore = true
		out.Items = out.Items[:q.Limit]
	}
	return out, nil
}
