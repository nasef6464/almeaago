package postgres

import (
	"context"
	"encoding/json"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// GetPublished reads learner fields and their versioned options and scope in
// one snapshot. The editorial head is not consulted, and answer fields are
// not selected. Only the learner-presentation subtree of source metadata is
// selected; the HTTP presenter applies the typed learner allowlist.
func (r *Repository) GetPublished(ctx context.Context, id string) (question.Question, error) {
	var out question.Question
	var options, links []byte
	err := r.db.QueryRow(ctx, `
		SELECT p.id::text,p.question_code,p.version,p.path_id::text,p.subject_id::text,
			v.question_type,v.text_content,COALESCE(v.image_asset_id::text,''),COALESCE(a.public_url,''),
			v.image_alt,v.options_embedded_in_image,'',
			COALESCE(v.difficulty,''),COALESCE(v.exam_type,''),v.ai_context,
			jsonb_strip_nulls(jsonb_build_object('learnerPresentation',v.source_meta->'learnerPresentation','passage',v.source_meta->'passage')),
			COALESCE((SELECT jsonb_agg(jsonb_build_object('Index',o.option_index,'Text',o.option_text,'AssetID',COALESCE(o.asset_id::text,'')) ORDER BY o.option_index)
				FROM question_options o WHERE (o.question_id,o.version)=(p.id,p.version)),'[]'::jsonb),
			COALESCE((SELECT jsonb_agg(jsonb_build_object('SkillID',l.skill_id,'RelationType',l.relation_type) ORDER BY l.relation_type,l.skill_id)
				FROM published_question_skills l WHERE (l.question_id,l.version)=(p.id,p.version)),'[]'::jsonb)
		FROM published_question_revisions p
		JOIN question_versions v ON (v.question_id,v.version)=(p.id,p.version)
		LEFT JOIN assets a ON a.id=v.image_asset_id
		WHERE p.id=$1::uuid
	`, id).Scan(&out.ID, &out.QuestionCode, &out.CurrentVersion, &out.PathID, &out.SubjectID,
		&out.Version.QuestionType, &out.Version.TextContent, &out.Version.ImageAssetID, &out.Version.ImageURL,
		&out.Version.ImageAlt, &out.Version.OptionsEmbeddedInImage, &out.Version.VideoURL,
		&out.Version.Difficulty, &out.Version.ExamType, &out.Version.AIContext, &out.Version.SourceMeta, &options, &links)
	if err != nil {
		return question.Question{}, mapError(err)
	}
	out.WorkflowStatus = question.WorkflowApproved
	out.Version.Version = out.CurrentVersion
	if err := json.Unmarshal(options, &out.Options); err != nil {
		return question.Question{}, err
	}
	if err := json.Unmarshal(links, &out.SkillLinks); err != nil {
		return question.Question{}, err
	}
	return out, nil
}
