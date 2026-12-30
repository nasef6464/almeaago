package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"

	"github.com/jackc/pgx/v5"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"github.com/nasef6464/almeaago/internal/shared/questionpresentation"
)

// DirectorCreateAssessment never invokes the platform-wide assessment creator:
// school-owned publication and explicit school audiences have separate rules.
func (r *Repository) DirectorCreateAssessment(
	ctx context.Context,
	actorUserID, schoolID string,
	input org.DirectorAssessmentCreate,
) (org.DirectorAssessmentCreated, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return org.DirectorAssessmentCreated{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	created, err := createDirectorAssessmentTx(ctx, tx, r.audit, actorUserID, schoolID, input)
	if err != nil {
		return org.DirectorAssessmentCreated{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return org.DirectorAssessmentCreated{}, err
	}
	return created, nil
}

func (r *Repository) DirectorAssessmentQuestions(
	ctx context.Context,
	actorUserID, schoolID, pathID, subjectID, search string,
	page, limit int,
) (org.DirectorAssessmentQuestionPage, error) {
	return listDirectorAssessmentQuestions(ctx, r.db, actorUserID, schoolID, pathID, subjectID, search, page, limit)
}

type directorAssessmentQueryer interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

func listDirectorAssessmentQuestions(ctx context.Context, q directorAssessmentQueryer, actorUserID, schoolID, pathID, subjectID, search string, page, limit int) (org.DirectorAssessmentQuestionPage, error) {
	rows, err := q.Query(ctx, `
		WITH RECURSIVE `+SchoolPathLicenseCTE("$3::uuid")+`
		SELECT p.id::text,p.question_code,qv.text_content,qv.question_type,
		       COALESCE(a.public_url,''),qv.image_alt,p.version,
		       COALESCE(path.code,''),COALESCE(qv.image_asset_id::text,''),qv.options_embedded_in_image,
		       jsonb_build_object('learnerPresentation',qv.source_meta->'learnerPresentation')
		FROM published_question_revisions p
		JOIN question_versions qv ON qv.question_id=p.id AND qv.version=p.version
		LEFT JOIN assets a ON a.id=qv.image_asset_id AND a.status='active'
		LEFT JOIN paths path ON path.id=p.path_id
		WHERE p.path_id=$3::uuid AND p.subject_id=$4::uuid
		  AND (p.owner_type='platform' OR (p.owner_type='school' AND p.owner_id=$1::uuid))
		  AND qv.question_type IN ('mcq','true_false') AND qv.correct_option_index IS NOT NULL
		  AND ($5='' OR p.question_code ILIKE '%'||$5||'%' OR qv.text_content ILIKE '%'||$5||'%')
		  AND EXISTS (
		    SELECT 1 FROM schools s
		    JOIN school_memberships sm ON sm.school_id=s.id
		    JOIN school_membership_permissions smp ON smp.membership_id=sm.id
		    JOIN school_contracts sc ON sc.school_id=s.id
		    JOIN school_contract_modules scm ON scm.contract_id=sc.id
		    WHERE s.id=$1::uuid AND s.status='active'
		      AND sm.user_id=$2::uuid AND sm.role='school_admin' AND sm.status='active'
		      AND smp.permission='SCHOOL_ASSESSMENTS_MANAGE'
		      AND sc.status='active'
		      AND (sc.valid_from IS NULL OR sc.valid_from<=now())
		      AND (sc.valid_until IS NULL OR sc.valid_until>=now())
		      AND scm.module_code='SCHOOL_ASSESSMENTS' AND scm.enabled=true
		      AND EXISTS(SELECT 1 FROM lineage) AND `+SchoolPathLicenseMetadataSQL("sc.metadata")+`
		  )
		ORDER BY p.question_code,p.id
		LIMIT $6 OFFSET $7
	`, schoolID, actorUserID, pathID, subjectID, search, limit+1, (page-1)*limit)
	if err != nil {
		return org.DirectorAssessmentQuestionPage{}, err
	}
	defer rows.Close()
	result := org.DirectorAssessmentQuestionPage{Items: make([]org.DirectorAssessmentQuestion, 0, limit)}
	for rows.Next() {
		var row org.DirectorAssessmentQuestion
		var presentationJSON json.RawMessage
		if err := rows.Scan(&row.ID, &row.QuestionCode, &row.Text, &row.Type, &row.ImageURL, &row.ImageAlt, &row.CurrentVersion,
			&row.PathCode, &row.ImageAssetID, &row.OptionsEmbeddedInImage, &presentationJSON); err != nil {
			return org.DirectorAssessmentQuestionPage{}, err
		}
		if len(result.Items) == limit {
			result.HasMore = true
			break
		}
		// Reuse the same public, validated projection as QuestionBank.
		// Invalid historical metadata is omitted; never return raw source_meta.
		row.LearnerPresentation, _ = questionpresentation.ParseLearnerPresentation(presentationJSON)
		result.Items = append(result.Items, row)
	}
	return result, rows.Err()
}

func directorAssessmentFingerprint(write org.DirectorAssessmentCreate) (string, error) {
	// Stable typed serialization: question order is significant and normalized by
	// the application layer before reaching the transaction.
	kind := ""
	if write.AssessmentKind == "mock" {
		kind = "mock"
	}
	// Legacy normal exam fingerprints are unchanged: defaults are omitted.
	normalMode, feedbackMode := "", ""
	if write.NormalMode == "practice" {
		normalMode = "practice"
		if write.PracticeFeedbackMode == "after_answer" {
			feedbackMode = "after_answer"
		}
	}
	data, err := json.Marshal(struct {
		Title                 string                               `json:"title"`
		ClassID               string                               `json:"classId"`
		ClassIDs              []string                             `json:"classIds,omitempty"`
		StudentIDs            []string                             `json:"studentIds,omitempty"`
		TargetScope           string                               `json:"targetScope"`
		PathID                string                               `json:"pathId"`
		SubjectID             string                               `json:"subjectId"`
		QuestionIDs           []string                             `json:"questionIds"`
		Settings              *org.DirectorAssessmentSettings      `json:"settings,omitempty"`
		AssessmentKind        string                               `json:"assessmentKind,omitempty"`
		MockCategory          string                               `json:"mockCategory,omitempty"`
		MockTargetScore       *float64                             `json:"mockTargetScore,omitempty"`
		MockStrictSectionLock *bool                                `json:"mockStrictSectionLock,omitempty"`
		MockPresentationMode  string                               `json:"mockPresentationMode,omitempty"`
		Sections              []org.DirectorAssessmentSectionInput `json:"sections,omitempty"`
		NormalMode            string                               `json:"normalMode,omitempty"`
		PracticeFeedbackMode  string                               `json:"practiceFeedbackMode,omitempty"`
	}{
		write.Title, write.ClassID, write.ClassIDs, write.StudentIDs, write.TargetScope,
		write.PathID, write.SubjectID, write.QuestionIDs, write.Settings,
		kind, write.MockCategory, write.MockTargetScore, write.MockStrictSectionLock, write.MockPresentationMode, write.Sections, normalMode, feedbackMode,
	})
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:]), nil
}

