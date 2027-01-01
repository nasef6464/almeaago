package postgres

import (
	"context"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// Preview only includes named banks visible for tests, in the exact selected
// subject/path. A bank is not an authorization grant.
func (r *Repository) ValidateATAPreviewBank(ctx context.Context, path, subject, bank string) (bool, error) {
	var valid bool
	err := r.db.QueryRow(ctx, selfQuizVisibleScope+`SELECT EXISTS(
 SELECT 1 FROM question_collections c JOIN visible_subjects vs ON vs.id=c.subject_id AND vs.path_id=c.path_id
 WHERE c.id=$1::uuid AND c.path_id=$2::uuid AND c.subject_id=$3::uuid AND NOT c.is_archived AND c.show_exams)`, bank, path, subject).Scan(&valid)
	return valid, mapError(err)
}

// Reuse the canonical published/scorable learner pin query, then narrow it for
// staff proposal: current approved platform questions only, exact explicit
// taxonomy, selected skill, optional visible bank, and canonical no-passage
// field. Passage groups have no verified complete membership and are excluded.
func (r *Repository) ListATAPreviewCandidates(ctx context.Context, path, subject, bank string, skills []string, limit int) ([]assessment.EligibleSelfQuizQuestion, error) {
	if limit < 1 || limit > 501 || len(skills) < 1 || len(skills) > 20 || path == "" || subject == "" {
		return nil, assessment.ErrInvalidInput
	}
	query := selfQuizEligibleCTE + `, sampled AS (
 SELECT e.* FROM eligible e
 WHERE e.is_current AND e.explicit_path_id=e.path_id AND e.explicit_subject_id=e.subject_id
 AND EXISTS (SELECT 1 FROM published_question_skills l JOIN skills s ON s.id=l.skill_id AND s.status='active'
   WHERE l.question_id=e.id AND l.skill_id=ANY($5::uuid[]))
 AND EXISTS (SELECT 1 FROM question_options o WHERE o.question_id=e.id AND o.version=e.version AND o.option_index<>e.correct_option_index)
 AND jsonb_typeof(e.source_meta)='object'
 AND (NOT (e.source_meta ? 'passage') OR (jsonb_typeof(e.source_meta->'passage')='string' AND btrim(e.source_meta->>'passage')=''))
 AND ($6='' OR EXISTS (
   SELECT 1 FROM published_question_collection_members m JOIN question_collections c ON c.id=m.collection_id
   WHERE m.question_id=e.id AND c.id=NULLIF($6,'')::uuid
   AND c.path_id=e.path_id AND c.subject_id=e.subject_id AND NOT c.is_archived AND c.show_exams
 ))
 ORDER BY e.id LIMIT $7
)` + selfQuizCandidateSelect
	return r.readEligibleQuestionPins(ctx, query, path, subject, "all", "", skills, bank, limit)
}
