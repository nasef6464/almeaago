package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewardsoutbox "github.com/nasef6464/almeaago/internal/rewards/outbox"
)

type AuditWriter interface {
	WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error
}

type Repository struct {
	db    *pgxpool.Pool
	audit AuditWriter
}

func New(db *pgxpool.Pool, audit ...AuditWriter) *Repository {
	var writer AuditWriter
	if len(audit) > 0 {
		writer = audit[0]
	}
	return &Repository{db: db, audit: writer}
}

func (r *Repository) writeAuditTx(ctx context.Context, tx pgx.Tx, event operations.AuditEvent) error {
	if r.audit == nil {
		return nil
	}
	return r.audit.WriteTx(ctx, tx, event)
}

func (r *Repository) ApplyAssessmentEvidence(ctx context.Context, event learning.SubmissionEvidence) (learning.ApplyResult, error) {
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return learning.ApplyResult{}, err
	}
	defer tx.Rollback(ctx)

	if err = lockStudentEvidenceTx(ctx, tx, event.StudentID); err != nil {
		return learning.ApplyResult{}, err
	}

	affected, inserted, err := applyAssessmentQuestionsTx(ctx, tx, event)
	if err != nil {
		return learning.ApplyResult{}, err
	}
	if inserted == 0 {
		if err = tx.Commit(ctx); err != nil {
			return learning.ApplyResult{}, err
		}
		return learning.ApplyResult{}, nil
	}

	transitions, err := applyAssessmentMasteryTx(ctx, tx, event, affected)
	if err != nil {
		return learning.ApplyResult{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return learning.ApplyResult{}, err
	}
	return learning.ApplyResult{
		InsertedEvidence:    inserted,
		AffectedSkills:      len(affected),
		MasteredTransitions: transitions,
	}, nil
}

// applyAssessmentQuestionsTx writes each question's evidence and review card in
// event order. Evidence replayed on conflict is skipped without touching its card.
func applyAssessmentQuestionsTx(ctx context.Context, tx pgx.Tx, event learning.SubmissionEvidence) (map[string]struct{}, int, error) {
	affected := map[string]struct{}{}
	inserted := 0
	for _, outcome := range event.Questions {
		pathID, subjectID := outcome.PathID, outcome.SubjectID
		// Older single-subject event producers carry their scope on the envelope.
		if pathID == "" && subjectID == "" {
			pathID, subjectID = event.PathID, event.SubjectID
		}
		evidenceID, ok, err := insertAssessmentEvidenceTx(ctx, tx, event, outcome, pathID, subjectID)
		if err != nil {
			return nil, 0, err
		}
		if !ok {
			continue
		}
		inserted++

		skillIDs := uniqueStrings(outcome.SkillIDs)
		if err = insertAssessmentEvidenceSkillsTx(ctx, tx, evidenceID, skillIDs); err != nil {
			return nil, 0, err
		}
		for _, skillID := range skillIDs {
			affected[skillID] = struct{}{}
		}
		if err = upsertAssessmentReviewCardTx(ctx, tx, event, outcome, pathID, subjectID, evidenceID, skillIDs); err != nil {
			return nil, 0, err
		}
	}
	return affected, inserted, nil
}

