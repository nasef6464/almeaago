package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	media "github.com/nasef6464/almeaago/internal/media/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (r *Repository) Create(ctx context.Context, actorUserID string, command question.CreateCommand) (question.Question, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return question.Question{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := lockCreationCodes(ctx, tx, []string{command.QuestionCode}); err != nil {
		return question.Question{}, err
	}
	if command.CreationReservationID == "" {
		if err := requireUnreservedCreationCodes(ctx, tx, []string{command.QuestionCode}); err != nil {
			return question.Question{}, err
		}
	}
	if err := r.validateTaxonomyTx(ctx, tx, command.PathID, command.SubjectID, command.SkillLinks); err != nil {
		return question.Question{}, err
	}
	scope := ""
	if command.CreationReservationID != "" {
		if err := lockCreationReservation(ctx, tx, actorUserID, command); err != nil {
			return question.Question{}, err
		}
		scope = media.DraftFigureScope(command.CreationReservationID, 1)
	}
	if err := r.validateScopedAssetsTx(ctx, tx, command.Version, scope); err != nil {
		return question.Question{}, err
	}
	if command.OwnerType == question.OwnerTeacher {
		if err := validateTeacherTx(ctx, tx, command.OwnerID); err != nil {
			return question.Question{}, err
		}
	}
	if command.OwnerType == question.OwnerSchool {
		if err := validateSchoolTx(ctx, tx, command.OwnerID); err != nil {
			return question.Question{}, err
		}
	}
	if command.AssignedTeacherID != "" {
		if err := validateTeacherTx(ctx, tx, command.AssignedTeacherID); err != nil {
			return question.Question{}, err
		}
	}
	if command.AssignedReviewerID != "" {
		if err := validateTeacherTx(ctx, tx, command.AssignedReviewerID); err != nil {
			return question.Question{}, err
		}
	}

	var questionID string
	err = tx.QueryRow(ctx, `
		INSERT INTO questions (
			id, question_code, current_version, workflow_status, owner_type, owner_id,
			created_by, path_id, subject_id, assigned_teacher_id, assigned_reviewer_id
		)
		VALUES (COALESCE(NULLIF($9,'')::uuid,uuidv7()), $1, 1, 'draft', $2, NULLIF($3, '')::uuid, $4::uuid, $5::uuid, $6::uuid, NULLIF($7, '')::uuid, NULLIF($8, '')::uuid)
		RETURNING id::text
	`, command.QuestionCode, string(command.OwnerType), command.OwnerID, actorUserID, command.PathID, command.SubjectID, command.AssignedTeacherID, command.AssignedReviewerID, command.CreationReservationID).Scan(&questionID)
	if err != nil {
		return question.Question{}, mapError(err)
	}
	if command.SectionID != "" {
		var section string
		err = tx.QueryRow(ctx, `SELECT id::text FROM taxonomy_skill_sections WHERE id=$1::uuid AND subject_id=$2::uuid AND status='active' FOR SHARE`, command.SectionID, command.SubjectID).Scan(&section)
		if errors.Is(err, pgx.ErrNoRows) {
			return question.Question{}, question.ErrInvalidTaxonomy
		}
		if err != nil {
			return question.Question{}, err
		}
		if _, err = tx.Exec(ctx, `UPDATE questions SET section_id=$2::uuid WHERE id=$1::uuid`, questionID, section); err != nil {
			return question.Question{}, mapError(err)
		}
	}

	if len(command.CollectionIDs) > 0 {
		if err := replaceCollectionsTx(ctx, tx, questionID, command.PathID, command.SubjectID, command.CollectionIDs); err != nil {
			return question.Question{}, err
		}
	}
	if err := insertVersionTx(ctx, tx, questionID, 1, actorUserID, command.Version); err != nil {
		return question.Question{}, err
	}
	if err := replaceSkillLinksTx(ctx, tx, questionID, command.SkillLinks); err != nil {
		return question.Question{}, err
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID: actorUserID, Action: "questionbank.question.create", ResourceType: "question", ResourceID: questionID,
		Metadata: map[string]any{"questionCode": command.QuestionCode, "version": 1},
	}); err != nil {
		return question.Question{}, err
	}
	if command.CreationReservationID != "" {
		if _, err := tx.Exec(ctx, `DELETE FROM question_creation_reservations WHERE id=$1::uuid`, command.CreationReservationID); err != nil {
			return question.Question{}, err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return question.Question{}, err
	}
	return r.Get(ctx, questionID)
}

