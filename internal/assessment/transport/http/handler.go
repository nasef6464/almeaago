package assessmenthttp

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	app "github.com/nasef6464/almeaago/internal/assessment/application"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
)

type Authenticator interface {
	Authenticate(context.Context, string) (identityapp.Authenticated, error)
	VerifyCSRF(identityapp.Authenticated, string) error
}
type Handler struct {
	service     *app.Service
	auth        Authenticator
	attempts    *app.AttemptService
	assignments *app.AssignmentService
	placements  *app.PlacementService
}

type writeInput struct {
	ExpectedRevision  int                            `json:"expectedRevision"`
	Code              string                         `json:"code"`
	OwnerType         assessment.OwnerType           `json:"ownerType"`
	OwnerUserID       string                         `json:"ownerUserId"`
	OwnerSchoolID     string                         `json:"ownerSchoolId"`
	AssignedTeacherID string                         `json:"assignedTeacherId"`
	IsVisible         bool                           `json:"isVisible"`
	Version           assessment.Version             `json:"version"`
	Sections          []assessment.Section           `json:"sections"`
	Questions         []assessment.QuestionPlacement `json:"questions"`
}
type workflowInput struct {
	ExpectedRevision int                       `json:"expectedRevision"`
	Status           assessment.WorkflowStatus `json:"status"`
	ReviewerNotes    string                    `json:"reviewerNotes"`
}
type publicationInput struct {
	ExpectedRevision int  `json:"expectedRevision"`
	Published        bool `json:"published"`
}
type visibilityInput struct {
	ExpectedRevision int   `json:"expectedRevision"`
	IsVisible        *bool `json:"isVisible"`
}

func New(service *app.Service, auth Authenticator, attemptServices ...*app.AttemptService) http.Handler {
	return NewWithDistribution(service, auth, nil, nil, attemptServices...)
}
func NewWithAssignments(service *app.Service, auth Authenticator, assignmentService *app.AssignmentService, attemptServices ...*app.AttemptService) http.Handler {
	return NewWithDistribution(service, auth, assignmentService, nil, attemptServices...)
}
func NewWithDistribution(service *app.Service, auth Authenticator, assignmentService *app.AssignmentService, placementService *app.PlacementService, attemptServices ...*app.AttemptService) http.Handler {
	h := &Handler{service: service, auth: auth, assignments: assignmentService, placements: placementService}
	if len(attemptServices) > 0 {
		h.attempts = attemptServices[0]
	}
	r := chi.NewRouter()
	r.Get("/", h.list)
	r.Post("/", h.create)
	r.Get("/prepared-available", h.listPreparedQuizzes)
	r.Get("/prepared-groups", h.listPreparedGroups)
	r.Post("/prepared-groups", h.createPreparedGroup)
	r.Get("/prepared-groups/{groupID}/members", h.listPreparedGroupMembers)
	r.Put("/prepared-groups/{groupID}/members/{userID}", h.changePreparedGroupMember)
	r.Delete("/prepared-groups/{groupID}/members/{userID}", h.changePreparedGroupMember)
	r.Get("/{id}", h.get)
	r.Patch("/{id}", h.update)
	r.Delete("/{id}", h.deleteAssessment)
	r.Post("/bulk-delete", h.bulkDeleteAssessments)
	r.Post("/{id}/workflow", h.workflow)
	r.Post("/{id}/workflow/rejection-notification", h.resendRejectionNotification)
	r.Post("/{id}/publication", h.publication)
	r.Post("/{id}/visibility", h.visibility)
	r.Put("/{id}/prepared-staging", h.stagePreparedQuiz)
	r.Get("/{id}/prepared-staging", h.getPreparedQuizStage)
	r.Put("/{id}/prepared-staging/status", h.setPreparedQuizStatus)
	r.Post("/{id}/attempts", h.startAttempt)
	r.Get("/{id}/access", h.previewAccess)
	r.Post("/{id}/submit", h.singleShotSubmit)
	r.Get("/{id}/assignments", h.listAssignments)
	r.Post("/{id}/assignments", h.createAssignment)
	r.Get("/{id}/print", h.printDocument)
	r.Get("/result-summaries", h.assignmentResultSummaries)
	r.Get("/{id}/result-summary", h.assignmentResultSummary)
	r.Get("/{id}/result-students", h.assignmentResultStudents)
	r.Get("/{id}/placements", h.listPlacements)
	r.Post("/{id}/placements", h.createPlacement)
	return r
}

