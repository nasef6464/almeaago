package postgres

import (
	"context"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func loadSkillLinks(ctx context.Context, db importQueryer, questionID string) ([]question.SkillLink, error) {
	rows, err := db.Query(ctx, `
		SELECT skill_id::text, relation_type
		FROM question_skill_links
		WHERE question_id=$1::uuid
		ORDER BY CASE relation_type WHEN 'main' THEN 0 WHEN 'sub' THEN 1 ELSE 2 END, skill_id
	`, questionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []question.SkillLink{}
	for rows.Next() {
		var item question.SkillLink
		if err := rows.Scan(&item.SkillID, &item.RelationType); err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, rows.Err()
}