func (r *Repository) AppendVersion(ctx context.Context, actorUserID, questionID string, expectedCurrentVersion int, allowApprovedRevision bool, command question.VersionCommand) (question.Question, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return question.Question{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var current int
	var previousStatus question.WorkflowStatus
	var ownerType question.OwnerType
	if err := tx.QueryRow(ctx, `SELECT current_version, workflow_status, owner_type FROM questions WHERE id=$1::uuid FOR UPDATE`, questionID).Scan(&current, &previousStatus, &ownerType); err != nil {
		return question.Question{}, mapError(err)
	}
	if current != expectedCurrentVersion {
		return question.Question{}, question.ErrVersionConflict
	}
	if previousStatus == question.WorkflowArchived || (previousStatus == question.WorkflowApproved && !allowApprovedRevision) {
		return question.Question{}, question.ErrWorkflowTransition
	}
	if err := r.validateTaxonomyTx(ctx, tx, command.PathID, command.SubjectID, command.SkillLinks); err != nil {
		return question.Question{}, err
	}
	next := current + 1
	scope := ""
	// This flag is set only for platform admins by the application. The private
	// lane never attaches to a new question, a different owner, or an old head.
	if allowApprovedRevision && ownerType == question.OwnerPlatform &&
		(previousStatus == question.WorkflowApproved || previousStatus == question.WorkflowPendingReview || previousStatus == question.WorkflowRejected || previousStatus == question.WorkflowDraft) {
		if err := rebindDraftFiguresTx(ctx, tx, actorUserID, questionID, current, &command); err != nil {
			return question.Question{}, err
		}
		scope = media.DraftFigureScope(questionID, next)
	}
	if err := r.validateScopedAssetsTx(ctx, tx, command, scope); err != nil {
		return question.Question{}, err
	}

	if err := insertVersionTx(ctx, tx, questionID, next, actorUserID, command); err != nil {
		return question.Question{}, err
	}
	// The question row is locked. Save its old scope and links before either
	// changes, in the same transaction as the new version.
	if _, err := tx.Exec(ctx, `
		WITH archived AS (
		  INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id,section_id)
		  SELECT id,current_version,path_id,subject_id,section_id FROM questions
		  WHERE id=$1::uuid AND path_id IS NOT NULL AND subject_id IS NOT NULL
		  RETURNING question_id,question_version
		)
		INSERT INTO question_version_taxonomy_skills(question_id,question_version,skill_id,relation_type)
		SELECT a.question_id,a.question_version,l.skill_id,l.relation_type
		FROM archived a JOIN question_skill_links l ON l.question_id=a.question_id
	`, questionID); err != nil {
		return question.Question{}, mapError(err)
	}
	if err := replaceSkillLinksTx(ctx, tx, questionID, command.SkillLinks); err != nil {
		return question.Question{}, err
	}
	// The head needs a new approval; keep the previously released version
	// available, but do not transfer its approval to the editorial head.
	if _, err := tx.Exec(ctx, `
		UPDATE questions
		SET current_version=$2, path_id=$3::uuid, subject_id=$4::uuid,
			published_version=CASE WHEN workflow_status='approved' THEN current_version ELSE published_version END,
			workflow_status=CASE WHEN workflow_status='approved' THEN 'pending_review' ELSE workflow_status END,
			approved_by=CASE WHEN workflow_status='approved' THEN NULL ELSE approved_by END,
			approved_at=CASE WHEN workflow_status='approved' THEN NULL ELSE approved_at END,
			reviewer_notes=CASE WHEN workflow_status='approved' THEN '' ELSE reviewer_notes END,
			updated_at=now()
		WHERE id=$1::uuid
	`, questionID, next, command.PathID, command.SubjectID); err != nil {
		return question.Question{}, mapError(err)
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID: actorUserID, Action: "questionbank.question.version.create", ResourceType: "question", ResourceID: questionID,
		Metadata: map[string]any{
			"fromVersion": current, "toVersion": next,
			"previousWorkflowStatus": string(previousStatus),
			"workflowStatus":         map[bool]string{true: string(question.WorkflowPendingReview), false: string(previousStatus)}[previousStatus == question.WorkflowApproved],
		},
	}); err != nil {
		return question.Question{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return question.Question{}, err
	}
	return r.Get(ctx, questionID)
}

func (r *Repository) SetWorkflow(ctx context.Context, actorUserID, questionID string, expectedCurrentVersion int, expectedStatus, status question.WorkflowStatus, reviewerNotes string) (question.Question, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return question.Question{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var current int
	var currentStatus question.WorkflowStatus
	var pathID, subjectID string
	if err := tx.QueryRow(ctx, `
		SELECT current_version, workflow_status, COALESCE(path_id::text,''), COALESCE(subject_id::text,'')
		FROM questions WHERE id=$1::uuid FOR UPDATE
	`, questionID).Scan(&current, &currentStatus, &pathID, &subjectID); err != nil {
		return question.Question{}, mapError(err)
	}
	if current != expectedCurrentVersion {
		return question.Question{}, question.ErrVersionConflict
	}
	// The service validated the transition against its earlier read; refuse
	// if the status moved under us (for example a concurrent archive) so a
	// stale approval cannot resurrect it.
	if currentStatus != expectedStatus || currentStatus == question.WorkflowArchived {
		return question.Question{}, question.ErrWorkflowTransition
	}

	// A resumed draft need not append a version. Check its persisted links
	// under the same question lock, not the classification sent by the UI.
	if status == question.WorkflowPendingReview || status == question.WorkflowApproved {
		if pathID == "" || subjectID == "" {
			return question.Question{}, question.ErrInvalidTaxonomy
		}
		links, err := loadSkillLinks(ctx, tx, questionID)
		if err != nil {
			return question.Question{}, err
		}
		if err := r.validateTaxonomyTx(ctx, tx, pathID, subjectID, links); err != nil {
			return question.Question{}, err
		}
	}

	_, err = tx.Exec(ctx, `
		UPDATE questions
		SET workflow_status=$2,
			published_version=CASE
				WHEN $2='approved' THEN current_version
				WHEN $2='archived' OR (workflow_status='approved' AND $2='rejected') THEN NULL
				ELSE published_version
			END,
			reviewer_notes=$3,
			approved_by=CASE
				WHEN $2='approved' THEN $4::uuid
				WHEN $2 IN ('draft','pending_review','rejected') THEN NULL
				ELSE approved_by
			END,
			approved_at=CASE
				WHEN $2='approved' THEN now()
				WHEN $2 IN ('draft','pending_review','rejected') THEN NULL
				ELSE approved_at
			END,
			updated_at=now()
		WHERE id=$1::uuid
	`, questionID, string(status), reviewerNotes, actorUserID)
	if err != nil {
		return question.Question{}, mapError(err)
	}
	if status == question.WorkflowApproved {
		if err := releaseDraftFigures(ctx, tx, questionID, current); err != nil {
			return question.Question{}, mapError(err)
		}
	}

	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID: actorUserID, Action: "questionbank.question.workflow", ResourceType: "question", ResourceID: questionID,
		Metadata: map[string]any{"previousWorkflowStatus": string(currentStatus), "status": status, "version": current},
	}); err != nil {
		return question.Question{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return question.Question{}, err
	}
	return r.Get(ctx, questionID)
}

func (r *Repository) SetAssignment(ctx context.Context, actorUserID, questionID, assignedTeacherID, assignedReviewerID string) (question.Question, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return question.Question{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	var exists string
	if err := tx.QueryRow(ctx, `SELECT id::text FROM questions WHERE id=$1::uuid FOR UPDATE`, questionID).Scan(&exists); err != nil {
		return question.Question{}, mapError(err)
	}
	if assignedTeacherID != "" {
		if err := validateTeacherTx(ctx, tx, assignedTeacherID); err != nil {
			return question.Question{}, err
		}
	}
	if assignedReviewerID != "" {
		if err := validateTeacherTx(ctx, tx, assignedReviewerID); err != nil {
			return question.Question{}, err
		}
	}
	if _, err := tx.Exec(ctx, `
		UPDATE questions
		SET assigned_teacher_id=NULLIF($2,'')::uuid,
			assigned_reviewer_id=NULLIF($3,'')::uuid,
			updated_at=now()
		WHERE id=$1::uuid
	`, questionID, assignedTeacherID, assignedReviewerID); err != nil {
		return question.Question{}, mapError(err)
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID: actorUserID, Action: "questionbank.question.assignment", ResourceType: "question", ResourceID: questionID,
		Metadata: map[string]any{"assignedTeacherId": assignedTeacherID, "assignedReviewerId": assignedReviewerID},
	}); err != nil {
		return question.Question{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return question.Question{}, err
	}
	return r.Get(ctx, questionID)
}

func (r *Repository) Get(ctx context.Context, questionID string) (question.Question, error) {
	var row question.Question
	var ownerID, createdBy, assignedTeacherID, assignedReviewerID, approvedBy string
	var revenue float64
	var sourceMeta, aiContext, voiceExplanation []byte
	var approvedAt *time.Time
	var correctOptionIndex *int
	var sourceYear *int

	err := r.db.QueryRow(ctx, `
		SELECT
			q.id::text, q.question_code, q.current_version, q.workflow_status, q.owner_type,
			COALESCE(q.owner_id::text,''), q.path_id::text, q.subject_id::text, COALESCE(path.code,''),
			COALESCE(q.created_by::text,''), COALESCE(q.assigned_teacher_id::text,''), COALESCE(q.assigned_reviewer_id::text,''),
			COALESCE(q.approved_by::text,''), q.approved_at, q.reviewer_notes,
			COALESCE(q.revenue_share_percentage::float8,-1), q.created_at, q.updated_at,
			qv.version, qv.question_type, qv.text_content, COALESCE(qv.image_asset_id::text,''),
			CASE WHEN a.object_key LIKE 'question-drafts/figures/v1/%' AND a.status='active'
              THEN '/api/v1/media/question-figures/' || a.id::text ELSE COALESCE(a.public_url,'') END,
			qv.image_alt, qv.options_embedded_in_image, qv.correct_option_index,
			qv.explanation, qv.hint, qv.solving_strategy, COALESCE(qv.video_url,''),
			qv.source_meta, qv.ai_context, qv.voice_explanation, COALESCE(qv.difficulty,''),
			COALESCE(qv.exam_type,''), COALESCE(qv.source,''), qv.source_year,
			COALESCE(qv.created_by::text,''), qv.revision_note, qv.created_at
		FROM questions q
		JOIN question_versions qv ON qv.question_id=q.id AND qv.version=q.current_version
		LEFT JOIN assets a ON a.id=qv.image_asset_id
		LEFT JOIN paths path ON path.id=q.path_id
		WHERE q.id=$1::uuid
	`, questionID).Scan(
		&row.ID, &row.QuestionCode, &row.CurrentVersion, &row.WorkflowStatus, &row.OwnerType,
		&ownerID, &row.PathID, &row.SubjectID, &row.PathCode, &createdBy, &assignedTeacherID, &assignedReviewerID,
		&approvedBy, &approvedAt, &row.ReviewerNotes, &revenue, &row.CreatedAt, &row.UpdatedAt,
		&row.Version.Version, &row.Version.QuestionType, &row.Version.TextContent, &row.Version.ImageAssetID,
		&row.Version.ImageURL, &row.Version.ImageAlt, &row.Version.OptionsEmbeddedInImage, &correctOptionIndex,
		&row.Version.Explanation, &row.Version.Hint, &row.Version.SolvingStrategy, &row.Version.VideoURL,
		&sourceMeta, &aiContext, &voiceExplanation, &row.Version.Difficulty,
		&row.Version.ExamType, &row.Version.Source, &sourceYear, &row.Version.CreatedBy,
		&row.Version.RevisionNote, &row.Version.CreatedAt,
	)
	if err != nil {
		return question.Question{}, mapError(err)
	}
	row.OwnerID = ownerID
	row.CreatedBy = createdBy
	row.AssignedTeacherID = assignedTeacherID
	row.AssignedReviewerID = assignedReviewerID
	row.ApprovedBy = approvedBy
	row.ApprovedAt = approvedAt
	if revenue >= 0 {
		row.RevenueSharePercentage = &revenue
	}
	row.Version.CorrectOptionIndex = correctOptionIndex
	row.Version.SourceYear = sourceYear
	row.Version.SourceMeta = json.RawMessage(sourceMeta)
	row.Version.AIContext = json.RawMessage(aiContext)
	row.Version.VoiceExplanation = json.RawMessage(voiceExplanation)

	options, err := r.loadOptions(ctx, questionID, row.CurrentVersion)
	if err != nil {
		return question.Question{}, err
	}
	links, err := loadSkillLinks(ctx, r.db, questionID)
	if err != nil {
		return question.Question{}, err
	}
	row.Options = options
	row.SkillLinks = links
	return row, nil
}

func insertVersionTx(ctx context.Context, tx pgx.Tx, questionID string, version int, actorUserID string, command question.VersionCommand) error {
	_, err := tx.Exec(ctx, `
		INSERT INTO question_versions (
			question_id, version, question_type, text_content, image_asset_id, image_alt,
			options_embedded_in_image, correct_option_index, explanation, hint, solving_strategy,
			video_url, source_meta, ai_context, voice_explanation, difficulty, exam_type, source,
			source_year, created_by, revision_note
		)
		VALUES ($1::uuid,$2,$3,$4,NULLIF($5,'')::uuid,$6,$7,$8,$9,$10,$11,NULLIF($12,''),$13::jsonb,$14::jsonb,$15::jsonb,NULLIF($16,''),NULLIF($17,''),NULLIF($18,''),$19,$20::uuid,$21)
	`, questionID, version, string(command.QuestionType), command.TextContent, command.ImageAssetID, command.ImageAlt,
		command.OptionsEmbeddedInImage, command.CorrectOptionIndex, command.Explanation, command.Hint, command.SolvingStrategy,
		command.VideoURL, string(command.SourceMeta), string(command.AIContext), string(command.VoiceExplanation), command.Difficulty,
		command.ExamType, command.Source, command.SourceYear, actorUserID, command.RevisionNote)
	if err != nil {
		return mapError(err)
	}
	for _, option := range command.Options {
		if _, err := tx.Exec(ctx, `
			INSERT INTO question_options(question_id,version,option_index,option_text,asset_id)
			VALUES($1::uuid,$2,$3,$4,NULLIF($5,'')::uuid)
		`, questionID, version, option.Index, option.Text, option.AssetID); err != nil {
			return mapError(err)
		}
	}
	return nil
}

func replaceSkillLinksTx(ctx context.Context, tx pgx.Tx, questionID string, links []question.SkillLink) error {
	if _, err := tx.Exec(ctx, `DELETE FROM question_skill_links WHERE question_id=$1::uuid`, questionID); err != nil {
		return err
	}
	for _, link := range links {
		if _, err := tx.Exec(ctx, `
			INSERT INTO question_skill_links(question_id,skill_id,relation_type)
			VALUES($1::uuid,$2::uuid,$3)
		`, questionID, link.SkillID, string(link.RelationType)); err != nil {
			return mapError(err)
		}
	}
	return nil
}

type taxonomyQueryRower interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func (r *Repository) validateTaxonomyTx(ctx context.Context, tx taxonomyQueryRower, pathID, subjectID string, links []question.SkillLink) error {
	var subjectOK bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM subjects s JOIN paths p ON p.id=s.path_id
			WHERE s.id=$1::uuid AND p.id=$2::uuid AND s.status='active' AND p.status='active'
		)
	`, subjectID, pathID).Scan(&subjectOK); err != nil {
		return mapError(err)
	}
	if !subjectOK {
		return question.ErrInvalidTaxonomy
	}

	mainID := ""
	subCount := 0
	for _, link := range links {
		if link.RelationType == question.RelationMain {
			if mainID != "" {
				return question.ErrInvalidTaxonomy
			}
			mainID = link.SkillID
		}
		if link.RelationType == question.RelationSub {
			subCount++
		}
	}
	if mainID == "" {
		return question.ErrInvalidTaxonomy
	}
	var mainOK bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM skills WHERE id=$1::uuid AND subject_id=$2::uuid AND kind='main' AND status='active')`, mainID, subjectID).Scan(&mainOK); err != nil {
		return mapError(err)
	}
	if !mainOK {
		return question.ErrInvalidTaxonomy
	}
	for _, link := range links {
		var ok bool
		switch link.RelationType {
		case question.RelationMain:
			continue
		case question.RelationSub:
			err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM skills WHERE id=$1::uuid AND subject_id=$2::uuid AND parent_skill_id=$3::uuid AND kind='sub' AND status='active')`, link.SkillID, subjectID, mainID).Scan(&ok)
			if err != nil {
				return mapError(err)
			}
		case question.RelationSecondary:
			err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM skills WHERE id=$1::uuid AND subject_id=$2::uuid AND status='active')`, link.SkillID, subjectID).Scan(&ok)
			if err != nil {
				return mapError(err)
			}
		}
		if !ok {
			return question.ErrInvalidTaxonomy
		}
	}
	var hasSubskills bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM skills WHERE parent_skill_id=$1::uuid AND kind='sub' AND status='active')`, mainID).Scan(&hasSubskills); err != nil {
		return mapError(err)
	}
	if hasSubskills && subCount == 0 {
		return question.ErrInvalidTaxonomy
	}
	return nil
}

func (r *Repository) validateAssetsTx(ctx context.Context, tx pgx.Tx, command question.VersionCommand) error {
	return r.validateScopedAssetsTx(ctx, tx, command, "")
}

func (r *Repository) validateScopedAssetsTx(ctx context.Context, tx pgx.Tx, command question.VersionCommand, scope string) error {
	ids := make([]string, 0, len(command.Options)+1)
	if command.ImageAssetID != "" {
		ids = append(ids, command.ImageAssetID)
	}
	for _, option := range command.Options {
		if option.AssetID != "" {
			ids = append(ids, option.AssetID)
		}
	}
	for _, id := range ids {
		var ok bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(
            SELECT 1 FROM assets WHERE id=$1::uuid AND status='active' AND
             (object_key NOT LIKE $2 || '%' OR
              ($3 <> '' AND object_key=$3 || sha256 || '.webp' AND mime_type='image/webp' AND size_bytes>0 AND verified_at IS NOT NULL AND public_url IS NULL))
        )`, id, media.DraftFigurePrefix, scope).Scan(&ok); err != nil {
			return mapError(err)
		}
		if !ok {
			return question.ErrConflict
		}
	}
	return nil
}

