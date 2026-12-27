package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"sort"
	"strings"

	"github.com/jackc/pgx/v5"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

// selfQuizSnapshotStep carries the transaction-bound state of one
// CreateSelfQuizSnapshot call. The caller owns Begin/Rollback/Commit; each
// method performs one ordered step inside that transaction.
type selfQuizSnapshotStep struct {
	r           *Repository
	ctx         context.Context
	tx          pgx.Tx
	studentID   string
	in          assessment.SelfQuizInput
	fingerprint string
	selected    []assessment.EligibleSelfQuizQuestion
	scopes      []assessment.SelfQuizSkillScope
	verified    []assessment.EligibleSelfQuizQuestion
}

// selfQuizExistingSnapshot is the start-key owner and stored request identity
// read under the self-quiz advisory lock.
type selfQuizExistingSnapshot struct {
	id               string
	owner            string
	kind             string
	priorFingerprint string
}

type selfQuizQuestionRow struct {
	currentVersion      int
	questionPath        *string
	questionSubject     *string
	questionType        string
	difficulty          string
	correctOptionIndex  *int
	correctOptionExists bool
	sectionID           string
}

type selfQuizSkillLink struct {
	skillID      string
	skillSubject string
}

// selfQuizRequestFingerprint identifies the normalized request independently of
// its start key and skill ordering.
func selfQuizRequestFingerprint(in assessment.SelfQuizInput) (string, error) {
	canonical := in
	canonical.StartKey = ""
	canonical.SkillIDs = append([]string(nil), in.SkillIDs...)
	sort.Strings(canonical.SkillIDs)
	encoded, err := json.Marshal(canonical)
	if err != nil {
		return "", err
	}
	hash := sha256.Sum256(encoded)
	return hex.EncodeToString(hash[:]), nil
}

func (s *selfQuizSnapshotStep) lockStartKey() error {
	_, err := s.tx.Exec(s.ctx, `SELECT pg_advisory_xact_lock(hashtext('self_quiz_start:' || $1))`, s.in.StartKey)
	return err
}

// findExistingSnapshot runs after lockStartKey so a same-key retry is decided
// before selection or write work.
func (s *selfQuizSnapshotStep) findExistingSnapshot() (selfQuizExistingSnapshot, bool, error) {
	var existing selfQuizExistingSnapshot
	err := s.tx.QueryRow(s.ctx, `SELECT a.id::text,a.student_id::text,a.attempt_kind,COALESCE(s.request_fingerprint,'') FROM assessment_attempts a LEFT JOIN self_quiz_settings s ON s.attempt_id=a.id WHERE a.start_key=$1`, s.in.StartKey).Scan(&existing.id, &existing.owner, &existing.kind, &existing.priorFingerprint)
	if err == nil {
		return existing, true, nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return selfQuizExistingSnapshot{}, false, nil
	}
	return selfQuizExistingSnapshot{}, false, err
}

func (s *selfQuizSnapshotStep) validateSelection() error {
	if len(s.selected) == 0 {
		return assessment.ErrNoSelfQuizQuestions
	}
	if s.in.RequireExactCount && len(s.selected) < s.in.QuestionCount {
		return assessment.ErrSelfQuizInsufficientQuestions
	}
	if len(s.selected) > s.in.QuestionCount || (s.in.CollectionID != "" && len(s.selected) != s.in.QuestionCount) {
		return assessment.ErrInvalidSelfQuizInput
	}
	return nil
}

// checkSectionScope locks the explicitly requested section while confirming
// that it is active and inside the requested path and subject.
func (s *selfQuizSnapshotStep) checkSectionScope() error {
	if s.in.SectionID == "" {
		return nil
	}
	var id string
	err := s.tx.QueryRow(s.ctx, selfQuizVisibleScope+`SELECT sec.id::text FROM taxonomy_skill_sections sec JOIN visible_subjects vs ON vs.id=sec.subject_id WHERE sec.id=$1::uuid AND sec.status='active' AND ($2='' OR vs.path_id=NULLIF($2,'')::uuid) AND ($3='' OR vs.id=NULLIF($3,'')::uuid) FOR SHARE OF sec`, s.in.SectionID, s.in.PathID, s.in.SubjectID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return assessment.ErrSelfQuizScopeMismatch
	}
	return err
}

