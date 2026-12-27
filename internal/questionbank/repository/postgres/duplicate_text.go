package postgres

import (
	"context"
	"encoding/json"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// Keep result existence-only and bound every lookup to the submitted scope.
// Use exact stored text (the existing trigram index supports equality), never
// a scan/download of bank questions or answer keys.
func (r *Repository) FindDuplicateStemIndexes(ctx context.Context, items []question.StemDuplicateInput, teacherID string) ([]int, error) {
	encoded, err := json.Marshal(items)
	if err != nil {
		return nil, err
	}
	rows, err := r.db.Query(ctx, duplicateStemQuery, string(encoded), teacherID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	indexes := []int{}
	for rows.Next() {
		var i int
		if err = rows.Scan(&i); err != nil {
			return nil, err
		}
		indexes = append(indexes, i)
	}
	return indexes, rows.Err()
}

const duplicateStemQuery = `
 SELECT (i.ordinality-1)::int
 FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY i(item,ordinality)
 JOIN LATERAL (
  SELECT 1 FROM question_versions v
  JOIN questions q ON (q.id,q.current_version)=(v.question_id,v.version)
  WHERE v.text_content=i.item->>'text'
    AND q.path_id=(i.item->>'pathId')::uuid AND q.subject_id=(i.item->>'subjectId')::uuid
    AND q.id IS DISTINCT FROM NULLIF(i.item->>'excludeQuestionId','')::uuid
    AND q.workflow_status<>'archived'
    AND (q.owner_type='platform' AND q.owner_id IS NULL
         AND (NULLIF($2,'') IS NULL OR q.workflow_status='approved'
              OR q.assigned_teacher_id=NULLIF($2,'')::uuid)
      OR (q.owner_type='teacher' AND q.owner_id=NULLIF($2,'')::uuid))
  LIMIT 1
 ) match ON true
 WHERE i.item->>'text' <> '' ORDER BY i.ordinality`
