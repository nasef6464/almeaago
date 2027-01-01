package application

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	media "github.com/nasef6464/almeaago/internal/media/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

var ErrDryRunRequired = errors.New("successful dry run required")

type ImportRepository interface {
	ImportConflicts(ctx context.Context, questionCodes, sourceItemIDs, imageHashes []string) ([]question.ImportConflict, error)
	ValidateImportBatch(ctx context.Context, commands []question.ImportCommand) ([]question.ImportIssue, error)
	SaveImportPreflight(ctx context.Context, actorUserID, batchID, manifestHash string, requested int, report question.ImportResult, expiresAt time.Time) error
	WriteImportBatch(ctx context.Context, actorUserID, batchID, manifestHash string, commands []question.ImportCommand) (question.ImportBatch, error)
	GetImportBatch(ctx context.Context, batchID string) (question.ImportBatch, error)
	RollbackImportBatch(ctx context.Context, actorUserID, batchID string) (question.ImportBatch, error)
}

type ImportMediaResolver interface {
	Get(ctx context.Context, actor identity.User, assetID string) (media.Asset, error)
}

type ImportScopeValidator interface {
	CanAuthor(ctx context.Context, userID, pathID, subjectID string) (bool, error)
	CanReviewQuestions(ctx context.Context, userID, pathID, subjectID string) (bool, error)
}

type ImportTaxonomySnapshotter interface {
	AdminSnapshot(ctx context.Context) (string, error)
}

type ImportService struct {
	repo             ImportRepository
	media            ImportMediaResolver
	scope            ImportScopeValidator
	taxonomySnapshot ImportTaxonomySnapshotter
	validationTTL    time.Duration
}

func (s *ImportService) SetScopeValidator(scope ImportScopeValidator) {
	s.scope = scope
}

func (s *ImportService) SetTaxonomySnapshotter(snapshotter ImportTaxonomySnapshotter) {
	s.taxonomySnapshot = snapshotter
}

func NewImportService(
	repo ImportRepository,
	mediaResolver ImportMediaResolver,
	validationTTL time.Duration,
) *ImportService {
	return &ImportService{
		repo:          repo,
		media:         mediaResolver,
		validationTTL: validationTTL,
	}
}

type ImportBatchInput struct {
	AllowRepeatedImages bool              `json:"allowRepeatedImages,omitempty"`
	CollectionIDs       []string          `json:"collectionIds,omitempty"`
	AssignedTeacherID   string            `json:"assignedTeacherId,omitempty"`
	AssignedReviewerID  string            `json:"assignedReviewerId,omitempty"`
	TaxonomySnapshot    string            `json:"taxonomySnapshot,omitempty"`
	BatchID             string            `json:"batchId"`
	DryRun              bool              `json:"dryRun"`
	Items               []ImportItemInput `json:"items"`
}

type ImportItemInput struct {
	QuestionCode string       `json:"questionCode"`
	Version      VersionInput `json:"version"`
}

type importCropRect struct {
	X int `json:"x"`
	Y int `json:"y"`
	W int `json:"w"`
	H int `json:"h"`
}

type importSourceMeta struct {
	DocumentCode            string          `json:"documentCode"`
	SourceItemID            string          `json:"sourceItemId"`
	ImageHash               string          `json:"imageHash"`
	PDFPageIndex            int             `json:"pdfPageIndex"`
	PrintedPageNumber       int             `json:"printedPageNumber"`
	PrintedQuestionNumber   int             `json:"printedQuestionNumber"`
	SourcePageAssetID       string          `json:"sourcePageAssetId,omitempty"`
	SourcePageArchiveSHA256 string          `json:"sourcePageArchiveSha256,omitempty"`
	SourcePDFSHA256         string          `json:"sourcePdfSha256,omitempty"`
	SourcePageSHA256        string          `json:"sourcePageSha256,omitempty"`
	PDFPageNumber           int             `json:"pdfPageNumber,omitempty"`
	PDFPageCount            int             `json:"pdfPageCount,omitempty"`
	SourcePageWidth         int             `json:"sourcePageWidth,omitempty"`
	SourcePageHeight        int             `json:"sourcePageHeight,omitempty"`
	CropWidth               int             `json:"cropWidth,omitempty"`
	CropHeight              int             `json:"cropHeight,omitempty"`
	CropRect                *importCropRect `json:"cropRect,omitempty"`
}