// loadSkillScopes locks the requested skills and their subject and path rows,
// then keeps only active ancestors that are valid for the requested scope.
func (s *selfQuizSnapshotStep) loadSkillScopes() error {
	scopes := make([]assessment.SelfQuizSkillScope, 0, len(s.in.SkillIDs))
	if len(s.in.SkillIDs) > 0 {
		rows, err := s.tx.Query(s.ctx, `SELECT s.id::text,sub.path_id::text,s.subject_id::text,(s.status='active' AND sub.status='active' AND p.status='active' AND (s.parent_skill_id IS NULL OR parent.id IS NOT NULL)),COALESCE(sec.id::text,'') FROM skills s JOIN subjects sub ON sub.id=s.subject_id JOIN paths p ON p.id=sub.path_id LEFT JOIN skills parent ON parent.id=s.parent_skill_id AND parent.subject_id=s.subject_id AND parent.status='active' LEFT JOIN taxonomy_skill_sections sec ON sec.id=COALESCE(s.section_id,parent.section_id) AND sec.subject_id=s.subject_id AND sec.status='active' WHERE s.id=ANY($1::uuid[]) FOR SHARE OF s,sub,p`, s.in.SkillIDs)
		if err != nil {
			return err
		}
		scopeMap := make(map[string]assessment.SelfQuizSkillScope, len(s.in.SkillIDs))
		for rows.Next() {
			var scope assessment.SelfQuizSkillScope
			if err := rows.Scan(&scope.ID, &scope.PathID, &scope.SubjectID, &scope.Active, &scope.SectionID); err != nil {
				rows.Close()
				return err
			}
			scopeMap[strings.ToLower(strings.TrimSpace(scope.ID))] = scope
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		rows.Close()

		for _, id := range s.in.SkillIDs {
			sc, ok := scopeMap[strings.ToLower(strings.TrimSpace(id))]
			if !ok {
				return assessment.ErrSelfQuizScopeMismatch
			}
			scopes = append(scopes, sc)
		}
	}
	if err := assessment.ValidateSelfQuizSkills(s.in, scopes); err != nil {
		return err
	}
	s.scopes = scopes
	return nil
}

// resolveCollectionBank locks the requested collection for the chosen surface
// and returns its id, or an empty string for a non-collection selection.
func (s *selfQuizSnapshotStep) resolveCollectionBank() (string, error) {
	bank := ""
	if s.in.CollectionID != "" {
		err := s.tx.QueryRow(s.ctx, `SELECT id::text FROM question_collections
      WHERE id=$1::uuid AND path_id=$2::uuid AND subject_id=$3::uuid AND NOT is_archived
      AND CASE $4 WHEN 'skills' THEN show_skills ELSE show_practice END FOR SHARE`,
			s.in.CollectionID, s.in.PathID, s.in.SubjectID, s.in.CollectionSurface).Scan(&bank)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", assessment.ErrNoSelfQuizQuestions
		}
		if err != nil {
			return "", err
		}
	}
	return bank, nil
}

