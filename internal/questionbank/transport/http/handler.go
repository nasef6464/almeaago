package questionhttp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"

	"github.com/go-chi/chi/v5"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type Authenticator interface {
	Authenticate(ctx context.Context, rawToken string) (identityapp.Authenticated, error)
	VerifyCSRF(auth identityapp.Authenticated, rawToken string) error
}

type Options struct {
	Import *questionapp.ImportService
}

type Handler struct {
	service       *questionapp.Service
	importService *questionapp.ImportService
	auth          Authenticator
}

func New(service *questionapp.Service, auth Authenticator, options ...Options) http.Handler {
	h := &Handler{service: service, auth: auth}
	if len(options) > 0 {
		h.importService = options[0].Import
	}
	r := chi.NewRouter()
	r.Get("/", h.staffList)
	r.Post("/", h.create)
	r.Post("/create-reservations", h.reserveCreation)
	r.Post("/duplicate-stem-preflight", h.duplicateStemPreflight)
	r.Get("/coverage", h.coverage)
	r.Get("/collections", h.listCollections)
	r.Get("/collection-catalog", h.collectionCatalog)
	r.Post("/collections", h.saveCollection)
	r.Put("/collections/{collectionId}", h.saveCollection)
	r.Post("/collections/{collectionId}/members", h.changeCollectionMembers)
	r.Get("/collections/{collectionId}/members/filter", h.changeMatchingCollectionMembers)
	r.Post("/collections/{collectionId}/members/filter", h.changeMatchingCollectionMembers)
	r.Get("/{id}/collections", h.getCollectionsForQuestion)
	r.Put("/{id}/collections", h.setCollectionsForQuestion)
	r.Get("/classroom-templates", h.listClassroomTemplates)
	r.Post("/classroom-templates", h.createClassroomTemplate)
	r.Delete("/classroom-templates/{id}", h.deleteClassroomTemplate)
	r.Get("/{id}", h.learnerGet)
	r.Get("/{id}/staff", h.staffGet)
	r.Get("/{id}/section", h.getQuestionSection)
	r.Put("/{id}/section", h.setQuestionSection)
	r.Post("/{id}/versions", h.appendVersion)
	r.Patch("/{id}/workflow", h.setWorkflow)
	r.Patch("/{id}/assignment", h.setAssignment)
	r.Delete("/{id}", h.deleteQuestion)
	r.Post("/bulk-delete", h.bulkDeleteQuestions)
	if h.importService != nil {
		r.Post("/import-batches", h.importBatch)
		// batchCode, not batchId: the import batch identifier is a text code
		// (8-160 chars), and the platform UUID guard rejects non-UUID values
		// for id-like path parameter names before the handler runs.
		r.Get("/import-batches/{batchCode}", h.getImportBatch)
		r.Post("/import-batches/{batchCode}/rollback", h.rollbackImportBatch)
		r.Get("/import-similarity-candidates", h.listImportSimilarityCandidates)
	}
	return r
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input questionapp.CreateInput
	if !decodeJSON(w, r, &input) {
		return
	}
	row, err := h.service.Create(r.Context(), auth.User, input)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"question": presentStaff(row)})
}