type SimilarityCandidate struct {
	QuestionID   string `json:"questionId"`
	QuestionCode string `json:"questionCode"`
	DHash        string `json:"dhash,omitempty"`
	ImageHash    string `json:"imageHash,omitempty"`
	SourceItemID string `json:"sourceItemId,omitempty"`
}

type SimilarityCandidatePage struct {
	Items             []SimilarityCandidate `json:"items"`
	TotalQuestions    int                   `json:"totalQuestions"`
	WithDHashCount    int                   `json:"withDHashCount"`
	MissingDHashCount int                   `json:"missingDHashCount"`
	ScannedCount      int                   `json:"scannedCount"`
	HasMore           bool                  `json:"hasMore"`
	NextOffset        int                   `json:"nextOffset"`
}

type SimilarityCandidateRepository interface {
	ListImportSimilarityCandidates(ctx context.Context, pathID, subjectID string, limit, offset int) (SimilarityCandidatePage, error)
}

func (s *ImportService) ListSimilarityCandidates(ctx context.Context, actor identity.User, pathID, subjectID string, limit, offset int) (SimilarityCandidatePage, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return SimilarityCandidatePage{}, ErrForbidden
	}
	if !validUUID(strings.TrimSpace(pathID)) || !validUUID(strings.TrimSpace(subjectID)) {
		return SimilarityCandidatePage{}, ErrInvalidInput
	}
	if limit <= 0 || limit > 100 {
		limit = 100
	}
	if offset < 0 {
		offset = 0
	}
	repo, ok := s.repo.(SimilarityCandidateRepository)
	if !ok {
		return SimilarityCandidatePage{Items: []SimilarityCandidate{}}, nil
	}
	return repo.ListImportSimilarityCandidates(ctx, strings.TrimSpace(pathID), strings.TrimSpace(subjectID), limit, offset)
}