func (h *Handler) previewAccess(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	if h.attempts == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Attempt service unavailable"})
		return
	}
	studentID := ""
	if h.auth != nil {
		if token := identitysession.Token(r); token != "" {
			if current, err := h.auth.Authenticate(r.Context(), token); err == nil && current.User.HasRole("student") {
				studentID = current.User.ID
			}
		}
	}
	allowed, reason, err := h.attempts.PreviewDirectAccess(r.Context(), studentID, chi.URLParam(r, "id"))
	if err != nil {
		writeAttemptError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"allowed": allowed, "reason": reason})
}
func (h *Handler) authenticate(w http.ResponseWriter, r *http.Request, csrf bool) (identityapp.Authenticated, bool) {
	if h.auth == nil {
		writeJSON(w, 503, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	a, e := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if e != nil {
		writeJSON(w, 401, map[string]string{"message": "Authentication required"})
		return identityapp.Authenticated{}, false
	}
	if csrf && h.auth.VerifyCSRF(a, r.Header.Get("X-CSRF-Token")) != nil {
		writeJSON(w, 403, map[string]string{"message": "Invalid CSRF token"})
		return identityapp.Authenticated{}, false
	}
	return a, true
}
func decode(w http.ResponseWriter, r *http.Request, d any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 256<<10)
	x := json.NewDecoder(r.Body)
	x.DisallowUnknownFields()
	if x.Decode(d) != nil {
		writeJSON(w, 400, map[string]string{"message": "Invalid request"})
		return false
	}
	var trailing json.RawMessage
	if err := x.Decode(&trailing); err != io.EOF {
		writeJSON(w, 400, map[string]string{"message": "Invalid request"})
		return false
	}
	return true
}
func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	page, err := atoi(r.URL.Query().Get("page"))
	if err != nil {
		writeJSON(w, 400, map[string]string{"message": "Invalid pagination"})
		return
	}
	limit, err := atoi(r.URL.Query().Get("limit"))
	if err != nil {
		writeJSON(w, 400, map[string]string{"message": "Invalid pagination"})
		return
	}
	query := r.URL.Query()
	ownerSchoolID := strings.TrimSpace(query.Get("ownerSchoolId"))
	if ownerSchoolID == "" {
		ownerSchoolID = strings.TrimSpace(query.Get("schoolId"))
	}
	out, e := h.service.List(r.Context(), a.User, assessment.ListQuery{
		Page: page, Limit: limit, PathID: query.Get("pathId"), SubjectID: query.Get("subjectId"),
		NormalMode:     assessment.NormalMode(query.Get("normalMode")),
		WorkflowStatus: assessment.WorkflowStatus(query.Get("workflowStatus")), Search: query.Get("search"),
		OwnerSchoolID: ownerSchoolID,
	})
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, 200, out)
}
func atoi(s string) (int, error) {
	if strings.TrimSpace(s) == "" {
		return 0, nil
	}
	v, e := strconv.Atoi(s)
	if e != nil || v < 1 {
		return 0, errors.New("invalid")
	}
	return v, nil
}
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	x, e := h.service.Get(r.Context(), a.User, chi.URLParam(r, "id"))
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, 200, map[string]any{"assessment": x})
}
func toWrite(i writeInput) assessment.Write {
	return assessment.Write{Code: i.Code, OwnerType: i.OwnerType, OwnerUserID: i.OwnerUserID, OwnerSchoolID: i.OwnerSchoolID, AssignedTeacherID: i.AssignedTeacherID, IsVisible: i.IsVisible, Version: i.Version, Sections: i.Sections, Questions: i.Questions}
}
func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var i writeInput
	if !decode(w, r, &i) {
		return
	}
	x, e := h.service.Create(r.Context(), a.User, toWrite(i))
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, 201, map[string]any{"assessment": x})
}
func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var i writeInput
	if !decode(w, r, &i) {
		return
	}
	x, e := h.service.Update(r.Context(), a.User, chi.URLParam(r, "id"), i.ExpectedRevision, toWrite(i))
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, 200, map[string]any{"assessment": x})
}
func (h *Handler) workflow(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var i workflowInput
	if !decode(w, r, &i) {
		return
	}
	result, e := h.service.SetWorkflowResult(r.Context(), a.User, chi.URLParam(r, "id"), i.ExpectedRevision, i.Status, i.ReviewerNotes)
	if e != nil {
		if errors.Is(e, app.ErrAuthorNotification) {
			// The rejection is saved; say so and return its state so the
			// editor can offer resending the notification alone.
			writeJSON(w, http.StatusBadGateway, map[string]any{
				"assessment": result.Assessment, "authorNotified": false,
				"message": "الرفض اتحفظ، والإشعار ما اتبعتش. أعد إرسال إشعار الرفض دون إعادة الرفض.",
			})
			return
		}
		writeError(w, e)
		return
	}
	writeJSON(w, 200, map[string]any{"assessment": result.Assessment, "authorNotified": result.AuthorNotified})
}
func (h *Handler) resendRejectionNotification(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	result, e := h.service.ResendRejectionNotification(r.Context(), a.User, chi.URLParam(r, "id"))
	if e != nil {
		if errors.Is(e, app.ErrAuthorNotification) {
			writeJSON(w, http.StatusBadGateway, map[string]any{
				"assessment": result.Assessment, "authorNotified": false,
				"message": "الرفض اتحفظ، والإشعار ما اتبعتش. أعد إرسال إشعار الرفض دون إعادة الرفض.",
			})
			return
		}
		writeError(w, e)
		return
	}
	writeJSON(w, 200, map[string]any{"assessment": result.Assessment, "authorNotified": result.AuthorNotified})
}
func (h *Handler) publication(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var i publicationInput
	if !decode(w, r, &i) {
		return
	}
	x, e := h.service.SetPublication(r.Context(), a.User, chi.URLParam(r, "id"), i.ExpectedRevision, i.Published)
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, 200, map[string]any{"assessment": x})
}
func (h *Handler) visibility(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var in visibilityInput
	if !decode(w, r, &in) {
		return
	}
	if in.IsVisible == nil {
		writeError(w, app.ErrInvalidInput)
		return
	}
	result, err := h.service.SetVisibility(r.Context(), a.User, chi.URLParam(r, "id"), in.ExpectedRevision, *in.IsVisible)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"assessment": result})
}