// loadQuestionRows locks editorial rows before reading their publication
// projection. Re-read after the lock so a concurrent approval/archive cannot
// mix an old version, new scope and old skills in a single attempt.
func (s *selfQuizSnapshotStep) loadQuestionRows(qIDs []string) (map[string]selfQuizQuestionRow, error) {
	questionMap := make(map[string]selfQuizQuestionRow, len(qIDs))
	if _, err := s.tx.Exec(s.ctx, `SELECT id FROM questions WHERE id=ANY($1::uuid[]) ORDER BY id FOR SHARE`, qIDs); err != nil {
		return nil, err
	}
	qRows, err := s.tx.Query(s.ctx, `
		SELECT q.id::text,q.version,q.path_id::text,q.subject_id::text,v.question_type,
			COALESCE(v.difficulty,''),v.correct_option_index,
			EXISTS(SELECT 1 FROM question_options o WHERE o.question_id=v.question_id AND o.version=v.version AND o.option_index=v.correct_option_index),
			COALESCE(q.section_id::text,'')
		FROM published_question_revisions q
		JOIN question_versions v ON (v.question_id,v.version)=(q.id,q.version)
		WHERE q.id=ANY($1::uuid[]) AND q.owner_type='platform' ORDER BY q.id FOR SHARE OF v`, qIDs)
	if err != nil {
		return nil, err
	}
	for qRows.Next() {
		var qID string
		var qr selfQuizQuestionRow
		if err := qRows.Scan(&qID, &qr.currentVersion, &qr.questionPath, &qr.questionSubject, &qr.questionType, &qr.difficulty, &qr.correctOptionIndex, &qr.correctOptionExists, &qr.sectionID); err != nil {
			qRows.Close()
			return nil, err
		}
		questionMap[strings.ToLower(strings.TrimSpace(qID))] = qr
	}
	if err := qRows.Err(); err != nil {
		qRows.Close()
		return nil, err
	}
	qRows.Close()
	return questionMap, nil
}

// requireCollectionMembers rejects a selection whose questions are not all
// members of the effective collection resolved above.
func (s *selfQuizSnapshotStep) requireCollectionMembers(bank string, qIDs []string) error {
	var matched int
	err := s.tx.QueryRow(s.ctx, `SELECT count(*) FROM published_question_collection_members
      WHERE collection_id=$1::uuid AND question_id=ANY($2::uuid[])`, bank, qIDs).Scan(&matched)
	if err != nil {
		return err
	}
	if matched != len(qIDs) {
		return assessment.ErrNoSelfQuizQuestions
	}
	return nil
}

// loadQuestionSkillLinks indexes active skill links by normalized question id
// in the query's deterministic question and skill order.
func (s *selfQuizSnapshotStep) loadQuestionSkillLinks(qIDs []string) (map[string][]selfQuizSkillLink, error) {
	skillsByQuestion := make(map[string][]selfQuizSkillLink, len(qIDs))
	linkRows, err := s.tx.Query(s.ctx, `SELECT l.question_id::text,s.id::text,s.subject_id::text FROM published_question_skills l JOIN skills s ON s.id=l.skill_id WHERE l.question_id=ANY($1::uuid[]) AND s.status='active' ORDER BY l.question_id, s.id`, qIDs)
	if err != nil {
		return nil, err
	}
	for linkRows.Next() {
		var qID, skillID, skillSubject string
		if err := linkRows.Scan(&qID, &skillID, &skillSubject); err != nil {
			linkRows.Close()
			return nil, err
		}
		normQ := strings.ToLower(strings.TrimSpace(qID))
		skillsByQuestion[normQ] = append(skillsByQuestion[normQ], selfQuizSkillLink{skillID: skillID, skillSubject: skillSubject})
	}
	if err := linkRows.Err(); err != nil {
		linkRows.Close()
		return nil, err
	}
	linkRows.Close()
	return skillsByQuestion, nil
}