func (h *Handler) appendVersion(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		ExpectedCurrentVersion int                      `json:"expectedCurrentVersion"`
		Version                questionapp.VersionInput `json:"version"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	row, err := h.service.AppendVersion(r.Context(), auth.User, chi.URLParam(r, "id"), payload.ExpectedCurrentVersion, payload.Version)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"question": presentStaff(row)})
}

func (h *Handler) setAssignment(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input questionapp.AssignmentInput
	if !decodeJSON(w, r, &input) {
		return
	}
	row, err := h.service.SetAssignment(r.Context(), auth.User, chi.URLParam(r, "id"), input)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"question": presentStaff(row)})
}

func (h *Handler) setWorkflow(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input questionapp.WorkflowInput
	if !decodeJSON(w, r, &input) {
		return
	}
	result, err := h.service.SetWorkflowResult(r.Context(), auth.User, chi.URLParam(r, "id"), input)
	if err != nil {
		if errors.Is(err, questionapp.ErrAuthorNotification) {
			// The rejection is saved; say so and return its state.
			writeJSON(w, http.StatusBadGateway, map[string]any{
				"question": presentStaff(result.Question), "authorNotified": false,
				"message": "الرفض اتحفظ، والإشعار ما اتبعتش. المؤلف هيرى ملاحظات المراجعة عند فتح السؤال.",
			})
			return
		}
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"question": presentStaff(result.Question), "authorNotified": result.AuthorNotified})
}

func (h *Handler) staffGet(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	row, err := h.service.StaffGet(r.Context(), auth.User, chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"question": presentStaff(row)})
}

func (h *Handler) learnerGet(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	row, err := h.service.LearnerGet(r.Context(), auth.User, chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"question": presentLearner(row)})
}

func (h *Handler) authenticate(w http.ResponseWriter, r *http.Request, csrf bool) (identityapp.Authenticated, bool) {
	if h.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	auth, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Authentication required"})
		return identityapp.Authenticated{}, false
	}
	if csrf {
		if err := h.auth.VerifyCSRF(auth, identitysession.CSRFToken(r)); err != nil {
			writeJSON(w, http.StatusForbidden, map[string]string{"message": "Invalid CSRF token"})
			return identityapp.Authenticated{}, false
		}
	}
	return auth, true
}

func presentStaff(row question.Question) map[string]any {
	learnerPresentation, _ := question.ParseLearnerPresentation(row.Version.SourceMeta)
	return map[string]any{
		"id": row.ID, "questionCode": row.QuestionCode, "currentVersion": row.CurrentVersion,
		"workflowStatus": row.WorkflowStatus, "ownerType": row.OwnerType, "ownerId": row.OwnerID,
		"pathId": row.PathID, "pathCode": row.PathCode, "subjectId": row.SubjectID, "assignedTeacherId": row.AssignedTeacherID, "assignedReviewerId": row.AssignedReviewerID,
		"approvedBy": row.ApprovedBy, "approvedAt": row.ApprovedAt, "reviewerNotes": row.ReviewerNotes,
		"revenueSharePercentage": row.RevenueSharePercentage,
		"version": map[string]any{
			"version": row.Version.Version, "type": row.Version.QuestionType, "text": row.Version.TextContent,
			"imageAssetId": row.Version.ImageAssetID, "imageUrl": row.Version.ImageURL, "imageAlt": row.Version.ImageAlt,
			"optionsEmbeddedInImage": row.Version.OptionsEmbeddedInImage, "correctOptionIndex": row.Version.CorrectOptionIndex,
			"explanation": row.Version.Explanation, "hint": row.Version.Hint, "solvingStrategy": row.Version.SolvingStrategy,
			"videoUrl": row.Version.VideoURL, "sourceMeta": json.RawMessage(row.Version.SourceMeta), "aiContext": json.RawMessage(row.Version.AIContext),
			"voiceExplanation": json.RawMessage(row.Version.VoiceExplanation), "difficulty": row.Version.Difficulty,
			"examType": row.Version.ExamType, "source": row.Version.Source, "year": row.Version.SourceYear,
			"revisionNote": row.Version.RevisionNote,
		},
		"options":             presentOptions(row.Options),
		"skillLinks":          presentSkillLinks(row.SkillLinks),
		"learnerPresentation": learnerPresentation,
	}
}

func presentLearner(row question.Question) map[string]any {
	presentation, _ := question.ParseLearnerPresentation(row.Version.SourceMeta)
	// Pre-attempt allowlist: no answer key, explanation, hint, solving
	// strategy or solution video. GetPublished already blanks the video in
	// SQL; withholding it here too keeps the leak closed if either layer
	// changes. The video is delivered only in post-attempt feedback/review.
	out := map[string]any{
		"id": row.ID, "questionCode": row.QuestionCode, "version": row.CurrentVersion,
		"pathId": row.PathID, "pathCode": row.PathCode, "subjectId": row.SubjectID, "type": row.Version.QuestionType,
		"text": row.Version.TextContent, "imageAssetId": row.Version.ImageAssetID, "imageUrl": row.Version.ImageURL, "imageAlt": row.Version.ImageAlt,
		"optionsEmbeddedInImage": row.Version.OptionsEmbeddedInImage,
		"difficulty":             row.Version.Difficulty, "examType": row.Version.ExamType,
		"embeddedOptionTexts": learnerEmbeddedOptionTexts(row.Version.AIContext),
		"options":             presentOptions(row.Options), "skillLinks": presentSkillLinks(row.SkillLinks),
	}
	// Passage is part of the pinned learner-facing stem; do not return the
	// rest of the source metadata or any staff-only content.
	var source struct {
		Passage string `json:"passage"`
	}
	if json.Unmarshal(row.Version.SourceMeta, &source) == nil && source.Passage != "" {
		out["passage"] = source.Passage
	}
	if presentation != nil {
		out["learnerPresentation"] = presentation
	}
	return out
}

func presentOptions(options []question.Option) []map[string]any {
	result := make([]map[string]any, 0, len(options))
	for _, option := range options {
		result = append(result, map[string]any{"index": option.Index, "text": option.Text, "assetId": option.AssetID})
	}
	return result
}

func presentSkillLinks(links []question.SkillLink) []map[string]any {
	result := make([]map[string]any, 0, len(links))
	for _, link := range links {
		result = append(result, map[string]any{"skillId": link.SkillID, "relationType": link.RelationType})
	}
	return result
}

func learnerEmbeddedOptionTexts(raw json.RawMessage) []string {
	var value struct {
		OptionTexts []string `json:"optionTexts"`
	}
	if json.Unmarshal(raw, &value) != nil {
		return []string{}
	}
	result := make([]string, 0, len(value.OptionTexts))
	for _, item := range value.OptionTexts {
		if item != "" {
			result = append(result, item)
		}
	}
	return result
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 256<<10)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
		return false
	}
	var trailing json.RawMessage
	if err := decoder.Decode(&trailing); err != io.EOF {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
		return false
	}
	return true
}

func writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, questionapp.ErrMathReviewRequired):
		writeJSON(w, http.StatusUnprocessableEntity, map[string]string{"message": "لا يمكن اعتماد هذا الإصدار؛ راجع الصيغ الرياضية في السؤال."})
	case errors.Is(err, questionapp.ErrMathCheckUnavailable):
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "تعذر فحص الصيغ الرياضية على الخادم؛ لم يُعتمد السؤال. أعد المحاولة."})
	case errors.Is(err, questionapp.ErrReviewNotesRequired):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "اكتب ملاحظات المراجعة قبل رفض السؤال حتى يعرف المؤلف ما يجب إصلاحه."})
	case errors.Is(err, questionapp.ErrSeparateFigureRequired):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "استخدم الرسم كصورة منفصلة، واكتب نص السؤال وكل اختيار أو صورته، وأظهر نصوص الاختيارات عند تحويل الصورة المجمعة."})
	case errors.Is(err, questionapp.ErrOptionTooLong):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": fmt.Sprintf("تجاوز نص أحد الاختيارات %d بايت. اختصره قبل الحفظ.", questionapp.OptionMaxBytes)})
	case errors.Is(err, questionapp.ErrRevisionNoteTooLong):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": fmt.Sprintf("ملاحظة التعديل (revisionNote) تتجاوز الحد المسموح: %d بايت بترميز UTF-8. اختصر الملاحظة ثم أعد الحفظ.", questionapp.RevisionNoteMaxBytes)})
	case errors.Is(err, questionapp.ErrInvalidInput), errors.Is(err, question.ErrInvalidInput):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid question request"})
	case errors.Is(err, questionapp.ErrForbidden):
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Forbidden"})
	case errors.Is(err, questionapp.ErrDryRunRequired):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "A successful matching dry run is required before import write"})
	case errors.Is(err, questionapp.ErrHasDependencies):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "لا يمكن حذف هذا السؤال لارتباطه باختبارات أو محاولات نشطة"})
	case errors.Is(err, question.ErrInvalidTaxonomy):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "تصنيف السؤال غير صالح أو غير مكتمل. راجع المهارة الرئيسية والفرعية والمسار والمادة قبل إعادة المحاولة."})
	case errors.Is(err, questionapp.ErrVersionConflict), errors.Is(err, questionapp.ErrWorkflow), errors.Is(err, question.ErrConflict):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "Question state conflicts with the requested operation"})
	case errors.Is(err, question.ErrCollectionPreviewChanged):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "تغيّرت نتيجة الفلتر أو إعدادات البنك. أعد المعاينة قبل التنفيذ."})
	case errors.Is(err, question.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Question not found"})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Internal server error"})
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func (h *Handler) deleteQuestion(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	if err := h.service.DeleteQuestion(r.Context(), auth.User, chi.URLParam(r, "id")); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

func (h *Handler) bulkDeleteQuestions(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		IDs []string `json:"ids"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	res, err := h.service.BulkDeleteQuestions(r.Context(), auth.User, payload.IDs)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (h *Handler) reserveCreation(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input struct {
		QuestionCode string `json:"questionCode"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	reservation, err := h.service.ReserveCreation(r.Context(), auth.User, input.QuestionCode)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"reservation": reservation})
}