// insertAssessmentEvidenceTx records one question's evidence and reports false
// when the idempotency conflict already stored the same answer.
func insertAssessmentEvidenceTx(
	ctx context.Context,
	tx pgx.Tx,
	event learning.SubmissionEvidence,
	outcome learning.QuestionEvidence,
	pathID, subjectID string,
) (string, bool, error) {
	var evidenceID string
	var err error
	if event.SourceKind == "self" {
		err = tx.QueryRow(ctx, `
				INSERT INTO mastery_evidence(student_id,evidence_type,source_attempt_id,self_attempt_id,self_attempt_kind,question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at)
				VALUES($1::uuid,$2,$3::uuid,$3::uuid,'self',$4::uuid,$5,$6::uuid,$7::uuid,$8,$9,$10)
				ON CONFLICT(evidence_type,source_attempt_id,question_id) DO NOTHING RETURNING id::text
			`, event.StudentID, event.EvidenceType, event.AttemptID, outcome.QuestionID, outcome.QuestionVersion, pathID, subjectID, outcome.Answered, outcome.Correct, event.OccurredAt).Scan(&evidenceID)
	} else {
		err = tx.QueryRow(ctx, `
			INSERT INTO mastery_evidence(
				student_id,evidence_type,source_attempt_id,assessment_id,assessment_version,
				question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at
			) VALUES(
				$1::uuid,'assessment',$2::uuid,$3::uuid,$4,$5::uuid,$6,$7::uuid,$8::uuid,$9,$10,$11
			)
			ON CONFLICT(evidence_type,source_attempt_id,question_id) DO NOTHING
			RETURNING id::text
		`, event.StudentID, event.AttemptID, event.AssessmentID, event.AssessmentVersion,
			outcome.QuestionID, outcome.QuestionVersion, pathID, subjectID,
			outcome.Answered, outcome.Correct, event.OccurredAt).Scan(&evidenceID)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return evidenceID, true, nil
}

func insertAssessmentEvidenceSkillsTx(ctx context.Context, tx pgx.Tx, evidenceID string, skillIDs []string) error {
	for _, skillID := range skillIDs {
		if _, err := tx.Exec(ctx, `
				INSERT INTO mastery_evidence_skills(evidence_id,skill_id)
				VALUES($1::uuid,$2::uuid)
				ON CONFLICT DO NOTHING
			`, evidenceID, skillID); err != nil {
			return err
		}
	}
	return nil
}

// upsertAssessmentReviewCardTx applies the assessment-derived SM2 schedule,
// records the card, and replaces its skill links.
func upsertAssessmentReviewCardTx(
	ctx context.Context,
	tx pgx.Tx,
	event learning.SubmissionEvidence,
	outcome learning.QuestionEvidence,
	pathID, subjectID, evidenceID string,
	skillIDs []string,
) error {
	quality := 2
	if !outcome.Answered {
		quality = 1
	} else if outcome.Correct {
		quality = 4
	}
	schedule := learning.SM2(
		learning.SM2Card{EaseFactor: 2.5, Interval: 1, Repetitions: 0},
		quality,
		event.OccurredAt,
	)
	reviewType := "error_recovery"
	if outcome.Correct {
		reviewType = "mastery_review"
	}
	primarySkill := ""
	if len(skillIDs) > 0 {
		primarySkill = skillIDs[0]
	}
	var cardID string
	err := tx.QueryRow(ctx, `
			INSERT INTO review_cards(
				student_id,question_id,question_version,path_id,subject_id,primary_skill_id,
				review_type,has_mistake,ease_factor,interval_days,repetitions,next_review_at,
				last_quality,last_evidence_id
			) VALUES(
				$1::uuid,$2::uuid,$3,$4::uuid,$5::uuid,NULLIF($6,'')::uuid,
				$7,$8,$9,$10,$11,$12,$13,$14::uuid
			)
			ON CONFLICT(student_id,question_id) DO UPDATE SET
				question_version=EXCLUDED.question_version,
				path_id=EXCLUDED.path_id,
				subject_id=EXCLUDED.subject_id,
				primary_skill_id=COALESCE(EXCLUDED.primary_skill_id,review_cards.primary_skill_id),
				review_type=EXCLUDED.review_type,
				has_mistake=review_cards.has_mistake OR EXCLUDED.has_mistake,
				ease_factor=EXCLUDED.ease_factor,
				interval_days=EXCLUDED.interval_days,
				repetitions=EXCLUDED.repetitions,
				next_review_at=EXCLUDED.next_review_at,
				last_quality=EXCLUDED.last_quality,
				last_evidence_id=EXCLUDED.last_evidence_id,
				updated_at=now()
			RETURNING id::text
		`, event.StudentID, outcome.QuestionID, outcome.QuestionVersion, pathID, subjectID,
		primarySkill, reviewType, !outcome.Correct, schedule.EaseFactor, schedule.Interval,
		schedule.Repetitions, schedule.NextReview, quality, evidenceID).Scan(&cardID)
	if err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `DELETE FROM review_card_skills WHERE review_card_id=$1::uuid`, cardID); err != nil {
		return err
	}
	for _, skillID := range skillIDs {
		if _, err = tx.Exec(ctx, `
				INSERT INTO review_card_skills(review_card_id,skill_id)
				VALUES($1::uuid,$2::uuid)
				ON CONFLICT DO NOTHING
			`, cardID, skillID); err != nil {
			return err
		}
	}
	return nil
}