func writeError(w http.ResponseWriter, e error) {
	switch {
	case errors.Is(e, assessment.ErrInvalidCollectionSource):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "تعذّر تثبيت توزيع بنوك الأسئلة. راجع العدد والنسب وتوافر الأسئلة ثم أعد الاختيار."})
	case errors.Is(e, app.ErrInvalidInput), errors.Is(e, assessment.ErrInvalidInput):
		writeJSON(w, 400, map[string]string{"message": "Invalid assessment request"})
	case errors.Is(e, app.ErrForbidden), errors.Is(e, assessment.ErrPreparedQuizAccessDenied):
		writeJSON(w, 403, map[string]string{"message": "Forbidden"})
	case errors.Is(e, assessment.ErrNotFound):
		writeJSON(w, 404, map[string]string{"message": "Assessment not found"})
	case errors.Is(e, app.ErrAuthorNotification):
		writeJSON(w, http.StatusBadGateway, map[string]string{"message": "الرفض اتحفظ، والإشعار ما اتبعتش. أعد إرسال إشعار الرفض دون إعادة الرفض."})
	case errors.Is(e, app.ErrReviewNotesRequired):
		writeJSON(w, 400, map[string]string{"message": "اكتب ملاحظات المراجعة قبل رفض الاختبار حتى يعرف المؤلف ما يجب إصلاحه."})
	case errors.Is(e, app.ErrQuestionsRequired):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "لا يمكن إرسال أو اعتماد أو نشر اختبار بلا أسئلة. أضف سؤالًا واحدًا على الأقل ثم حاول مرة أخرى."})
	case errors.Is(e, assessment.ErrUnscorableQuestion):
		writeJSON(w, 409, map[string]string{"message": assessment.ErrUnscorableQuestion.Error()})
	case errors.Is(e, assessment.ErrPrintNotPublished):
		writeJSON(w, 409, map[string]string{"message": "الطباعة للتوزيع للإصدارات المنشورة فقط. انشر الإصدار أولًا، أو افتح معاينة مسودة للطاقم."})
	case errors.Is(e, assessment.ErrPrintTooLarge):
		writeJSON(w, 409, map[string]string{"message": "الاختبار أكبر من حد الطباعة الفورية (200 سؤال). قسّمه أو اطبع أقسامه منفصلة."})
	case errors.Is(e, app.ErrHasDependencies):
		writeJSON(w, 409, map[string]string{"message": "لا يمكن حذف هذا الاختبار لارتباطه بمحاولات أو تعيينات نشطة"})
	case errors.Is(e, app.ErrWorkflow), errors.Is(e, assessment.ErrConflict), errors.Is(e, assessment.ErrVersionConflict):
		writeJSON(w, 409, map[string]string{"message": "Assessment state conflicts with requested operation"})
	default:
		writeJSON(w, 500, map[string]string{"message": "Internal server error"})
	}
}
func writeJSON(w http.ResponseWriter, status int, b any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(b)
}

