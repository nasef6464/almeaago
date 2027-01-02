package postgres

import (
	"context"
	"fmt"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (r *Repository) ClassroomList(
	ctx context.Context,
	subjectID, search string,
	page, limit int, scope question.ClassroomScope,
) (question.ClassroomQuestionPage, error) {
	pattern := literalLikePattern(search)
	args := []any{subjectID, limit + 1, (page - 1) * limit, scope.SchoolID, scope.TeacherID}
	searchClause := ""
	if search != "" {
		args = append(args, pattern)
		searchClause = ` AND (q.question_code ILIKE $6 ESCAPE E'\\' OR qv.text_content ILIKE $6 ESCAPE E'\\')`
	}
	skillClause := ""
	if scope.SkillID != "" {
		args = append(args, scope.SkillID)
		// Only an active skill of this same subject filters the list; a skill
		// from another subject matches nothing instead of leaking across.
		skillClause = fmt.Sprintf(` AND EXISTS(
			SELECT 1 FROM published_question_skills qsl
			JOIN skills sk ON sk.id=qsl.skill_id AND sk.status='active' AND sk.subject_id=q.subject_id
			WHERE qsl.question_id=q.id AND qsl.version=q.version AND qsl.skill_id=$%d::uuid
		)`, len(args))
	}
	rows, err := r.db.Query(ctx, `
		SELECT q.id::text,q.version,qv.question_type,qv.text_content,COALESCE(qv.difficulty,'')
		FROM published_question_revisions q
		JOIN question_versions qv ON qv.question_id=q.id AND qv.version=q.version
		WHERE q.subject_id=$1::uuid
		  AND ((q.owner_type='platform' AND q.owner_id IS NULL)
		    OR (q.owner_type='school' AND q.owner_id=NULLIF($4,'')::uuid)
		    OR (q.owner_type='teacher' AND q.owner_id=NULLIF($5,'')::uuid))
		  AND qv.question_type IN ('mcq','true_false')
	`+searchClause+skillClause+`
		ORDER BY q.updated_at DESC,q.id DESC
		LIMIT $2 OFFSET $3
	`, args...)
	if err != nil {
		return question.ClassroomQuestionPage{}, err
	}
	defer rows.Close()
	out := question.ClassroomQuestionPage{
		Items: []question.ClassroomQuestionSummary{},
		Page:  page,
		Limit: limit,
	}
	for rows.Next() {
		var item question.ClassroomQuestionSummary
		if err = rows.Scan(&item.ID, &item.Version, &item.QuestionType, &item.TextContent, &item.Difficulty); err != nil {
			return out, err
		}
		out.Items = append(out.Items, item)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	if len(out.Items) > limit {
		out.HasMore = true
		out.Items = out.Items[:limit]
	}
	return out, nil
}

func (r *Repository) ClassroomBatch(
	ctx context.Context,
	questionIDs []string,
	subjectID string, scope question.ClassroomScope,
) ([]question.ClassroomQuestion, error) {
	rows, err := r.db.Query(ctx, `
		WITH requested AS (
			SELECT id,ordinality
			FROM unnest($1::text[]) WITH ORDINALITY AS requested(id,ordinality)
		)
		SELECT
			q.id::text,
			q.version,
			qv.question_type,
			qv.text_content,
			COALESCE(qv.source_meta->>'passage',''),
			COALESCE(qv.source_meta,'{}'::jsonb),
			COALESCE(p.code,''),
			COALESCE(qv.image_asset_id::text,''),
			qv.image_alt,
			qv.options_embedded_in_image,
			qv.correct_option_index,
			qv.explanation,
			COALESCE(qv.difficulty,''),
			ARRAY(
				SELECT qsl.skill_id::text
				FROM published_question_skills qsl
				WHERE qsl.question_id=q.id AND qsl.version=q.version
				ORDER BY CASE qsl.relation_type WHEN 'main' THEN 0 WHEN 'sub' THEN 1 ELSE 2 END,qsl.skill_id
			)::text[]
		FROM requested
		JOIN published_question_revisions q ON q.id=CASE WHEN requested.id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN requested.id::uuid END
		JOIN question_versions qv
		  ON qv.question_id=q.id AND qv.version=q.version
		LEFT JOIN subjects subject ON subject.id=q.subject_id
		LEFT JOIN paths p ON p.id=COALESCE(q.path_id,subject.path_id)
		WHERE q.subject_id=$2::uuid
		  AND ((q.owner_type='platform' AND q.owner_id IS NULL)
		    OR (q.owner_type='school' AND q.owner_id=NULLIF($3,'')::uuid)
		    OR (q.owner_type='teacher' AND q.owner_id=NULLIF($4,'')::uuid))
		  AND qv.question_type IN ('mcq','true_false')
		ORDER BY requested.ordinality
	`, questionIDs, subjectID, scope.SchoolID, scope.TeacherID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]question.ClassroomQuestion, 0, len(questionIDs))
	for rows.Next() {
		var item question.ClassroomQuestion
		var sourceMeta []byte
		if err = rows.Scan(
			&item.ID,
			&item.Version,
			&item.QuestionType,
			&item.TextContent,
			&item.Passage,
			&sourceMeta,
			&item.PathCode,
			&item.ImageAssetID,
			&item.ImageAlt,
			&item.OptionsEmbeddedInImage,
			&item.CorrectOptionIndex,
			&item.Explanation,
			&item.Difficulty,
			&item.SkillIDs,
		); err != nil {
			return nil, err
		}
		item.LearnerPresentation, _ = question.ParseLearnerPresentation(sourceMeta)
		out = append(out, item)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	if err = r.loadClassroomOptions(ctx, out); err != nil {
		return nil, err
	}
	return out, nil
}

func (r *Repository) ClassroomBatchByRefs(
	ctx context.Context,
	refs []question.ReviewRef,
) ([]question.ClassroomQuestion, error) {
	if len(refs) == 0 {
		return []question.ClassroomQuestion{}, nil
	}
	predicate, args := reviewPairPredicate(refs, 1, "qv.question_id", "qv.version")
	sql := `
		SELECT
			qv.question_id::text,
			qv.version,
			qv.question_type,
			qv.text_content,
			COALESCE(qv.source_meta->>'passage',''),
			COALESCE(qv.source_meta,'{}'::jsonb),
			COALESCE(p.code,''),
			COALESCE(qv.image_asset_id::text,''),
			qv.image_alt,
			qv.options_embedded_in_image,
			qv.correct_option_index,
			qv.explanation,
			COALESCE(qv.difficulty,''),
			ARRAY(
				SELECT qsl.skill_id::text
				FROM question_skill_links qsl
				WHERE qsl.question_id=qv.question_id
				ORDER BY CASE qsl.relation_type WHEN 'main' THEN 0 WHEN 'sub' THEN 1 ELSE 2 END,qsl.skill_id
			)::text[]
		FROM question_versions qv
		JOIN questions q ON q.id=qv.question_id
		LEFT JOIN question_version_taxonomy t ON (t.question_id,t.question_version)=(qv.question_id,qv.version)
		LEFT JOIN subjects subject ON subject.id=q.subject_id AND q.current_version=qv.version
		LEFT JOIN paths p ON p.id=COALESCE(t.path_id,CASE WHEN q.current_version=qv.version THEN COALESCE(q.path_id,subject.path_id) END)
		WHERE (` + predicate + `)
		  AND qv.question_type IN ('mcq','true_false')
	`
	rows, err := r.db.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	byKey := make(map[string]question.ClassroomQuestion, len(refs))
	for rows.Next() {
		var item question.ClassroomQuestion
		var sourceMeta []byte
		if err = rows.Scan(
			&item.ID,
			&item.Version,
			&item.QuestionType,
			&item.TextContent,
			&item.Passage,
			&sourceMeta,
			&item.PathCode,
			&item.ImageAssetID,
			&item.ImageAlt,
			&item.OptionsEmbeddedInImage,
			&item.CorrectOptionIndex,
			&item.Explanation,
			&item.Difficulty,
			&item.SkillIDs,
		); err != nil {
			return nil, err
		}
		item.LearnerPresentation, _ = question.ParseLearnerPresentation(sourceMeta)
		byKey[fmt.Sprintf("%s:%d", item.ID, item.Version)] = item
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}

	out := make([]question.ClassroomQuestion, 0, len(refs))
	for _, ref := range refs {
		if item, ok := byKey[fmt.Sprintf("%s:%d", ref.QuestionID, ref.Version)]; ok {
			out = append(out, item)
		}
	}
	if err = r.loadClassroomOptions(ctx, out); err != nil {
		return nil, err
	}
	return out, nil
}

func (r *Repository) loadClassroomOptions(
	ctx context.Context,
	items []question.ClassroomQuestion,
) error {
	if len(items) == 0 {
		return nil
	}
	refs := make([]question.ReviewRef, 0, len(items))
	for _, item := range items {
		refs = append(refs, question.ReviewRef{QuestionID: item.ID, Version: item.Version})
	}
	predicate, args := reviewPairPredicate(refs, 1, "qo.question_id", "qo.version")
	sql := `
		SELECT qo.question_id::text,qo.version,qo.option_index,qo.option_text,COALESCE(qo.asset_id::text,'')
		FROM question_options qo
		WHERE ` + predicate + `
		ORDER BY qo.question_id,qo.version,qo.option_index
	`
	rows, err := r.db.Query(ctx, sql, args...)
	if err != nil {
		return err
	}
	defer rows.Close()

	index := make(map[string]int, len(items))
	for i := range items {
		index[fmt.Sprintf("%s:%d", items[i].ID, items[i].Version)] = i
	}
	for rows.Next() {
		var questionID, optionText, assetID string
		var version, optionIndex int
		if err = rows.Scan(&questionID, &version, &optionIndex, &optionText, &assetID); err != nil {
			return err
		}
		if position, ok := index[fmt.Sprintf("%s:%d", questionID, version)]; ok {
			items[position].Options = append(items[position].Options, question.Option{
				Index: optionIndex, Text: optionText, AssetID: assetID,
			})
		}
	}
	return rows.Err()
}