// questionPathVisible checks that the question's subject is active and visible
// under an active visible path and, when assigned, an active visible level.
func (s *selfQuizSnapshotStep) questionPathVisible(subjectID, pathID string) (bool, error) {
	var visible bool
	err := s.tx.QueryRow(s.ctx, `WITH RECURSIVE visible_paths AS (SELECT id FROM paths WHERE parent_path_id IS NULL AND status='active' AND COALESCE(presentation->>'isVisible','true') <> 'false' UNION ALL SELECT p.id FROM paths p JOIN visible_paths a ON a.id=p.parent_path_id WHERE p.status='active' AND COALESCE(p.presentation->>'isVisible','true') <> 'false') SELECT EXISTS(SELECT 1 FROM subjects s JOIN visible_paths p ON p.id=s.path_id LEFT JOIN levels l ON l.id=s.level_id AND l.path_id=s.path_id WHERE s.id=$1::uuid AND s.path_id=$2::uuid AND s.status='active' AND COALESCE(s.presentation->>'isVisible','true') <> 'false' AND (s.level_id IS NULL OR (l.status='active' AND COALESCE(l.presentation->>'isVisible','true') <> 'false')))`, subjectID, pathID).Scan(&visible)
	return visible, err
}

// applyVerifiedQuestion validates one selected question against its locked row
// and links, then records the frozen row data and effective skill ids on it.
func (s *selfQuizSnapshotStep) applyVerifiedQuestion(q *assessment.EligibleSelfQuizQuestion, qr selfQuizQuestionRow, links []selfQuizSkillLink, pathVisibility map[string]bool) error {
	q.Type = qr.questionType
	q.Difficulty = qr.difficulty
	q.SectionID = qr.sectionID

	if q.Version != qr.currentVersion || qr.correctOptionIndex == nil || !qr.correctOptionExists || q.PathID == "" || q.SubjectID == "" || (qr.questionPath != nil && !strings.EqualFold(*qr.questionPath, q.PathID)) || (qr.questionSubject != nil && !strings.EqualFold(*qr.questionSubject, q.SubjectID)) {
		return assessment.ErrConflict
	}

	cacheKey := strings.ToLower(strings.TrimSpace(q.SubjectID)) + ":" + strings.ToLower(strings.TrimSpace(q.PathID))
	visible, cached := pathVisibility[cacheKey]
	if !cached {
		var err error
		visible, err = s.questionPathVisible(q.SubjectID, q.PathID)
		if err != nil {
			return err
		}
		pathVisibility[cacheKey] = visible
	}
	if !visible {
		return assessment.ErrConflict
	}

	q.SkillIDs = nil
	for _, link := range links {
		if !strings.EqualFold(link.skillSubject, q.SubjectID) {
			return assessment.ErrSelfQuizScopeMismatch
		}
		q.SkillIDs = append(q.SkillIDs, link.skillID)
	}
	// A legacy question without an explicit subject can only inherit a
	// subject from an actual, unambiguous set of linked skills.
	if qr.questionSubject == nil && len(q.SkillIDs) == 0 {
		return assessment.ErrSelfQuizScopeMismatch
	}
	return nil
}

// verifySelectedQuestions freezes the selected questions against the locked
// rows, links and visibility rules, then re-runs the shared selection policy.
func (s *selfQuizSnapshotStep) verifySelectedQuestions(bank string) error {
	verified := append([]assessment.EligibleSelfQuizQuestion(nil), s.selected...)
	qIDs := make([]string, len(verified))
	for i, q := range verified {
		qIDs[i] = q.ID
	}

	questionMap, err := s.loadQuestionRows(qIDs)
	if err != nil {
		return err
	}
	if bank != "" {
		if err := s.requireCollectionMembers(bank, qIDs); err != nil {
			return err
		}
	}
	skillsByQuestion, err := s.loadQuestionSkillLinks(qIDs)
	if err != nil {
		return err
	}

	pathVisibility := make(map[string]bool)
	for i := range verified {
		q := &verified[i]
		qr, ok := questionMap[strings.ToLower(strings.TrimSpace(q.ID))]
		if !ok {
			return assessment.ErrConflict
		}
		links := skillsByQuestion[strings.ToLower(strings.TrimSpace(q.ID))]
		if err := s.applyVerifiedQuestion(q, qr, links, pathVisibility); err != nil {
			return err
		}
	}
	checked, err := assessment.SelectSelfQuizQuestions(s.in, s.scopes, verified, s.in.SectionID != "", func(int) int { return 0 })
	if err != nil {
		return err
	}
	if len(checked) != len(verified) {
		return assessment.ErrConflict
	}
	s.verified = verified
	return nil
}