func (h *Handler) startAttempt(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	if h.attempts == nil {
		writeJSON(w, 503, map[string]string{"message": "Attempt service unavailable"})
		return
	}
	var in struct {
		StartKey string `json:"startKey"`
	}
	if !decode(w, r, &in) {
		return
	}
	x, e := h.attempts.Start(r.Context(), a.User, chi.URLParam(r, "id"), in.StartKey)
	if e != nil {
		writeAttemptError(w, e)
		return
	}
	writeJSON(w, 201, map[string]any{"attempt": x})
}

func (h *Handler) singleShotSubmit(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	if h.attempts == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Assessment attempt service unavailable"})
		return
	}
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	assessmentID := chi.URLParam(r, "id")
	var input assessment.SingleShotSubmissionRequest
	if !decode(w, r, &input) {
		return
	}
	result, err := h.attempts.SingleShotSubmit(r.Context(), auth.User, assessmentID, input)
	if err != nil {
		writeAttemptError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, result)
}

func (h *Handler) listAssignments(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	if h.assignments == nil {
		writeJSON(w, 503, map[string]string{"message": "Assignment service unavailable"})
		return
	}
	page, e := atoi(r.URL.Query().Get("page"))
	if e != nil {
		writeJSON(w, 400, map[string]string{"message": "Invalid pagination"})
		return
	}
	limit, e := atoi(r.URL.Query().Get("limit"))
	if e != nil {
		writeJSON(w, 400, map[string]string{"message": "Invalid pagination"})
		return
	}
	x, e := h.assignments.List(r.Context(), a.User, chi.URLParam(r, "id"), page, limit)
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, 200, x)
}
func (h *Handler) createAssignment(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	if h.assignments == nil {
		writeJSON(w, 503, map[string]string{"message": "Assignment service unavailable"})
		return
	}
	var in assessment.AssignmentWrite
	if !decode(w, r, &in) {
		return
	}
	x, e := h.assignments.Create(r.Context(), a.User, chi.URLParam(r, "id"), in)
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, 201, map[string]any{"assignment": x})
}

func (h *Handler) assignmentResultSummary(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	if h.assignments == nil {
		writeJSON(w, 503, map[string]string{"message": "Assignment service unavailable"})
		return
	}
	x, e := h.assignments.AssessmentResults(r.Context(), a.User, chi.URLParam(r, "id"))
	if e != nil {
		writeError(w, e)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, 200, map[string]any{"summary": x})
}
func (h *Handler) assignmentResultSummaries(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	if h.assignments == nil {
		writeJSON(w, 503, map[string]string{"message": "Assignment service unavailable"})
		return
	}
	raw := strings.TrimSpace(r.URL.Query().Get("ids"))
	var ids []string
	if raw != "" {
		ids = strings.Split(raw, ",")
	}
	x, e := h.assignments.ResultSummaries(r.Context(), a.User, ids)
	if e != nil {
		writeError(w, e)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, 200, map[string]any{"items": x})
}