func validateSchoolTx(ctx context.Context, tx pgx.Tx, schoolID string) error {
	var ok bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schools WHERE id=$1::uuid AND status='active')`, schoolID).Scan(&ok); err != nil {
		return mapError(err)
	}
	if !ok {
		return question.ErrConflict
	}
	return nil
}

// CanManageSchool authorizes school-bank administration, not personal teacher
// authorship. A current school role and its matching delegation are required;
// neither historical membership nor a stale delegation independently grants access.
func (r *Repository) CanManageSchool(ctx context.Context, userID, schoolID string) (bool, error) {
	var ok bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM schools s
			JOIN users u ON u.id=$1::uuid AND u.status='active'
			JOIN school_memberships sm ON sm.user_id=u.id AND sm.school_id=s.id AND sm.status='active'
			JOIN user_roles ur ON ur.user_id=u.id AND ur.role=sm.role
			JOIN school_contracts sc ON sc.school_id=s.id AND sc.status='active'
			WHERE s.id=$2::uuid AND s.status='active'
			  AND (sc.valid_from IS NULL OR sc.valid_from<=now())
			  AND (sc.valid_until IS NULL OR sc.valid_until>=now())
			  AND EXISTS(SELECT 1 FROM school_contract_modules bcm
			    WHERE bcm.contract_id=sc.id AND bcm.module_code='QUESTION_BANK' AND bcm.enabled)
			  AND EXISTS(SELECT 1 FROM school_contract_modules acm
			    WHERE acm.contract_id=sc.id AND acm.module_code='SCHOOL_ASSESSMENTS' AND acm.enabled)
			  AND CASE sm.role
			    WHEN 'school_admin' THEN EXISTS(
			      SELECT 1 FROM school_membership_permissions p
			      WHERE p.membership_id=sm.id AND p.permission='SCHOOL_ASSESSMENTS_MANAGE')
			    WHEN 'supervisor' THEN EXISTS(
			      SELECT 1 FROM school_supervisor_scopes ss
			      WHERE ss.school_id=s.id AND ss.supervisor_user_id=u.id AND ss.status='active'
			        AND (ss.scope_type='school' OR (ss.scope_type='class' AND EXISTS(
			          SELECT 1 FROM classes c WHERE c.id=ss.class_id AND c.school_id=s.id AND c.status='active'
			        )))
			    )
			    ELSE false
			  END
		)
	`, userID, schoolID).Scan(&ok)
	return ok, mapError(err)
}

