package postgres

import (
	"context"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// attachPracticeFeedback reads only persisted option selections for the exact
// attempt/version/question snapshot. The caller must return the projection
// only to the owning student, as for all other attempt data.
func (r *Repository) attachPracticeFeedback(ctx context.Context, a *assessment.Attempt) error {
	indices := make(map[string]int, len(a.Answers))
	for i := range a.Answers {
		if a.Answers[i].SelectedOptionIndex != nil {
			indices[a.Answers[i].QuestionID] = i
		}
	}
	if len(indices) == 0 {
		return nil
	}
	rows, err := r.db.Query(ctx, `
        SELECT aa.question_id::text,aa.selected_option_index,
            CASE WHEN v.show_answers THEN qv.correct_option_index END,
            CASE WHEN v.show_explanations THEN qv.explanation ELSE '' END,
            CASE WHEN v.show_explanations THEN COALESCE(qv.video_url,'') ELSE '' END
        FROM assessment_answers aa
        JOIN assessment_attempt_questions($1::uuid,$2::uuid,$3) aq
          ON aq.question_id=aa.question_id AND aq.question_version=aa.question_version
        JOIN assessment_versions v ON v.assessment_id=aq.assessment_id AND v.version=aq.assessment_version
        JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version
        WHERE aa.attempt_id=$1::uuid AND aa.selected_option_index IS NOT NULL
          AND v.assessment_kind='normal' AND v.normal_mode='practice' AND v.practice_feedback_mode='after_answer'
    `, a.ID, a.AssessmentID, a.AssessmentVersion)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var selected int
		var f assessment.PracticeAnswerFeedback
		if err = rows.Scan(&id, &selected, &f.CorrectOptionIndex, &f.Explanation, &f.VideoURL); err != nil {
			return err
		}
		idx, ok := indices[id]
		if !ok || *a.Answers[idx].SelectedOptionIndex != selected {
			continue
		}
		a.Answers[idx].AnswerLocked = true
		if f.CorrectOptionIndex != nil {
			correct := *f.CorrectOptionIndex == selected
			f.IsCorrect = &correct
		}
		if f.IsCorrect != nil || f.Explanation != "" || f.VideoURL != "" {
			a.Answers[idx].Feedback = &f
		}
	}
	return rows.Err()
}