func (h *Handler) assignmentResultStudents(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	if h.assignments == nil {
		writeJSON(w, 503, map[string]string{"message": "Assignment service unavailable"})
		return
	}
	page, e := atoi(r.URL.Query().Get("page"))
	if e != nil {
		writeJSON(w, 400, map[string]string{"message": "Invalid pagination"})
		return
	}
	limit, e := atoi(r.URL.Query().Get("limit"))
	if e != nil {
		writeJSON(w, 400, map[string]string{"message": "Invalid pagination"})
		return
	}
	x, e := h.assignments.ResultStudents(r.Context(), a.User, chi.URLParam(r, "id"), page, limit)
	if e != nil {
		writeError(w, e)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, 200, x)
}
func (h *Handler) listPlacements(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	if h.placements == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Placement service unavailable"})
		return
	}
	page, err := atoi(r.URL.Query().Get("page"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid pagination"})
		return
	}
	limit, err := atoi(r.URL.Query().Get("limit"))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid pagination"})
		return
	}
	out, err := h.placements.List(r.Context(), a.User, chi.URLParam(r, "id"), page, limit)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) createPlacement(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	if h.placements == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Placement service unavailable"})
		return
	}
	var in assessment.PlacementWrite
	if !decode(w, r, &in) {
		return
	}
	out, err := h.placements.Create(r.Context(), a.User, chi.URLParam(r, "id"), in)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"placement": out})
}

func (h *Handler) deleteAssessment(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	if err := h.service.DeleteAssessment(r.Context(), a.User, chi.URLParam(r, "id")); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": true})
}

func (h *Handler) bulkDeleteAssessments(w http.ResponseWriter, r *http.Request) {
	a, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		IDs []string `json:"ids"`
	}
	if !decode(w, r, &payload) {
		return
	}
	res, err := h.service.BulkDeleteAssessments(r.Context(), a.User, payload.IDs)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

// parsePrintVersion reads the optional ?version= pin: absent means the
// published/current version, a positive integer pins that exact version
// for the sheet and the key alike, and anything else is invalid input
// rather than a silent fallback to a different version.
func parsePrintVersion(query url.Values) (*int, error) {
	values, present := query["version"]
	if !present {
		return nil, nil
	}
	if len(values) != 1 {
		return nil, errors.New("invalid print version")
	}
	version, err := strconv.Atoi(values[0])
	if err != nil || version < 1 {
		return nil, errors.New("invalid print version")
	}
	return &version, nil
}

// parsePrintMode reads ?mode=: absent or distribution prints published
// versions only; preview is the separate staff draft preview labelled
// draft on the sheet. Anything else is invalid, never a silent fallback.
func parsePrintMode(query url.Values) (assessment.PrintMode, error) {
	values, present := query["mode"]
	if !present {
		return assessment.PrintDistribution, nil
	}
	if len(values) != 1 || !assessment.ValidPrintMode(assessment.PrintMode(values[0])) {
		return "", errors.New("invalid print mode")
	}
	return assessment.PrintMode(values[0]), nil
}

// printDocument serves one printable copy: ?variant=student (default, no
// answer or explanation in the payload) or ?variant=answer-key (separate
// key, in-scope staff only). Optional ?version=N pins that exact
// assessment version. ?mode=distribution (default) serves published
// versions only; ?mode=preview is the labelled staff draft preview.
// Private, never cached.
func (h *Handler) printDocument(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	a, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	variant := assessment.PrintVariant(r.URL.Query().Get("variant"))
	if variant == "" {
		variant = assessment.PrintStudent
	}
	version, err := parsePrintVersion(r.URL.Query())
	if err != nil {
		writeError(w, app.ErrInvalidInput)
		return
	}
	mode, err := parsePrintMode(r.URL.Query())
	if err != nil {
		writeError(w, app.ErrInvalidInput)
		return
	}
	doc, e := h.service.PrintDocument(r.Context(), a.User, chi.URLParam(r, "id"), variant, version, mode)
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"document": doc})
}
