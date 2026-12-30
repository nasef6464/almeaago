package postgres

import (
	"context"
	"net/url"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

const worksheetMaxBytes = 2 << 20
const worksheetMaxOptions = 12
const worksheetMaxAssets = 100
const worksheetMaxAssetBytes = 20 << 20

// Do not turn authored rich text into additional untracked media requests.
var worksheetUnmanagedMedia = regexp.MustCompile(`(?i)<\s*/?\s*(img|image|picture|source|video|audio|track|iframe|object|embed|svg|link|style|script|input|mglyph)\b|\b(src|srcset|poster)\s*=|url\s*\(|!\[`)

func printableText(text string) bool {
	return !learnerQuestionHasImage("", "", text) && !worksheetUnmanagedMedia.MatchString(text)
}

func printableAsset(id, raw string) bool {
	if id == "" {
		return raw == ""
	}
	if len(raw) > 4096 {
		return false
	}
	u, err := url.Parse(raw)
	return err == nil && u.Scheme == "https" && u.Host != "" && u.User == nil
}

// ReadTeacherWorksheet holds a consistent version/authority snapshot. It
// cannot read a published assessment, draft owned by another actor, or a
// question pin no longer available in its exact school/subject publication.
func (r *Repository) ReadTeacherWorksheet(ctx context.Context, actor, id string, revision int, includeKey bool) (assessment.Worksheet, error) {
	var out assessment.Worksheet
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	if _, err = tx.Exec(ctx, "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ"); err != nil {
		return out, err
	}
	var pathID, subjectID string
	err = tx.QueryRow(ctx, `
 SELECT a.id::text,a.revision,a.current_version,a.school_draft_school_id::text,
  school.name,v.title,v.description,p.code,sub.name,v.path_id::text,v.subject_id::text
 FROM assessments a
 JOIN assessment_versions v ON (v.assessment_id,v.version)=(a.id,a.current_version)
 JOIN schools school ON school.id=a.school_draft_school_id
 JOIN paths p ON p.id=v.path_id
 JOIN subjects sub ON sub.id=v.subject_id AND sub.path_id=v.path_id
 WHERE a.id=$1::uuid AND a.owner_type='teacher' AND a.owner_user_id=$2::uuid
   AND a.workflow_status='draft' AND NOT a.is_published AND NOT a.is_visible
   AND a.published_version IS NULL AND v.assessment_kind='normal' AND v.access_type='private'
   AND NOT EXISTS(SELECT 1 FROM assessment_assignments WHERE assessment_id=a.id)
   AND NOT EXISTS(SELECT 1 FROM assessment_attempts WHERE assessment_id=a.id)
 FOR SHARE OF a`, id, actor).Scan(&out.AssessmentID, &out.Revision, &out.AssessmentVersion, &out.SchoolID, &out.SchoolName, &out.Title, &out.Description, &out.PathCode, &out.SubjectName, &pathID, &subjectID)
	if err != nil {
		return assessment.Worksheet{}, mapError(err)
	}
	allowed, err := teacherHasSchoolSubject(ctx, tx, actor, out.SchoolID, subjectID, pathID)
	if err != nil {
		return assessment.Worksheet{}, err
	}
	if !allowed {
		return assessment.Worksheet{}, assessment.ErrNotFound
	}
	if out.Revision != revision {
		return assessment.Worksheet{}, assessment.ErrVersionConflict
	}
	if len(out.Description) > 8000 {
		return assessment.Worksheet{}, assessment.ErrWorksheetTooLarge
	}
	if includeKey {
		out.Description = ""
	}
	var count, bytes int64
	err = tx.QueryRow(ctx, `
 SELECT count(*),COALESCE(sum(octet_length(v.text_content)+octet_length(v.image_alt)+
  octet_length(COALESCE(v.source_meta->>'passage',''))+octet_length(COALESCE((v.source_meta->'learnerPresentation')::text,''))),0)
 FROM assessment_version_questions aq JOIN question_versions v ON (v.question_id,v.version)=(aq.question_id,aq.question_version)
 WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2`, id, out.AssessmentVersion).Scan(&count, &bytes)
	if err != nil {
		return assessment.Worksheet{}, mapError(err)
	}
	if count == 0 {
		return assessment.Worksheet{}, assessment.ErrConflict
	}
	bytes += int64(len(out.Description))
	if count > assessment.WorksheetMaxQuestions || bytes > worksheetMaxBytes {
		return assessment.Worksheet{}, assessment.ErrWorksheetTooLarge
	}
	var optionCount, optionBytes int64
	err = tx.QueryRow(ctx, `
 SELECT count(*),COALESCE(sum(octet_length(o.option_text)),0)
 FROM assessment_version_questions aq JOIN question_options o ON (o.question_id,o.version)=(aq.question_id,aq.question_version)
 WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2`, id, out.AssessmentVersion).Scan(&optionCount, &optionBytes)
	if err != nil {
		return assessment.Worksheet{}, mapError(err)
	}
	if optionCount > count*worksheetMaxOptions || bytes+optionBytes > worksheetMaxBytes {
		return assessment.Worksheet{}, assessment.ErrWorksheetTooLarge
	}
	var assetCount, assetBytes int64
	err = tx.QueryRow(ctx, `
 WITH refs AS (
 SELECT v.image_asset_id AS asset_id FROM assessment_version_questions aq
 JOIN question_versions v ON (v.question_id,v.version)=(aq.question_id,aq.question_version)
 WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2 AND v.image_asset_id IS NOT NULL
 UNION
 SELECT o.asset_id FROM assessment_version_questions aq
 JOIN question_options o ON (o.question_id,o.version)=(aq.question_id,aq.question_version)
 WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2 AND o.asset_id IS NOT NULL
 )
 SELECT count(*),COALESCE(sum(asset.size_bytes),0)
 FROM refs LEFT JOIN assets asset ON asset.id=refs.asset_id
 `, id, out.AssessmentVersion).Scan(&assetCount, &assetBytes)
	if err != nil {
		return assessment.Worksheet{}, mapError(err)
	}
	if assetCount > worksheetMaxAssets || assetBytes > worksheetMaxAssetBytes {
		return assessment.Worksheet{}, assessment.ErrWorksheetTooLarge
	}
	out.Questions = make([]assessment.LearnerQuestion, 0, count)
	keys := make([]int, 0, count)
	rows, err := tx.Query(ctx, `
 SELECT aq.question_id::text,aq.question_version,COALESCE(aq.section_id::text,''),aq.sort_order,aq.points::float8,
  v.question_type,v.text_content,p.question_code,COALESCE(v.image_asset_id::text,''),
  COALESCE(asset.public_url,''),v.image_alt,v.options_embedded_in_image,
  COALESCE(v.source_meta->>'passage',''),jsonb_build_object('learnerPresentation',v.source_meta->'learnerPresentation'),
  v.correct_option_index
 FROM assessment_version_questions aq
 JOIN published_question_revisions p ON (p.id,p.version)=(aq.question_id,aq.question_version)
 JOIN question_versions v ON (v.question_id,v.version)=(aq.question_id,aq.question_version)
 LEFT JOIN assets asset ON asset.id=v.image_asset_id AND asset.status='active' AND asset.mime_type IN ('image/jpeg','image/png','image/webp','image/gif') AND octet_length(asset.public_url)<=4096
  AND asset.object_key NOT LIKE 'question-drafts/figures/v1/%'
 WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2
 AND p.path_id=$3::uuid AND p.subject_id=$4::uuid
 AND (p.owner_type='platform' OR (p.owner_type='school' AND p.owner_id=$5::uuid)
  OR (p.owner_type='teacher' AND p.owner_id=$6::uuid))
 ORDER BY aq.sort_order,aq.question_id`, id, out.AssessmentVersion, pathID, subjectID, out.SchoolID, actor)
	if err != nil {
		return assessment.Worksheet{}, mapError(err)
	}
	for rows.Next() {
		var q assessment.LearnerQuestion
		var key *int
		var code string
		var presentation []byte
		if err = rows.Scan(&q.ID, &q.Version, &q.SectionID, &q.SortOrder, &q.Points, &q.Type, &q.Text, &code, &q.ImageAssetID, &q.ImageURL, &q.ImageAlt, &q.OptionsEmbeddedInImage, &q.Passage, &presentation, &key); err != nil {
			rows.Close()
			return assessment.Worksheet{}, err
		}
		q.PathCode = out.PathCode
		q.Text = question.LearnerStem(q.Text, code)
		q.LearnerPresentation, err = question.ParseLearnerPresentation(presentation)
		if err != nil {
			rows.Close()
			return assessment.Worksheet{}, assessment.ErrWorksheetUnsupported
		}
		if key == nil || (q.Type != "mcq" && q.Type != "true_false") || !printableAsset(q.ImageAssetID, q.ImageURL) ||
			!printableText(q.Text) || !printableText(q.Passage) ||
			(strings.TrimSpace(q.Text) == "" && q.ImageURL == "") || (q.OptionsEmbeddedInImage && q.ImageURL == "") {
			rows.Close()
			return assessment.Worksheet{}, assessment.ErrWorksheetUnsupported
		}
		q.Options = []assessment.LearnerOption{}
		out.Questions = append(out.Questions, q)
		keys = append(keys, *key)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return assessment.Worksheet{}, mapError(err)
	}
	if int64(len(out.Questions)) != count {
		return assessment.Worksheet{}, assessment.ErrConflict
	}
	if err = loadWorksheetOptions(ctx, tx, &out, keys, includeKey); err != nil {
		return assessment.Worksheet{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Worksheet{}, mapError(err)
	}
	return out, nil
}

func loadWorksheetOptions(ctx context.Context, tx pgx.Tx, out *assessment.Worksheet, keys []int, includeKey bool) error {
	index := make(map[string]int, len(out.Questions))
	for i, q := range out.Questions {
		index[q.ID] = i
	}
	rows, err := tx.Query(ctx, `
 SELECT o.question_id::text,o.version,o.option_index,o.option_text,COALESCE(o.asset_id::text,''),COALESCE(asset.public_url,'')
 FROM assessment_version_questions aq JOIN question_options o ON (o.question_id,o.version)=(aq.question_id,aq.question_version)
 LEFT JOIN assets asset ON asset.id=o.asset_id AND asset.status='active' AND asset.mime_type IN ('image/jpeg','image/png','image/webp','image/gif') AND octet_length(asset.public_url)<=4096
  AND asset.object_key NOT LIKE 'question-drafts/figures/v1/%'
 WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2 ORDER BY o.question_id,o.option_index`, out.AssessmentID, out.AssessmentVersion)
	if err != nil {
		return mapError(err)
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var version int
		var opt assessment.LearnerOption
		if err = rows.Scan(&id, &version, &opt.Index, &opt.Text, &opt.AssetID, &opt.ImageURL); err != nil {
			return err
		}
		i, ok := index[id]
		if !ok || out.Questions[i].Version != version {
			return assessment.ErrConflict
		}
		q := &out.Questions[i]
		if len(q.Options) >= worksheetMaxOptions || opt.Index != len(q.Options) || !printableAsset(opt.AssetID, opt.ImageURL) ||
			!printableText(opt.Text) || ((strings.TrimSpace(opt.Text) == "" || (q.LearnerPresentation != nil && q.LearnerPresentation.ShowOptionText != nil && !*q.LearnerPresentation.ShowOptionText)) && opt.ImageURL == "" && !q.OptionsEmbeddedInImage) {
			return assessment.ErrWorksheetUnsupported
		}
		q.Options = append(q.Options, opt)
	}
	if err = rows.Err(); err != nil {
		return mapError(err)
	}
	if includeKey {
		out.AnswerKey = make([]assessment.WorksheetAnswer, 0, len(out.Questions))
	}
	for i, q := range out.Questions {
		if len(q.Options) < 2 || keys[i] < 0 || keys[i] >= len(q.Options) {
			return assessment.ErrWorksheetUnsupported
		}
		if includeKey {
			out.AnswerKey = append(out.AnswerKey, assessment.WorksheetAnswer{QuestionID: q.ID, QuestionVersion: q.Version, CorrectOptionIndex: keys[i]})
		}
	}
	return nil
}