// insertAttempt writes the attempt row and maps database constraint errors to
// the domain contract.
func (s *selfQuizSnapshotStep) insertAttempt() (string, error) {
	var id string
	err := s.tx.QueryRow(s.ctx, `INSERT INTO assessment_attempts(student_id,attempt_kind,attempt_number,start_key,expires_at) VALUES($1::uuid,'self',1,$2,now()+make_interval(mins=>$3)) RETURNING id::text`, s.studentID, s.in.StartKey, s.in.TimeLimitMinutes).Scan(&id)
	if err != nil {
		return "", mapError(err)
	}
	return id, nil
}

// insertSettings freezes the normalized request and its fingerprint on the
// new attempt.
func (s *selfQuizSnapshotStep) insertSettings(attemptID string) error {
	_, err := s.tx.Exec(s.ctx, `INSERT INTO self_quiz_settings(attempt_id,path_id,subject_id,difficulty,question_type,evidence_type,question_count,time_limit_minutes,request_fingerprint,section_id,collection_surface) VALUES($1::uuid,NULLIF($2,'')::uuid,NULLIF($3,'')::uuid,$4,$5,$6,$7,$8,$9,NULLIF($10,'')::uuid,$11)`, attemptID, s.in.PathID, s.in.SubjectID, s.in.Difficulty, s.in.QuestionType, s.in.EvidenceType, s.in.QuestionCount, s.in.TimeLimitMinutes, s.fingerprint, s.in.SectionID, s.in.CollectionSurface)
	if err != nil {
		return mapError(err)
	}
	return nil
}

// insertSnapshotRows queues the frozen target skills, questions and
// question-skill links in one ordered batch.
func (s *selfQuizSnapshotStep) insertSnapshotRows(attemptID string) error {
	batch := &pgx.Batch{}
	for i, skillID := range s.in.SkillIDs {
		batch.Queue(`INSERT INTO self_quiz_target_skills(attempt_id,skill_id,sort_order) VALUES($1::uuid,$2::uuid,$3)`, attemptID, skillID, i)
	}
	for i, q := range s.verified {
		batch.Queue(`INSERT INTO self_quiz_questions(attempt_id,question_id,question_version,path_id,subject_id,sort_order) VALUES($1::uuid,$2::uuid,$3,$4::uuid,$5::uuid,$6)`, attemptID, q.ID, q.Version, q.PathID, q.SubjectID, i+1)
		for _, skillID := range q.SkillIDs {
			batch.Queue(`INSERT INTO self_quiz_question_skills(attempt_id,question_id,subject_id,skill_id) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid)`, attemptID, q.ID, q.SubjectID, skillID)
		}
	}
	if batch.Len() > 0 {
		results := s.tx.SendBatch(s.ctx, batch)
		for i := 0; i < batch.Len(); i++ {
			if _, execErr := results.Exec(); execErr != nil {
				_ = results.Close()
				return mapError(execErr)
			}
		}
		if closeErr := results.Close(); closeErr != nil {
			return mapError(closeErr)
		}
	}
	return nil
}

// writeAudit records the successful snapshot creation inside the same
// transaction, so an audit failure rolls the attempt back.
func (s *selfQuizSnapshotStep) writeAudit(attemptID string) error {
	return s.r.auditTx(s.ctx, s.tx, operations.AuditEvent{ActorUserID: s.studentID, Action: "assessment.self_quiz.start", ResourceType: "assessment_attempt", ResourceID: attemptID, Metadata: map[string]any{"evidenceType": s.in.EvidenceType, "questionCount": len(s.verified)}})
}