func (s *ImportService) Import(ctx context.Context, actor identity.User, input ImportBatchInput) (question.ImportResult, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return question.ImportResult{}, ErrForbidden
	}
	batchID := normalizeBatchID(input.BatchID)
	if !validBatchID(batchID) || len(input.Items) < 1 || len(input.Items) > 100 {
		return question.ImportResult{}, ErrInvalidInput
	}
	if s.media == nil || s.repo == nil {
		return question.ImportResult{}, errors.New("question import dependencies are not configured")
	}

	collectionIDs, err := normalizeCollectionIDs(input.CollectionIDs)
	if err != nil {
		return question.ImportResult{}, err
	}
	assignedTeacherID := strings.TrimSpace(input.AssignedTeacherID)
	assignedReviewerID := strings.TrimSpace(input.AssignedReviewerID)
	if (assignedTeacherID != "" && !validUUID(assignedTeacherID)) || (assignedReviewerID != "" && !validUUID(assignedReviewerID)) {
		return question.ImportResult{}, ErrInvalidInput
	}
	if assignedTeacherID != "" && assignedReviewerID != "" && assignedTeacherID == assignedReviewerID {
		return question.ImportResult{}, ErrInvalidInput
	}
	result := question.ImportResult{
		BatchID:       batchID,
		Requested:     len(input.Items),
		QuestionCodes: make([]string, 0, len(input.Items)),
		Issues:        []question.ImportIssue{},
		Conflicts:     []question.ImportConflict{},
	}

	snapshot := strings.TrimSpace(input.TaxonomySnapshot)
	if s.taxonomySnapshot != nil {
		current, snapErr := s.taxonomySnapshot.AdminSnapshot(ctx)
		if snapErr != nil {
			return question.ImportResult{}, snapErr
		}
		if snapshot == "" || snapshot != current {
			result.Status = "INVALID"
			result.Mode = mode(input.DryRun)
			result.Issues = append(result.Issues, importIssue(-1, "", "TAXONOMY_SNAPSHOT_MISMATCH", "taxonomy snapshot is missing or stale; re-download the export kit and dry-run again"))
			return result, nil
		}
	}

	commands := make([]question.ImportCommand, 0, len(input.Items))
	codes := make([]string, 0, len(input.Items))
	sourceIDs := make([]string, 0, len(input.Items))
	hashes := make([]string, 0, len(input.Items))
	seenCodes := map[string]bool{}
	seenSources := map[string]bool{}
	seenHashes := map[string]bool{}

	for index, item := range input.Items {
		command, issue := s.normalizeImportItem(ctx, actor, batchID, index, item)
		if issue != nil {
			result.Issues = append(result.Issues, *issue)
			continue
		}
		command.Create.CollectionIDs = collectionIDs
		command.Create.AssignedTeacherID = assignedTeacherID
		command.Create.AssignedReviewerID = assignedReviewerID
		command.AllowRepeatedImage = input.AllowRepeatedImages
		if s.scope != nil && assignedTeacherID != "" {
			ok, scopeErr := s.scope.CanAuthor(ctx, assignedTeacherID, command.Create.PathID, command.Create.SubjectID)
			if scopeErr != nil {
				return question.ImportResult{}, scopeErr
			}
			if !ok {
				return question.ImportResult{}, question.ErrConflict
			}
		}
		if s.scope != nil && assignedReviewerID != "" {
			ok, scopeErr := s.scope.CanReviewQuestions(ctx, assignedReviewerID, command.Create.PathID, command.Create.SubjectID)
			if scopeErr != nil {
				return question.ImportResult{}, scopeErr
			}
			if !ok {
				return question.ImportResult{}, question.ErrConflict
			}
		}
		code := command.Create.QuestionCode
		sourceID := command.Provenance.SourceItemID
		imageHash := command.Provenance.ImageHash
		result.QuestionCodes = append(result.QuestionCodes, code)

		duplicate := false
		if seenCodes[code] {
			result.Issues = append(result.Issues, importIssue(index, code, "DUPLICATE_QUESTION_CODE", "questionCode is duplicated inside the batch"))
			duplicate = true
		}
		if seenSources[sourceID] {
			result.Issues = append(result.Issues, importIssue(index, code, "DUPLICATE_SOURCE_ITEM_ID", "sourceItemId is duplicated inside the batch"))
			duplicate = true
		}
		if !command.AllowRepeatedImage && imageHash != "" && seenHashes[imageHash] {
			result.Issues = append(result.Issues, importIssue(index, code, "DUPLICATE_IMAGE_HASH", "imageHash is duplicated inside the batch"))
			duplicate = true
		}
		seenCodes[code], seenSources[sourceID] = true, true
		if imageHash != "" {
			seenHashes[imageHash] = true
		}
		if duplicate {
			continue
		}
		codes = append(codes, code)
		sourceIDs = append(sourceIDs, sourceID)
		if !command.AllowRepeatedImage && imageHash != "" {
			hashes = append(hashes, imageHash)
		}
		commands = append(commands, command)
	}
	result.Prepared = len(commands)
	if len(result.Issues) > 0 || len(commands) != len(input.Items) {
		result.Status = "INVALID"
		result.Mode = mode(input.DryRun)
		return result, nil
	}

	conflicts, err := s.repo.ImportConflicts(ctx, codes, sourceIDs, hashes)
	if err != nil {
		return question.ImportResult{}, err
	}
	if len(conflicts) > 0 {
		result.Status = "CONFLICT"
		result.Mode = mode(input.DryRun)
		result.Conflicts = conflicts
		return result, nil
	}

	taxonomyIssues, err := s.repo.ValidateImportBatch(ctx, commands)
	if err != nil {
		return question.ImportResult{}, err
	}
	if len(taxonomyIssues) > 0 {
		result.Status = "INVALID"
		result.Mode = mode(input.DryRun)
		result.Issues = append(result.Issues, taxonomyIssues...)
		return result, nil
	}

	digest, err := importDigest(batchID, snapshot, commands)
	if err != nil {
		return question.ImportResult{}, err
	}
	if input.DryRun {
		stems := make([]question.StemDuplicateInput, len(commands))
		for i, command := range commands {
			stems[i] = question.StemDuplicateInput{PathID: strings.ToLower(command.Create.PathID), SubjectID: strings.ToLower(command.Create.SubjectID), Text: command.Create.Version.TextContent}
		}
		duplicateRepository, _ := s.repo.(StemDuplicateRepository)
		result.Warnings, result.WarningsUnavailable = stemWarnings(ctx, duplicateRepository, stems, "")
		result.Status = "PASS"
		result.Mode = "DRY_RUN"
		if err := s.repo.SaveImportPreflight(
			ctx,
			actor.ID,
			batchID,
			digest,
			len(commands),
			result,
			time.Now().UTC().Add(s.validationTTL),
		); err != nil {
			return question.ImportResult{}, err
		}
		return result, nil
	}

	batch, err := s.repo.WriteImportBatch(ctx, actor.ID, batchID, digest, commands)
	if errors.Is(err, question.ErrImportPreflight) {
		return question.ImportResult{}, ErrDryRunRequired
	}
	if err != nil {
		return question.ImportResult{}, err
	}
	result.Status = "IMPORTED"
	result.Mode = "WRITE"
	result.Inserted = batch.InsertedCount
	result.Batch = &batch
	return result, nil
}