func validateTeacherTx(ctx context.Context, tx pgx.Tx, userID string) error {
	var ok bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM users u JOIN user_roles ur ON ur.user_id=u.id
			WHERE u.id=$1::uuid AND u.status='active' AND ur.role='teacher'
		)
	`, userID).Scan(&ok); err != nil {
		return err
	}
	if !ok {
		return question.ErrConflict
	}
	return nil
}

func validateTeacherScopeTx(ctx context.Context, tx pgx.Tx, userID, pathID, subjectID string) error {
	if err := validateTeacherTx(ctx, tx, userID); err != nil {
		return err
	}
	var ok bool
	if err := tx.QueryRow(ctx, `
		SELECT
			EXISTS(
				SELECT 1
				FROM content_trainer_path_scopes ps
				JOIN paths p ON p.id=ps.path_id
				WHERE ps.user_id=$1::uuid AND ps.path_id=$2::uuid AND p.status='active'
			)
			OR EXISTS(
				SELECT 1
				FROM content_trainer_subject_scopes ss
				JOIN subjects s ON s.id=ss.subject_id
				WHERE ss.user_id=$1::uuid AND ss.subject_id=$3::uuid
				  AND s.path_id=$2::uuid AND s.status='active'
			)
	`, userID, pathID, subjectID).Scan(&ok); err != nil {
		return err
	}
	if !ok {
		return question.ErrConflict
	}
	return nil
}

func (r *Repository) loadOptions(ctx context.Context, questionID string, version int) ([]question.Option, error) {
	rows, err := r.db.Query(ctx, `
		SELECT option_index, option_text, COALESCE(asset_id::text,'')
		FROM question_options
		WHERE question_id=$1::uuid AND version=$2
		ORDER BY option_index
	`, questionID, version)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []question.Option{}
	for rows.Next() {
		var item question.Option
		if err := rows.Scan(&item.Index, &item.Text, &item.AssetID); err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, rows.Err()
}

func (r *Repository) writeAudit(ctx context.Context, tx pgx.Tx, event operations.AuditEvent) error {
	if r.audit == nil {
		return fmt.Errorf("questionbank audit writer is not configured")
	}
	return r.audit.WriteTx(ctx, tx, event)
}

func mapError(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return question.ErrNotFound
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		switch pgErr.Code {
		case "22P02":
			return question.ErrInvalidInput
		case "23505", "23503", "23514":
			return question.ErrConflict
		}
	}
	return err
}