// applyAssessmentMasteryTx recomputes affected skill progress and enqueues a
// rewards event for each newly mastered skill.
func applyAssessmentMasteryTx(
	ctx context.Context,
	tx pgx.Tx,
	event learning.SubmissionEvidence,
	affected map[string]struct{},
) ([]learning.SkillTransition, error) {
	if len(affected) == 0 {
		return nil, nil
	}
	skillIDs := make([]string, 0, len(affected))
	for skillID := range affected {
		skillIDs = append(skillIDs, skillID)
	}
	aggregates, err := aggregateSkillMasteryTx(ctx, tx, event.StudentID, skillIDs)
	if err != nil {
		return nil, err
	}
	var transitions []learning.SkillTransition
	for _, item := range aggregates {
		prevStatus := priorSkillStatusTx(ctx, tx, event.StudentID, item)
		newStatus := learning.SkillStatusFor(item.mastery, item.evidenceCount, item.distinctQuestions, item.last, time.Now().UTC())
		if err = upsertAssessmentSkillProgressTx(ctx, tx, event, item, newStatus); err != nil {
			return nil, err
		}
		if prevStatus != "mastered" && newStatus == "mastered" {
			if err = enqueueSkillMasteryChangedTx(ctx, tx, event, item, prevStatus, newStatus); err != nil {
				return nil, err
			}
			transitions = append(transitions, learning.SkillTransition{
				PathID:         item.pathID,
				SubjectID:      item.subjectID,
				SkillID:        item.skillID,
				PreviousStatus: prevStatus,
				NewStatus:      newStatus,
			})
		}
	}
	return transitions, nil
}

// priorSkillStatusTx returns the stored status, or "" when the skill has no
// progress row yet. A missing row is expected and must not fail the write.
func priorSkillStatusTx(ctx context.Context, tx pgx.Tx, studentID string, item skillMasteryAggregate) string {
	var prevStatus string
	_ = tx.QueryRow(ctx, `
				SELECT status FROM skill_progress
				WHERE student_id=$1::uuid AND path_id=$2::uuid AND subject_id=$3::uuid AND skill_id=$4::uuid
			`, studentID, item.pathID, item.subjectID, item.skillID).Scan(&prevStatus)
	return prevStatus
}

// upsertAssessmentSkillProgressTx stores the aggregate-derived progress and
// stamps the assessment attempt as its last source attempt.
func upsertAssessmentSkillProgressTx(ctx context.Context, tx pgx.Tx, event learning.SubmissionEvidence, item skillMasteryAggregate, newStatus string) error {
	_, err := tx.Exec(ctx, `
				INSERT INTO skill_progress(
					student_id,path_id,subject_id,skill_id,mastery,status,attempts,evidence_count,
					last_attempt_id,last_evidence_at,recommended_action
				) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8,$9::uuid,$10,$11)
				ON CONFLICT(student_id,path_id,subject_id,skill_id) DO UPDATE SET
					mastery=EXCLUDED.mastery,status=EXCLUDED.status,attempts=EXCLUDED.attempts,
					evidence_count=EXCLUDED.evidence_count,last_attempt_id=EXCLUDED.last_attempt_id,
					last_evidence_at=EXCLUDED.last_evidence_at,recommended_action=EXCLUDED.recommended_action,
					updated_at=now()
			`, event.StudentID, item.pathID, item.subjectID, item.skillID, item.mastery,
		newStatus, item.attempts, item.evidenceCount,
		event.AttemptID, item.last, learning.RecommendedAction(item.mastery, item.attempts))
	return err
}