func (s *ImportService) GetBatch(ctx context.Context, actor identity.User, batchID string) (question.ImportBatch, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return question.ImportBatch{}, ErrForbidden
	}
	batchID = normalizeBatchID(batchID)
	if !validBatchID(batchID) {
		return question.ImportBatch{}, ErrInvalidInput
	}
	return s.repo.GetImportBatch(ctx, batchID)
}

func (s *ImportService) Rollback(ctx context.Context, actor identity.User, batchID string) (question.ImportBatch, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return question.ImportBatch{}, ErrForbidden
	}
	batchID = normalizeBatchID(batchID)
	if !validBatchID(batchID) {
		return question.ImportBatch{}, ErrInvalidInput
	}
	return s.repo.RollbackImportBatch(ctx, actor.ID, batchID)
}

func (s *ImportService) normalizeImportItem(
	ctx context.Context,
	actor identity.User,
	batchID string,
	index int,
	item ImportItemInput,
) (question.ImportCommand, *question.ImportIssue) {
	code := strings.ToUpper(strings.TrimSpace(item.QuestionCode))
	var source importSourceMeta
	if len(item.Version.SourceMeta) == 0 || json.Unmarshal(item.Version.SourceMeta, &source) != nil {
		issue := importIssue(index, code, "INVALID_SOURCE_META", "canonical sourceMeta is required")
		return question.ImportCommand{}, &issue
	}
	hasImage := strings.TrimSpace(item.Version.ImageAssetID) != ""
	source.DocumentCode = strings.ToUpper(strings.TrimSpace(source.DocumentCode))
	source.SourceItemID = strings.ToUpper(strings.TrimSpace(source.SourceItemID))
	source.ImageHash = strings.ToLower(strings.TrimSpace(source.ImageHash))
	if !validDocumentCode(source.DocumentCode) || source.PrintedPageNumber < 1 ||
		source.PrintedQuestionNumber < 0 || (hasImage && source.PDFPageIndex < 1) || (!hasImage && source.PDFPageIndex < 0) ||
		(source.ImageHash != "" && !validSHA256Hex(source.ImageHash)) ||
		(!hasImage && (len(source.SourceItemID) < 3 || len(source.SourceItemID) > 200)) {
		issue := importIssue(index, code, "INVALID_SOURCE_IDENTITY", "source coordinates or imageHash are invalid")
		return question.ImportCommand{}, &issue
	}
	if source.SourcePDFSHA256 != "" && !validSHA256Hex(strings.ToLower(strings.TrimSpace(source.SourcePDFSHA256))) {
		issue := importIssue(index, code, "INVALID_SOURCE_PDF_HASH", "sourcePdfSha256 must be a valid 64-char sha256 hex")
		return question.ImportCommand{}, &issue
	}
	if source.SourcePageSHA256 != "" && !validSHA256Hex(strings.ToLower(strings.TrimSpace(source.SourcePageSHA256))) {
		issue := importIssue(index, code, "INVALID_SOURCE_PAGE_HASH", "sourcePageSha256 must be a valid 64-char sha256 hex")
		return question.ImportCommand{}, &issue
	}
	if source.PDFPageCount > 0 && (source.PDFPageNumber < 1 || source.PDFPageNumber > source.PDFPageCount) {
		issue := importIssue(index, code, "INVALID_PDF_PAGE_RANGE", "pdfPageNumber must be within 1..pdfPageCount")
		return question.ImportCommand{}, &issue
	}
	if source.CropRect != nil {
		if source.CropRect.X < 0 || source.CropRect.Y < 0 || source.CropRect.W <= 0 || source.CropRect.H <= 0 {
			issue := importIssue(index, code, "INVALID_CROP_RECT", "cropRect coordinates and dimensions must be valid")
			return question.ImportCommand{}, &issue
		}
		if source.SourcePageWidth > 0 && source.SourcePageHeight > 0 &&
			(source.CropRect.X+source.CropRect.W > source.SourcePageWidth || source.CropRect.Y+source.CropRect.H > source.SourcePageHeight) {
			issue := importIssue(index, code, "CROP_RECT_OUT_OF_BOUNDS", "cropRect exceeds sourcePageWidth/sourcePageHeight")
			return question.ImportCommand{}, &issue
		}
		if (source.CropWidth > 0 && source.CropWidth != source.CropRect.W) ||
			(source.CropHeight > 0 && source.CropHeight != source.CropRect.H) {
			issue := importIssue(index, code, "CROP_DIMENSIONS_MISMATCH", "cropWidth/cropHeight must match cropRect dimensions")
			return question.ImportCommand{}, &issue
		}
	}

	canonicalSuffix := fmt.Sprintf(
		"-%s-P%03d-Q%02d",
		source.DocumentCode,
		source.PrintedPageNumber,
		source.PrintedQuestionNumber,
	)
	prefix := strings.TrimSuffix(code, canonicalSuffix)
	if prefix == code || prefix == "" || strings.HasPrefix(prefix, "-") || strings.HasSuffix(prefix, "-") || len(prefix) > 64 {
		issue := importIssue(index, code, "QUESTION_CODE_MISMATCH", "questionCode must have a path-subject prefix and the canonical source suffix: "+strings.TrimPrefix(canonicalSuffix, "-"))
		return question.ImportCommand{}, &issue
	}
	expectedSourceID := fmt.Sprintf(
		"%s-PDF%03d-P%03d-N%02d",
		source.DocumentCode,
		source.PDFPageIndex,
		source.PrintedPageNumber,
		source.PrintedQuestionNumber,
	)
	if hasImage && source.SourceItemID != expectedSourceID {
		issue := importIssue(index, code, "SOURCE_ITEM_MISMATCH", "sourceItemId must match canonical source identity: "+expectedSourceID)
		return question.ImportCommand{}, &issue
	}

	versionInput := item.Version
	versionInput.Source = "imported"
	versionInput.SourceMeta = normalizeImportSourceMeta(item.Version.SourceMeta, source, batchID)
	version, err := normalizeVersion(versionInput)
	if err != nil {
		if errors.Is(err, ErrDuplicateChoice) {
			issue := importIssue(index, code, "DUPLICATE_CHOICE", "duplicate visible choices")
			return question.ImportCommand{}, &issue
		}
		if errors.Is(err, ErrOptionTooLong) {
			issue := importIssue(index, code, "OPTION_TOO_LONG", fmt.Sprintf("option exceeds %d UTF-8 bytes", OptionMaxBytes))
			return question.ImportCommand{}, &issue
		}
		if errors.Is(err, ErrRevisionNoteTooLong) {
			issue := importIssue(index, code, "REVISION_NOTE_TOO_LONG", fmt.Sprintf("revisionNote exceeds %d UTF-8 bytes", RevisionNoteMaxBytes))
			return question.ImportCommand{}, &issue
		}
		issue := importIssue(index, code, "INVALID_QUESTION", "question version validation failed")
		return question.ImportCommand{}, &issue
	}
	if err := validatePublishable(question.Question{
		Version: question.QuestionVersion{
			QuestionType: version.QuestionType, ImageAssetID: version.ImageAssetID,
			Explanation: version.Explanation, OptionsEmbeddedInImage: version.OptionsEmbeddedInImage,
			CorrectOptionIndex: version.CorrectOptionIndex, AIContext: version.AIContext,
		},
		Options: version.Options,
	}); err != nil {
		issue := importIssue(index, code, "NOT_READY_FOR_REVIEW", "question is not ready for review: "+err.Error())
		return question.ImportCommand{}, &issue
	}
	if version.ImageAssetID != "" {
		if !validSHA256Hex(source.ImageHash) {
			issue := importIssue(index, code, "INVALID_SOURCE_IDENTITY", "imageHash is required for an image question")
			return question.ImportCommand{}, &issue
		}
		asset, err := s.media.Get(ctx, actor, version.ImageAssetID)
		if err != nil {
			issue := importIssue(index, code, "MEDIA_NOT_VERIFIED", "image asset is not available")
			return question.ImportCommand{}, &issue
		}
		expectedKey := "questions/v2/" + code + "/" + source.ImageHash + ".webp"
		if asset.Status != media.StatusActive || asset.MimeType != "image/webp" ||
			!strings.EqualFold(asset.SHA256, source.ImageHash) || asset.ObjectKey != expectedKey {
			issue := importIssue(index, code, "MEDIA_IDENTITY_MISMATCH", "verified image asset does not match questionCode/imageHash")
			return question.ImportCommand{}, &issue
		}
	}
	if source.SourcePageAssetID != "" {
		srcAsset, srcErr := s.media.Get(ctx, actor, strings.TrimSpace(source.SourcePageAssetID))
		if srcErr != nil {
			issue := importIssue(index, code, "SOURCE_PAGE_MEDIA_NOT_VERIFIED", "source page asset is not available")
			return question.ImportCommand{}, &issue
		}
		if srcAsset.Status != media.StatusActive || srcAsset.PublicURL != "" || !strings.HasPrefix(srcAsset.ObjectKey, "question-sources/v2/") {
			issue := importIssue(index, code, "SOURCE_PAGE_MEDIA_INVALID", "source page asset must be an active private question-sources/v2 asset")
			return question.ImportCommand{}, &issue
		}
		expectedArchiveSHA := strings.ToLower(strings.TrimSpace(source.SourcePageArchiveSHA256))
		pdfSHA := strings.ToLower(strings.TrimSpace(source.SourcePDFSHA256))
		if srcAsset.MimeType == "application/pdf" && pdfSHA != "" && expectedArchiveSHA != "" && pdfSHA != expectedArchiveSHA {
			issue := importIssue(index, code, "SOURCE_ARCHIVE_HASH_CONFLICT", "sourcePdfSha256 and sourcePageArchiveSha256 must match")
			return question.ImportCommand{}, &issue
		}
		if expectedArchiveSHA == "" && srcAsset.MimeType == "application/pdf" {
			expectedArchiveSHA = pdfSHA
		}
		if expectedArchiveSHA != "" && !strings.EqualFold(srcAsset.SHA256, expectedArchiveSHA) {
			issue := importIssue(index, code, "SOURCE_PAGE_HASH_MISMATCH", "source page asset sha256 does not match provenance")
			return question.ImportCommand{}, &issue
		}
	}

	create := question.CreateCommand{
		QuestionCode: code,
		PathID:       version.PathID,
		SubjectID:    version.SubjectID,
		OwnerType:    question.OwnerPlatform,
		Version:      version,
		SkillLinks:   append([]question.SkillLink(nil), version.SkillLinks...),
	}
	return question.ImportCommand{
		Create: create,
		Provenance: question.ImportProvenance{
			DocumentCode:          source.DocumentCode,
			SourceItemID:          source.SourceItemID,
			ImageHash:             source.ImageHash,
			PDFPageIndex:          source.PDFPageIndex,
			PrintedPageNumber:     source.PrintedPageNumber,
			PrintedQuestionNumber: source.PrintedQuestionNumber,
		},
	}, nil
}

