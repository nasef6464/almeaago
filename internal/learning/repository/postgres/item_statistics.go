package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"regexp"
	"time"

	"github.com/jackc/pgx/v5"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

var cttUUID = regexp.MustCompile("^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$")

// ReadCTTShadow returns an internal-only raw diagnostic, never the HTTP wire
// shape or a learner decision. The admin service must apply ReleaseCTTDiagnostic.
// All reads share a bounded, read-only snapshot; no user identifier leaves
// this repository.
func (r *Repository) ReadCTTShadow(ctx context.Context, scope learning.CTTScope) (learning.CTTReport, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return learning.CTTReport{}, err
	}
	defer tx.Rollback(ctx)
	return readCTTShadow(ctx, tx, scope)
}

type cttCandidate struct {
	id                                string
	valid                             bool
	total, correct, wrong, unanswered int
	started, finalized                time.Time
}

func readCTTShadow(ctx context.Context, tx pgx.Tx, scope learning.CTTScope) (learning.CTTReport, error) {
	empty := learning.CTTReport{}
	evidenceHash := sha256.New()
	encoder := json.NewEncoder(evidenceHash)
	// Digest only the source facts that define this measurement; never expose
	// this private raw-evidence fingerprint on the admin HTTP response.
	revisionScope := scope
	revisionScope.DataRevision = ""
	if err := encoder.Encode(revisionScope); err != nil {
		return empty, err
	}
	validation := scope
	validation.DataRevision = "internal-validation-only"
	if validation.Validate() != nil || !cttUUID.MatchString(scope.AssessmentID) || !cttUUID.MatchString(scope.PathID) || !cttUUID.MatchString(scope.SubjectID) {
		return empty, learning.ErrInvalidCTT
	}
	// Narrow initial universe: published direct platform normal exam only;
	// reject staged/distributed quizzes, mutable/current question metadata and
	// school contexts. Strict mocks/unvisited sections require a separate design.
	formRows, err := tx.Query(ctx, `
		SELECT aq.question_id::text,aq.question_version,
		       qv.correct_option_index,
		       ARRAY(SELECT o.option_index FROM question_options o
		         WHERE o.question_id=aq.question_id AND o.version=aq.question_version ORDER BY o.option_index)
		FROM assessments a
		JOIN assessment_versions av ON av.assessment_id=a.id AND av.version=$2
		JOIN assessment_version_questions aq ON aq.assessment_id=av.assessment_id AND aq.assessment_version=av.version
		JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version
		WHERE a.id=$1::uuid AND av.path_id=$3::uuid AND av.subject_id=$4::uuid
		  AND a.owner_type='platform' AND a.school_draft_school_id IS NULL
		  AND av.assessment_kind='normal' AND av.normal_mode='exam' AND av.practice_feedback_mode='after_submission'
		  AND av.version_status IN ('published','superseded') AND av.published_at < $5
		  AND NOT EXISTS(SELECT 1 FROM prepared_quiz_distributions d WHERE d.assessment_id=a.id)
		ORDER BY aq.sort_order,aq.question_id LIMIT $6
	`, scope.AssessmentID, scope.AssessmentVersion, scope.PathID, scope.SubjectID, scope.Until, learning.CTTMaxItems+1)
	if err != nil {
		return empty, err
	}
	form := []learning.CTTFormItem{}
	for formRows.Next() {
		var item learning.CTTFormItem
		var correct *int
		if err = formRows.Scan(&item.QuestionID, &item.QuestionVersion, &correct, &item.OptionIndices); err != nil {
			formRows.Close()
			return empty, err
		}
		if correct == nil {
			formRows.Close()
			return empty, learning.ErrInvalidCTT
		}
		item.CorrectOption = *correct
		form = append(form, item)
	}
	err = formRows.Err()
	formRows.Close()
	if err != nil {
		return empty, err
	}
	if err := encoder.Encode(form); err != nil {
		return empty, err
	}
	if len(form) == 0 || len(form) > learning.CTTMaxItems {
		return empty, learning.ErrInvalidCTT
	}
	// Verify fixed form has only supported objectively scored item types.
	var unsupported bool
	err = tx.QueryRow(ctx, `SELECT EXISTS(
		SELECT 1 FROM assessment_version_questions aq
		JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version
		WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2
		AND qv.question_type NOT IN ('mcq','true_false')
	)`, scope.AssessmentID, scope.AssessmentVersion).Scan(&unsupported)
	if err != nil {
		return empty, err
	}
	if unsupported {
		return empty, learning.ErrInvalidCTT
	}

	// Only first direct submitted attempts are candidates. We count exclusions
	// explicitly; missing/late finalized results and per-attempt item overrides
	// cannot be mixed into the fixed-form cohort.
	candidateRows, err := tx.Query(ctx, `
		SELECT aa.id::text,aa.student_id::text,aa.started_at,aa.submitted_at,
		  r.total_questions,r.correct_answers,r.wrong_answers,r.unanswered,r.finalized_at,
		  EXISTS(SELECT 1 FROM assessment_attempt_question_overrides o WHERE o.attempt_id=aa.id)
		FROM assessment_attempts aa
		JOIN assessment_versions av ON av.assessment_id=aa.assessment_id AND av.version=aa.assessment_version
		LEFT JOIN assessment_results r ON r.attempt_id=aa.id AND r.assessment_id=aa.assessment_id
		       AND r.assessment_version=aa.assessment_version AND r.student_id=aa.student_id
		WHERE aa.assessment_id=$1::uuid AND aa.assessment_version=$2
		  AND aa.attempt_kind='prepared' AND aa.attempt_number=1 AND aa.status='submitted'
		  AND aa.assignment_id IS NULL AND aa.session_id IS NULL AND aa.placement_id IS NULL
		  AND aa.started_at >= av.published_at AND aa.submitted_at >= $3 AND aa.submitted_at < $4
		ORDER BY aa.submitted_at,aa.id LIMIT $5
	`, scope.AssessmentID, scope.AssessmentVersion, scope.From, scope.Until, learning.CTTMaxLearners+1)
	if err != nil {
		return empty, err
	}
	candidates := []cttCandidate{}
	seen := map[string]bool{}
	excluded, count := 0, 0
	for candidateRows.Next() {
		count++
		if count > learning.CTTMaxLearners {
			candidateRows.Close()
			return empty, learning.ErrCTTCohortLimit
		}
		var id, student string
		var total, correct, wrong, unanswered *int
		var started, submitted time.Time
		var finalized *time.Time
		var override bool
		err = candidateRows.Scan(&id, &student, &started, &submitted, &total, &correct, &wrong, &unanswered, &finalized, &override)
		if err != nil {
			candidateRows.Close()
			return empty, err
		}
		if seen[student] {
			candidateRows.Close()
			return empty, learning.ErrInvalidCTT
		}
		seen[student] = true
		if err := encoder.Encode([]any{id, student, started.UTC(), submitted.UTC(), total, correct, wrong, unanswered, finalized, override}); err != nil {
			candidateRows.Close()
			return empty, err
		}
		if override || total == nil || correct == nil || wrong == nil || unanswered == nil || finalized == nil || finalized.Before(submitted) || !finalized.Before(scope.Until) {
			excluded++
			continue
		}
		candidates = append(candidates, cttCandidate{id, true, *total, *correct, *wrong, *unanswered, started, *finalized})
	}
	err = candidateRows.Err()
	candidateRows.Close()
	if err != nil {
		return empty, err
	}
	if len(candidates) == 0 {
		scope.DataRevision = hex.EncodeToString(evidenceHash.Sum(nil))
		return learning.ComputeCTT(scope, form, nil, excluded)
	}
	ids := make([]string, 0, len(candidates))
	byAttempt := make(map[string]int, len(candidates))
	for i, candidate := range candidates {
		ids = append(ids, candidate.id)
		byAttempt[candidate.id] = i
	}
	formIndex := map[string]int{}
	for i, item := range form {
		formIndex[item.QuestionID] = i
	}
	vectors := make([][]learning.CTTAnswer, len(candidates))
	received := make([]int, len(candidates))
	for i := range vectors {
		vectors[i] = make([]learning.CTTAnswer, len(form))
	}
	// Exact served revision from the same function used at submission, then
	// attach only the persisted scored answer. A revision mismatch is invalid,
	// not a blank answer; absent answers and time-only records are blank.
	answerRows, err := tx.Query(ctx, `
		SELECT aa.id::text,aq.question_id::text,aq.question_version,
		       answer.question_version,answer.selected_option_index,answer.is_correct,
		       answer.scored_at,answer.text_answer
		FROM assessment_attempts aa
		CROSS JOIN LATERAL assessment_attempt_questions(aa.id,aa.assessment_id,aa.assessment_version) aq
		LEFT JOIN assessment_answers answer ON answer.attempt_id=aa.id AND answer.question_id=aq.question_id
		WHERE aa.id=ANY($1::uuid[])
		ORDER BY aa.id,aq.sort_order,aq.question_id
	`, ids)
	if err != nil {
		return empty, err
	}
	for answerRows.Next() {
		var id, question string
		var version int
		var answerVersion, selected *int
		var correct *bool
		var scoredAt *time.Time
		var textAnswer *string
		if err = answerRows.Scan(&id, &question, &version, &answerVersion, &selected, &correct, &scoredAt, &textAnswer); err != nil {
			answerRows.Close()
			return empty, err
		}
		if err := encoder.Encode([]any{id, question, version, answerVersion, selected, correct, scoredAt, textAnswer}); err != nil {
			answerRows.Close()
			return empty, err
		}
		learner, ok := byAttempt[id]
		index, itemOK := formIndex[question]
		if !ok || !itemOK {
			answerRows.Close()
			return empty, learning.ErrInvalidCTT
		}
		received[learner]++
		if version != form[index].QuestionVersion || (answerVersion != nil && *answerVersion != version) || textAnswer != nil {
			candidates[learner].valid = false
			continue
		}
		if selected == nil {
			if correct != nil && *correct {
				candidates[learner].valid = false
			}
			continue
		}
		if correct == nil || scoredAt == nil || scoredAt.Before(candidates[learner].started) || scoredAt.After(candidates[learner].finalized) {
			candidates[learner].valid = false
			continue
		}
		vectors[learner][index] = learning.CTTAnswer{SelectedOption: selected, ScoredCorrect: correct}
	}
	err = answerRows.Err()
	answerRows.Close()
	if err != nil {
		return empty, err
	}
	for i, candidate := range candidates {
		correct, wrong, unanswered := 0, 0, 0
		for _, answer := range vectors[i] {
			if answer.SelectedOption == nil {
				unanswered++
			} else if *answer.ScoredCorrect {
				correct++
			} else {
				wrong++
			}
		}
		if !candidate.valid || received[i] != len(form) || candidate.total != len(form) || candidate.correct != correct || candidate.wrong != wrong || candidate.unanswered != unanswered {
			// Nil vector is explicitly invalid, excluded by ComputeCTT.
			vectors[i] = nil
		}
	}
	scope.DataRevision = hex.EncodeToString(evidenceHash.Sum(nil))
	return learning.ComputeCTT(scope, form, vectors, excluded)
}
