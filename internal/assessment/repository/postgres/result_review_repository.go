package postgres

import (
	"context"
	"sort"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (r *Repository) ListResults(ctx context.Context, student string, page, limit int) (assessment.ResultPage, error) {
	rows, err := r.db.Query(ctx, `
		SELECT
			x.id::text,
			COALESCE(x.assessment_id::text,''),
			COALESCE(x.assessment_version,0),
 COALESCE(v.assessment_kind,'self'),
			COALESCE(v.title,'اختبار ذاتي'),
			x.attempt_number,
			z.score,
			z.total_questions,
			z.correct_answers,
			z.wrong_answers,
			z.unanswered,
			z.passed,
			z.time_spent_seconds,
			z.finalized_at,
			COALESCE(v.show_results_report,true),
			CASE WHEN x.assessment_id IS NULL THEN true ELSE COALESCE(v.allow_question_review,false) END
		FROM assessment_results z
		JOIN assessment_attempts x ON x.id=z.attempt_id
		LEFT JOIN assessment_versions v
		  ON v.assessment_id=x.assessment_id
		 AND v.version=x.assessment_version
		WHERE z.student_id=$1::uuid
		ORDER BY z.finalized_at DESC,z.attempt_id DESC
		LIMIT $2 OFFSET $3
	`, student, limit+1, (page-1)*limit)
	if err != nil {
		return assessment.ResultPage{}, err
	}
	defer rows.Close()

	out := assessment.ResultPage{Page: page, Limit: limit, Items: make([]assessment.ResultListItem, 0)}
	for rows.Next() {
		var x assessment.ResultListItem
		if err = rows.Scan(
			&x.AttemptID,
			&x.AssessmentID,
			&x.AssessmentVersion,
			&x.AssessmentKind,
			&x.Title,
			&x.AttemptNumber,
			&x.Score,
			&x.TotalQuestions,
			&x.CorrectAnswers,
			&x.WrongAnswers,
			&x.Unanswered,
			&x.Passed,
			&x.TimeSpentSeconds,
			&x.FinalizedAt,
			&x.ShowResultsReport,
			&x.AllowQuestionReview,
		); err != nil {
			return out, err
		}
		out.Items = append(out.Items, x)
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

// resultDetailHeader is the normal-attempt result header plus the version
// flags that drive analytics and question review.
type resultDetailHeader struct {
	Detail             assessment.ResultDetail
	Kind               assessment.Kind
	Mode               assessment.NormalMode
	RandomizeQuestions bool
	RandomizeOptions   bool
}

func (r *Repository) GetResultDetail(ctx context.Context, student, attemptID string) (assessment.ResultDetail, error) {
	isSelf, err := r.isSelfQuizAttempt(ctx, attemptID)
	if err != nil {
		return assessment.ResultDetail{}, err
	}
	if isSelf {
		return r.getSelfQuizResultDetail(ctx, student, attemptID)
	}

	header, err := r.loadResultDetailHeader(ctx, student, attemptID)
	if err != nil {
		return header.Detail, err
	}
	if err = r.loadResultAnalytics(ctx, student, attemptID, &header); err != nil {
		return header.Detail, err
	}
	if !header.Detail.AllowQuestionReview {
		return header.Detail, nil
	}

	questionIndex, err := r.loadResultReviewQuestions(ctx, student, attemptID, &header)
	if err != nil {
		return header.Detail, err
	}
	if err = r.loadResultReviewOptions(ctx, attemptID, &header, questionIndex); err != nil {
		return header.Detail, err
	}
	return header.Detail, nil
}

func (r *Repository) loadResultDetailHeader(ctx context.Context, student, attemptID string) (resultDetailHeader, error) {
	var header resultDetailHeader
	err := r.db.QueryRow(ctx, `
		SELECT
			z.attempt_id::text,
			z.score,
			z.total_questions,
			z.correct_answers,
			z.wrong_answers,
			z.unanswered,
			z.passed,
			z.time_spent_seconds,
			z.finalized_at,
			x.assessment_id::text,
			x.assessment_version,
			v.title,
			x.attempt_number,
			v.allow_question_review,
			v.show_answers,
			v.show_explanations,
			v.show_results_report,
			v.assessment_kind,
			COALESCE(v.normal_mode,''),
			v.randomize_questions,
			v.randomize_options
		FROM assessment_results z
		JOIN assessment_attempts x ON x.id=z.attempt_id
		JOIN assessment_versions v
		  ON v.assessment_id=x.assessment_id
		 AND v.version=x.assessment_version
		WHERE z.attempt_id=$1::uuid
		  AND z.student_id=$2::uuid
	`, attemptID, student).Scan(
		&header.Detail.Result.AttemptID,
		&header.Detail.Result.Score,
		&header.Detail.Result.TotalQuestions,
		&header.Detail.Result.CorrectAnswers,
		&header.Detail.Result.WrongAnswers,
		&header.Detail.Result.Unanswered,
		&header.Detail.Result.Passed,
		&header.Detail.Result.TimeSpentSeconds,
		&header.Detail.Result.FinalizedAt,
		&header.Detail.AssessmentID,
		&header.Detail.AssessmentVersion,
		&header.Detail.Title,
		&header.Detail.AttemptNumber,
		&header.Detail.AllowQuestionReview,
		&header.Detail.ShowAnswers,
		&header.Detail.ShowExplanations,
		&header.Detail.ShowResultsReport,
		&header.Kind,
		&header.Mode,
		&header.RandomizeQuestions,
		&header.RandomizeOptions,
	)
	if err != nil {
		return header, mapError(err)
	}
	header.Detail.AssessmentKind = string(header.Kind)
	return header, nil
}

func (r *Repository) loadResultAnalytics(ctx context.Context, student, attemptID string, header *resultDetailHeader) error {
	out := &header.Detail
	if !out.ShowResultsReport {
		return nil
	}
	if header.Kind == assessment.KindNormal && header.Mode == assessment.ModePractice {
		out.AnalysisMode = "bank"
	}
	var err error
	out.SkillAnalysis, err = r.resultSkillAnalysis(ctx, student, attemptID, out.Result.TotalQuestions)
	if err != nil {
		return err
	}
	out.SubjectResults, err = r.resultSubjectBreakdown(ctx, student, attemptID, publishedResultSubjectEvidence)
	if err != nil {
		return err
	}
	if header.Kind == assessment.KindMock {
		out.SectionResults, err = r.resultSectionBreakdown(ctx, student, out.Result)
		if err != nil {
			return err
		}
	}
	return nil
}

func (r *Repository) loadResultReviewQuestions(ctx context.Context, student, attemptID string, header *resultDetailHeader) (map[string]int, error) {
	out := &header.Detail
	rows, err := r.db.Query(ctx, `
		SELECT
			aq.question_id::text,
			aq.question_version,
			COALESCE(aq.section_id::text,''),
			aq.sort_order,
			aq.points,
			qv.question_type,
			qv.text_content,
 q.question_code,
			COALESCE(qv.image_asset_id::text,''),
			COALESCE(a.public_url,''),
			qv.image_alt,
			qv.options_embedded_in_image,
			COALESCE(qv.video_url,''),
			COALESCE(qv.source_meta->>'passage',''),
			COALESCE(qv.difficulty,''),
			jsonb_build_object('learnerPresentation',qv.source_meta->'learnerPresentation'),
			aa.selected_option_index,
			COALESCE(aa.is_correct,false),
			COALESCE(aa.marked_for_review,false),
			COALESCE(aa.time_spent_seconds,0),
			qv.correct_option_index,
			qv.explanation,
			qv.hint,
			qv.solving_strategy,
			COALESCE(path.code,''),
			COALESCE(rc.saved_for_review,false),
			rc.id IS NOT NULL
		FROM assessment_attempt_questions($3::uuid,$1::uuid,$2) aq
 JOIN questions q ON q.id=aq.question_id
		JOIN assessment_versions v
		  ON v.assessment_id=aq.assessment_id AND v.version=aq.assessment_version
		LEFT JOIN assessment_sections sec
		  ON sec.id=aq.section_id AND sec.assessment_id=aq.assessment_id AND sec.assessment_version=aq.assessment_version
		JOIN question_versions qv
		  ON qv.question_id=aq.question_id
		 AND qv.version=aq.question_version
		LEFT JOIN assets a
		  ON a.id=qv.image_asset_id
		LEFT JOIN paths path ON path.id=v.path_id
		LEFT JOIN review_cards rc ON rc.student_id=$5::uuid AND rc.question_id=aq.question_id
		LEFT JOIN assessment_answers aa
		  ON aa.attempt_id=$3::uuid
		 AND aa.question_id=aq.question_id
		 AND aa.question_version=aq.question_version
		ORDER BY
			CASE WHEN v.assessment_kind='mock' THEN sec.sort_order ELSE 0 END NULLS LAST,
			CASE WHEN v.assessment_kind='mock' THEN sec.id ELSE NULL END,
			CASE WHEN $4
				THEN md5($3||aq.question_id::text)
				ELSE lpad(aq.sort_order::text,12,'0')
			END,
			aq.question_id
	`, out.AssessmentID, out.AssessmentVersion, attemptID, header.RandomizeQuestions, student)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	questionIndex := make(map[string]int)
	for rows.Next() {
		q, err := scanReviewQuestion(rows, out.ShowAnswers, out.ShowExplanations)
		if err != nil {
			return nil, err
		}
		questionIndex[q.QuestionID] = len(out.Questions)
		out.Questions = append(out.Questions, q)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	// Close explicitly before the caller opens optionRows so the next query
	// does not depend on a deferred close to release the connection.
	rows.Close()
	return questionIndex, nil
}

func scanReviewQuestion(rows pgx.Rows, showAnswers, showExplanations bool) (assessment.ReviewQuestion, error) {
	var q assessment.ReviewQuestion
	var canonicalCorrect *int
	var presentation []byte
	var code string
	var explanation, hint, solvingStrategy string
	if err := rows.Scan(
		&q.QuestionID,
		&q.QuestionVersion,
		&q.SectionID,
		&q.SortOrder,
		&q.Points,
		&q.Type,
		&q.Text,
		&code,
		&q.ImageAssetID,
		&q.ImageURL,
		&q.ImageAlt,
		&q.OptionsEmbeddedInImage,
		&q.VideoURL,
		&q.Passage,
		&q.Difficulty,
		&presentation,
		&q.SelectedOptionIndex,
		&q.Correct,
		&q.MarkedForReview,
		&q.TimeSpentSeconds,
		&canonicalCorrect,
		&explanation,
		&hint,
		&solvingStrategy,
		&q.PathCode,
		&q.SavedForReview,
		&q.CanSaveForReview,
	); err != nil {
		return assessment.ReviewQuestion{}, err
	}
	q.Text = question.LearnerStem(q.Text, code)
	q.LearnerPresentation = learnerPresentation(presentation)
	q.Answered = q.SelectedOptionIndex != nil
	applyReviewPolicy(
		&q,
		canonicalCorrect,
		explanation,
		hint,
		solvingStrategy,
		showAnswers,
		showExplanations,
	)
	return q, nil
}

func (r *Repository) loadResultReviewOptions(ctx context.Context, attemptID string, header *resultDetailHeader, questionIndex map[string]int) error {
	out := &header.Detail
	optionRows, err := r.db.Query(ctx, `
		SELECT
			qo.question_id::text,
			qo.option_index,
			qo.option_text,
			COALESCE(qo.asset_id::text,'')
		FROM assessment_attempt_questions($4::uuid,$1::uuid,$2) aq
		JOIN question_options qo
		  ON qo.question_id=aq.question_id
		 AND qo.version=aq.question_version
		JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version
		ORDER BY
			CASE WHEN $3 AND NOT qv.options_embedded_in_image
				THEN md5($4||qo.option_index::text)
				ELSE lpad(qo.option_index::text,12,'0')
			END,
			qo.question_id,
			qo.option_index
	`, out.AssessmentID, out.AssessmentVersion, header.RandomizeOptions, attemptID)
	if err != nil {
		return err
	}
	defer optionRows.Close()

	for optionRows.Next() {
		var questionID string
		var option assessment.LearnerOption
		if err = optionRows.Scan(&questionID, &option.Index, &option.Text, &option.AssetID); err != nil {
			return err
		}
		index, ok := questionIndex[questionID]
		if !ok {
			continue
		}
		out.Questions[index].Options = append(out.Questions[index].Options, option)
	}
	if err = optionRows.Err(); err != nil {
		return err
	}
	for i := range out.Questions {
		q := &out.Questions[i]
		if learnerQuestionHasImage(q.ImageAssetID, q.ImageURL, q.Text) {
			sort.Slice(q.Options, func(i, j int) bool { return q.Options[i].Index < q.Options[j].Index })
		}
	}
	return nil
}

func applyReviewPolicy(
	q *assessment.ReviewQuestion,
	canonicalCorrect *int,
	explanation string,
	hint string,
	solvingStrategy string,
	showAnswers bool,
	showExplanations bool,
) {
	if showAnswers {
		q.CorrectOptionIndex = canonicalCorrect
	}
	if showExplanations {
		q.Explanation = explanation
		q.Hint = hint
		q.SolvingStrategy = solvingStrategy
	} else {
		q.VideoURL = ""
	}
}