func normalizeImportSourceMeta(raw json.RawMessage, source importSourceMeta, batchID string) json.RawMessage {
	var values map[string]any
	if json.Unmarshal(raw, &values) != nil || values == nil {
		values = map[string]any{}
	}
	values["documentCode"] = source.DocumentCode
	values["sourceItemId"] = source.SourceItemID
	if source.ImageHash != "" {
		values["imageHash"] = source.ImageHash
	}
	if source.PDFPageIndex > 0 {
		values["pdfPageIndex"] = source.PDFPageIndex
	}
	values["printedPageNumber"] = source.PrintedPageNumber
	values["printedQuestionNumber"] = source.PrintedQuestionNumber
	values["importBatchId"] = batchID
	normalized, _ := json.Marshal(values)
	return normalized
}

func importDigest(batchID, taxonomySnapshot string, commands []question.ImportCommand) (string, error) {
	raw, err := json.Marshal(struct {
		BatchID          string                   `json:"batchId"`
		TaxonomySnapshot string                   `json:"taxonomySnapshot,omitempty"`
		Commands         []question.ImportCommand `json:"commands"`
	}{BatchID: batchID, TaxonomySnapshot: taxonomySnapshot, Commands: commands})
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:]), nil
}

func importIssue(index int, code, issueCode, message string) question.ImportIssue {
	return question.ImportIssue{Index: index, QuestionCode: code, Code: issueCode, Message: message}
}

func mode(dryRun bool) string {
	if dryRun {
		return "DRY_RUN"
	}
	return "WRITE"
}

func normalizeBatchID(value string) string {
	return strings.ToUpper(strings.TrimSpace(value))
}

func validBatchID(value string) bool {
	if len(value) < 8 || len(value) > 160 {
		return false
	}
	for index, ch := range value {
		if (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '.' || ch == '_' || ch == '-' {
			if index == 0 && (ch == '.' || ch == '_' || ch == '-') {
				return false
			}
			continue
		}
		return false
	}
	return true
}

func validDocumentCode(value string) bool {
	if value == "" || len(value) > 80 {
		return false
	}
	for _, ch := range value {
		if (ch >= 'A' && ch <= 'Z') || (ch >= '0' && ch <= '9') || ch == '_' || ch == '-' {
			continue
		}
		return false
	}
	return true
}

func validSHA256Hex(value string) bool {
	if len(value) != 64 {
		return false
	}
	for _, ch := range value {
		if (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') {
			continue
		}
		return false
	}
	return true
}