// enqueueSkillMasteryChangedTx records the mastery transition in the rewards
// outbox inside the same transaction as the progress update.
func enqueueSkillMasteryChangedTx(ctx context.Context, tx pgx.Tx, event learning.SubmissionEvidence, item skillMasteryAggregate, prevStatus, newStatus string) error {
	return rewardsoutbox.EnqueueTx(ctx, tx, rewardsoutbox.Event{
		EventID:     "skill:" + event.StudentID + ":" + item.skillID,
		EventType:   "SkillMasteryChanged",
		SubjectType: "student",
		SubjectID:   event.StudentID,
		Payload: map[string]any{
			"userId":         event.StudentID,
			"eventType":      "SkillMasteryChanged",
			"eventId":        "skill:" + event.StudentID + ":" + item.skillID,
			"previousStatus": prevStatus,
			"newStatus":      newStatus,
			"metadata": map[string]any{
				"skillId":   item.skillID,
				"attemptId": event.AttemptID,
			},
		},
	})
}

func (r *Repository) ListSkillProgress(ctx context.Context, student, pathID, subjectID string, page, limit int) (learning.SkillProgressPage, error) {
	return listSkillProgress(ctx, r.db, student, pathID, subjectID, page, limit)
}

// ReadinessSnapshot returns measured rows and the full current active skill
// universe in scope (including unmeasured skills) from one MVCC snapshot.
// Numerator rows and denominator use the same active taxonomy predicate, so
// progress on a since-deactivated skill cannot satisfy coverage for a
// different active skill. The historical progress row itself is preserved.
func (r *Repository) ReadinessSnapshot(ctx context.Context, student, pathID, subjectID string, limit int, asOf time.Time) (learning.SkillProgressPage, int, error) {
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return learning.SkillProgressPage{}, 0, err
	}
	defer tx.Rollback(ctx)
	page, err := listCurrentActiveSkillProgress(ctx, tx, student, pathID, subjectID, 1, limit)
	if err != nil {
		return learning.SkillProgressPage{}, 0, err
	}
	page.Items, err = skillProgressAsOf(ctx, tx, student, pathID, subjectID, page.Items, asOf)
	if err != nil {
		return learning.SkillProgressPage{}, 0, err
	}
	total, err := countSkillsInScope(ctx, tx, pathID, subjectID)
	if err != nil {
		return learning.SkillProgressPage{}, 0, err
	}
	return page, total, nil
}

// countSkillsInScope is the readiness denominator: every current active
// skill in the path (and subject, when given), measured or not. A skill is
// current only while its subject, path, level (when present), and parent
// main skill (when present) are also active — the same predicate used for
// readiness numerator rows in listCurrentActiveSkillProgress.
func countSkillsInScope(ctx context.Context, q coverageQueryer, pathID, subjectID string) (int, error) {
	args := []any{pathID}
	subjectFilter := ""
	if strings.TrimSpace(subjectID) != "" {
		args = append(args, subjectID)
		subjectFilter = fmt.Sprintf(" AND s.subject_id=$%d::uuid", len(args))
	}
	rows, err := q.Query(ctx, `
		SELECT count(*)::int
		FROM skills s
		JOIN subjects sub ON sub.id=s.subject_id AND sub.status='active'
		JOIN paths p ON p.id=sub.path_id AND p.status='active'
		LEFT JOIN levels l ON l.id=sub.level_id AND l.path_id=sub.path_id
		LEFT JOIN skills parent ON parent.id=s.parent_skill_id
		WHERE sub.path_id=$1::uuid AND s.status='active'
		  AND (sub.level_id IS NULL OR l.status='active')
		  AND (s.parent_skill_id IS NULL OR
		       (parent.status='active' AND parent.kind='main' AND parent.subject_id=s.subject_id))`+subjectFilter, args...)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	total := 0
	if rows.Next() {
		if err = rows.Scan(&total); err != nil {
			return 0, err
		}
	}
	return total, rows.Err()
}