func createDirectorAssessmentTx(
	ctx context.Context,
	tx pgx.Tx,
	audit AuditWriter,
	actorUserID, schoolID string,
	input org.DirectorAssessmentCreate,
) (org.DirectorAssessmentCreated, error) {
	var empty org.DirectorAssessmentCreated
	if audit == nil {
		return empty, errAuditWriterUnavailable
	}
	fingerprint, err := directorAssessmentFingerprint(input)
	if err != nil {
		return empty, err
	}
	step := &directorAssessmentCreateStep{
		ctx:         ctx,
		tx:          tx,
		audit:       audit,
		actorUserID: actorUserID,
		schoolID:    schoolID,
		fingerprint: fingerprint,
		input:       input,
	}
	if err := step.authorize(); err != nil {
		return empty, err
	}
	replay, err := step.reserveRequest()
	if err != nil {
		return empty, err
	}
	if replay != nil {
		return *replay, nil
	}
	if err := step.lockAudience(); err != nil {
		return empty, err
	}
	if err := step.lockScope(); err != nil {
		return empty, err
	}
	versions, sectionVersions, err := step.lockQuestionVersions()
	if err != nil {
		return empty, err
	}
	assessmentID, err := step.insertAssessment()
	if err != nil {
		return empty, err
	}
	if err := step.insertVersion(assessmentID, versions, sectionVersions); err != nil {
		return empty, err
	}
	assignmentID, err := step.insertAssignment(assessmentID)
	if err != nil {
		return empty, err
	}
	if err := step.linkAudience(assignmentID); err != nil {
		return empty, err
	}
	if err := step.linkRequest(assessmentID); err != nil {
		return empty, err
	}
	if err := step.writeAudit(assessmentID); err != nil {
		return empty, err
	}
	return org.DirectorAssessmentCreated{
		AssessmentID:   assessmentID,
		Title:          input.Title,
		ClassID:        input.ClassID,
		ClassIDs:       input.ClassIDs,
		StudentIDs:     input.StudentIDs,
		TargetScope:    input.TargetScope,
		AssessmentKind: input.AssessmentKind,
	}, nil
}