// listCurrentActiveSkillProgress is the readiness numerator: only progress
// rows whose skill is in the same current active universe counted by
// countSkillsInScope. General progress history remains available through
// listSkillProgress; deactivation filters the current decision, not history.
// Readiness needs no skill/topic presentation fields, so this query avoids
// the foundation-topic lateral join used by the progress list.
func listCurrentActiveSkillProgress(ctx context.Context, q coverageQueryer, student, pathID, subjectID string, page, limit int) (learning.SkillProgressPage, error) {
	args := []any{student, pathID, limit + 1, (page - 1) * limit}
	subjectFilter := ""
	if strings.TrimSpace(subjectID) != "" {
		args = append(args, subjectID)
		subjectFilter = fmt.Sprintf(" AND sp.subject_id=$%d::uuid", len(args))
	}
	rows, err := q.Query(ctx, `
		SELECT sp.path_id::text,sp.subject_id::text,sp.skill_id::text,sp.mastery::float8,sp.status,
		       sp.attempts,sp.evidence_count,COALESCE(sp.last_evidence_at,sp.created_at),sp.recommended_action
		FROM skill_progress sp
		JOIN skills s ON s.id=sp.skill_id AND s.subject_id=sp.subject_id AND s.status='active'
		JOIN subjects sub ON sub.id=sp.subject_id AND sub.path_id=sp.path_id AND sub.status='active'
		JOIN paths p ON p.id=sp.path_id AND p.status='active'
		LEFT JOIN levels l ON l.id=sub.level_id AND l.path_id=sub.path_id
		LEFT JOIN skills parent ON parent.id=s.parent_skill_id
		WHERE sp.student_id=$1::uuid AND sp.path_id=$2::uuid`+subjectFilter+`
		  AND (sub.level_id IS NULL OR l.status='active')
		  AND (s.parent_skill_id IS NULL OR
		       (parent.status='active' AND parent.kind='main' AND parent.subject_id=s.subject_id))
		ORDER BY sp.mastery ASC,sp.last_evidence_at DESC NULLS LAST,sp.skill_id
		LIMIT $3 OFFSET $4
	`, args...)
	if err != nil {
		return learning.SkillProgressPage{}, err
	}
	defer rows.Close()
	out := learning.SkillProgressPage{Page: page, Limit: limit}
	for rows.Next() {
		var item learning.SkillProgress
		if err = rows.Scan(
			&item.PathID, &item.SubjectID, &item.SkillID, &item.Mastery, &item.Status,
			&item.Attempts, &item.EvidenceCount, &item.LastEvidenceAt, &item.RecommendedAction,
		); err != nil {
			return out, err
		}
		item.Status = learning.EffectiveSkillStatus(item.Status, item.EvidenceCount, item.LastEvidenceAt, time.Now().UTC())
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

func listSkillProgress(ctx context.Context, q coverageQueryer, student, pathID, subjectID string, page, limit int) (learning.SkillProgressPage, error) {
	args := []any{student, pathID, limit + 1, (page - 1) * limit}
	subjectFilter := ""
	if strings.TrimSpace(subjectID) != "" {
		args = append(args, subjectID)
		subjectFilter = fmt.Sprintf(" AND subject_id=$%d::uuid", len(args))
	}
	rows, err := q.Query(ctx, `
		SELECT sp.path_id::text,sp.subject_id::text,sp.skill_id::text,sp.mastery::float8,sp.status,
		       sp.attempts,sp.evidence_count,COALESCE(sp.last_evidence_at,sp.created_at),sp.recommended_action,
		       COALESCE(s.name,''),COALESCE(t.id::text,''),COALESCE(t.title,'')
		FROM skill_progress sp
		LEFT JOIN skills s ON s.id=sp.skill_id AND s.subject_id=sp.subject_id
		LEFT JOIN LATERAL (
			SELECT ft.id,ft.title FROM foundation_topics ft
			JOIN subjects subj ON subj.id=ft.subject_id AND subj.path_id=ft.path_id AND subj.status='active'
			JOIN paths pp ON pp.id=ft.path_id AND pp.status='active'
			LEFT JOIN topic_skill_links link ON link.topic_id=ft.id AND link.skill_id=s.id
			WHERE ft.path_id=sp.path_id AND ft.subject_id=sp.subject_id
			  AND ft.status='active' AND ft.is_visible=true
			  AND COALESCE(pp.presentation->>'isVisible','true') <> 'false'
			  AND COALESCE(subj.presentation->>'isVisible','true') <> 'false'
			  AND (ft.parent_topic_id IS NULL OR EXISTS (
			    SELECT 1 FROM foundation_topics parent WHERE parent.id=ft.parent_topic_id
			      AND parent.parent_topic_id IS NULL AND parent.path_id=ft.path_id AND parent.subject_id=ft.subject_id
			      AND parent.status='active' AND parent.is_visible=true))
			  AND (link.skill_id IS NOT NULL OR (
			    ft.code='top_'||regexp_replace(s.code,'^(sub|main)_([a-z]+)_','\2_\1_')
			    AND NOT EXISTS (SELECT 1 FROM topic_skill_links other WHERE other.skill_id=s.id OR other.topic_id=ft.id)))
			ORDER BY CASE link.relation_type WHEN 'primary' THEN 0 WHEN 'secondary' THEN 1 ELSE 2 END,
			         ft.sort_order,ft.id LIMIT 1
		) t ON true
		WHERE sp.student_id=$1::uuid AND sp.path_id=$2::uuid`+strings.ReplaceAll(subjectFilter, "subject_id=", "sp.subject_id=")+`
		ORDER BY sp.mastery ASC,sp.last_evidence_at DESC NULLS LAST,sp.skill_id
		LIMIT $3 OFFSET $4
	`, args...)
	if err != nil {
		return learning.SkillProgressPage{}, err
	}
	defer rows.Close()
	out := learning.SkillProgressPage{Page: page, Limit: limit}
	for rows.Next() {
		var item learning.SkillProgress
		if err = rows.Scan(
			&item.PathID, &item.SubjectID, &item.SkillID, &item.Mastery, &item.Status,
			&item.Attempts, &item.EvidenceCount, &item.LastEvidenceAt, &item.RecommendedAction,
			&item.SkillTitle, &item.TopicID, &item.TopicTitle,
		); err != nil {
			return out, err
		}
		item.Status = learning.EffectiveSkillStatus(item.Status, item.EvidenceCount, item.LastEvidenceAt, time.Now().UTC())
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

func (r *Repository) ListReviewCards(ctx context.Context, student string, tab learning.ReviewTab, pathID, subjectID string, page, limit int) ([]learning.ReviewCard, bool, error) {
	args := []any{student, pathID, limit + 1, (page - 1) * limit}
	filter := " AND (saved_for_review=true OR has_mistake=true OR review_type='error_recovery')"
	if tab == learning.ReviewSaved {
		filter = " AND saved_for_review=true"
	} else if tab == learning.ReviewMistakes {
		filter = " AND (has_mistake=true OR review_type='error_recovery')"
	}
	if strings.TrimSpace(subjectID) != "" {
		args = append(args, subjectID)
		filter += fmt.Sprintf(" AND subject_id=$%d::uuid", len(args))
	}
	rows, err := r.db.Query(ctx, `
		SELECT id::text,question_id::text,question_version,path_id::text,subject_id::text,
		       COALESCE((SELECT code FROM paths WHERE id=review_cards.path_id),''),review_type,saved_for_review,saved_at,has_mistake,next_review_at,updated_at
		FROM review_cards
		WHERE student_id=$1::uuid AND path_id=$2::uuid`+filter+`
		ORDER BY updated_at DESC,id DESC
		LIMIT $3 OFFSET $4
	`, args...)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()

	cards := []learning.ReviewCard{}
	for rows.Next() {
		var card learning.ReviewCard
		if err = rows.Scan(
			&card.ID, &card.QuestionID, &card.QuestionVersion, &card.PathID, &card.SubjectID, &card.PathCode,
			&card.ReviewType, &card.SavedForReview, &card.SavedAt, &card.HasMistake,
			&card.NextReviewAt, &card.UpdatedAt,
		); err != nil {
			return nil, false, err
		}
		cards = append(cards, card)
	}
	if err = rows.Err(); err != nil {
		return nil, false, err
	}
	more := len(cards) > limit
	if more {
		cards = cards[:limit]
	}
	if len(cards) == 0 {
		return cards, more, nil
	}

	ids := make([]string, 0, len(cards))
	for _, card := range cards {
		ids = append(ids, card.ID)
	}
	predicate, skillArgs := uuidInPredicate("rcs.review_card_id", ids, 1)
	skillRows, err := r.db.Query(ctx, `
		SELECT rcs.review_card_id::text,rcs.skill_id::text
		FROM review_card_skills rcs
		WHERE `+predicate+`
		ORDER BY rcs.review_card_id,rcs.skill_id
	`, skillArgs...)
	if err != nil {
		return nil, false, err
	}
	defer skillRows.Close()

	index := make(map[string]int, len(cards))
	for i := range cards {
		index[cards[i].ID] = i
	}
	for skillRows.Next() {
		var cardID, skillID string
		if err = skillRows.Scan(&cardID, &skillID); err != nil {
			return nil, false, err
		}
		if i, ok := index[cardID]; ok {
			cards[i].SkillIDs = append(cards[i].SkillIDs, skillID)
		}
	}
	return cards, more, skillRows.Err()
}

func (r *Repository) SetSavedReview(ctx context.Context, student, questionID string, saved bool) error {
	if saved {
		// A repeated PUT must not rotate updated_at: review practice uses that
		// value as an optimistic token when submitting the student's answer.
		tag, err := r.db.Exec(ctx, `
			UPDATE review_cards
			SET saved_for_review=true,saved_at=COALESCE(saved_at,now()),updated_at=now()
			WHERE student_id=$1::uuid AND question_id=$2::uuid AND saved_for_review=false
		`, student, questionID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			// Distinguish a retry of an already-saved card from an unknown
			// question, preserving the existing 404 for the latter.
			var exists bool
			err = r.db.QueryRow(ctx, `
				SELECT EXISTS(
					SELECT 1 FROM review_cards
					WHERE student_id=$1::uuid AND question_id=$2::uuid
				)
			`, student, questionID).Scan(&exists)
			if err != nil {
				return err
			}
			if !exists {
				return learning.ErrNotFound
			}
		}
		return nil
	}

	// A single row lock keeps a concurrent review answer from being deleted
	// after it has become mistake/mastery evidence. The legacy manual-only
	// saved card can be deleted, but its skill links must go first (RESTRICT FK).
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var cardID, reviewType string
	var mistake bool
	err = tx.QueryRow(ctx, `
		SELECT id::text,review_type,has_mistake
		FROM review_cards
		WHERE student_id=$1::uuid AND question_id=$2::uuid
		FOR UPDATE
	`, student, questionID).Scan(&cardID, &reviewType, &mistake)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if reviewType == "saved_review" && !mistake {
		if _, err = tx.Exec(ctx, `
			DELETE FROM review_card_skills WHERE review_card_id=$1::uuid
		`, cardID); err != nil {
			return err
		}
		if _, err = tx.Exec(ctx, `
			DELETE FROM review_cards WHERE id=$1::uuid AND student_id=$2::uuid
		`, cardID, student); err != nil {
			return err
		}
	} else {
		// Repeated DELETE must not rotate the optimistic review token.
		if _, err = tx.Exec(ctx, `
			UPDATE review_cards
			SET saved_for_review=false,saved_at=NULL,updated_at=now()
			WHERE id=$1::uuid AND student_id=$2::uuid AND saved_for_review=true
		`, cardID, student); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func uniqueStrings(values []string) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "" {
			continue
		}
		if _, exists := seen[value]; exists {
			continue
		}
		seen[value] = struct{}{}
		out = append(out, value)
	}
	return out
}

func uuidInPredicate(column string, values []string, start int) (string, []any) {
	parts := make([]string, 0, len(values))
	args := make([]any, 0, len(values))
	for i, value := range values {
		parts = append(parts, fmt.Sprintf("%s=$%d::uuid", column, start+i))
		args = append(args, value)
	}
	return strings.Join(parts, " OR "), args
}
