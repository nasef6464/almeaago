package contenthttp

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"

	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	"github.com/nasef6464/almeaago/internal/platform/checkpoints"
)

func NewLearningSpaces(service *contentapp.Service, auth Authenticator) http.Handler {
	h := &Handler{service: service, auth: auth}
	r := chi.NewRouter()
	// Every response in this router may contain account-specific access or URLs,
	// including errors; never let a browser or shared cache reuse it for another user.
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Cache-Control", "private, no-store")
			next.ServeHTTP(w, r)
		})
	})
	r.Get("/qa", h.listQAQuestions)
	r.Post("/qa", h.createQAQuestion)
	r.Get("/qa/{questionId}/replies", h.listQAReplies)
	r.Post("/qa/{questionId}/replies", h.createQAReply)
	r.Patch("/qa/{questionId}/resolve", h.resolveQAQuestion)
	r.Get("/live-sessions", h.listLearnerLiveSessions)
	r.Get("/live-sessions/{lessonId}", h.getLearnerLiveLesson)
	r.Get("/courses/{id}", h.getLearnerCourse)
	r.Get("/courses/{courseId}/files/{assetId}/download", h.downloadLearnerCourseFile)
	r.Get("/courses/{courseId}/lessons/{lessonId}", h.getLearnerCourseLesson)
	r.Get("/courses/{courseId}/lessons/{lessonId}/interactive-answers", h.getInteractiveAnswers)
	r.Post("/courses/{courseId}/lessons/{lessonId}/interactive-answers", h.addInteractiveAnswers)
	r.Post("/courses/{courseId}/lessons/{lessonId}/interactive-answers/submit", h.submitCheckpoint)
	r.Get("/courses/{courseId}/lessons/{lessonId}/discussion", h.getLessonDiscussion)
	r.Post("/courses/{courseId}/lessons/{lessonId}/discussion", h.addLessonDiscussion)
	r.Get("/foundation/{id}", h.getLearnerTopic)
	r.Get("/foundation/{topicId}/lessons/{lessonId}", h.getLearnerFoundationLesson)
	r.Get("/foundation/{topicId}/lessons/{lessonId}/interactive-answers", h.getFoundationCheckpointResults)
	r.Post("/foundation/{topicId}/lessons/{lessonId}/interactive-answers/submit", h.submitCheckpoint)
	r.Get("/{pathId}/subjects/{subjectId}/foundation", h.getLearnerFoundationPage)
	r.Get("/{pathId}/subjects/{subjectId}/resources/{kind}", h.getLearnerResourcePage)
	r.Get("/library/{id}/download", h.downloadLearnerLibraryItem)
	r.Get("/{pathId}/subjects/{subjectId}", h.getLearningSpace)
	return r
}

func (h *Handler) getLearnerResourcePage(w http.ResponseWriter, r *http.Request) {
	auth, _ := h.authenticateOptional(r)
	page, ok := parsePositiveInt(w, r.URL.Query().Get("page"))
	if !ok {
		return
	}
	limit, ok := parsePositiveInt(w, r.URL.Query().Get("limit"))
	if !ok {
		return
	}
	kind := chi.URLParam(r, "kind")
	collectionID := r.URL.Query().Get("collectionId")
	var (
		result content.LearnerResourcePage
		err    error
	)
	if kind == "library" && collectionID != "" {
		result, err = h.service.LearnerLibraryByCollection(r.Context(), auth.User, chi.URLParam(r, "pathId"), chi.URLParam(r, "subjectId"), collectionID, page, limit)
	} else {
		result, err = h.service.LearnerResourcePage(r.Context(), auth.User, chi.URLParam(r, "pathId"), chi.URLParam(r, "subjectId"), kind, page, limit)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	items := make([]map[string]any, 0)
	if kind == "courses" {
		for _, item := range result.Courses {
			items = append(items, presentLearnerCourseSummary(item))
		}
	} else {
		for _, item := range result.Library {
			items = append(items, presentLearnerLibrarySummary(item))
		}
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, map[string]any{"pathId": result.PathID, "subjectId": result.SubjectID, "page": result.Page, "items": items, "hasMore": result.HasMore})
}

func (h *Handler) getLearnerFoundationPage(w http.ResponseWriter, r *http.Request) {
	auth, _ := h.authenticateOptional(r)
	page, ok := parsePositiveInt(w, r.URL.Query().Get("page"))
	if !ok {
		return
	}
	limit, ok := parsePositiveInt(w, r.URL.Query().Get("limit"))
	if !ok {
		return
	}
	result, err := h.service.LearnerFoundationPage(r.Context(), auth.User, chi.URLParam(r, "pathId"), chi.URLParam(r, "subjectId"), page, limit)
	if err != nil {
		writeError(w, err)
		return
	}
	items := make([]map[string]any, 0, len(result.Items))
	for _, item := range result.Items {
		items = append(items, presentLearnerTopicSummary(item))
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, map[string]any{"pathId": result.PathID, "subjectId": result.SubjectID, "page": result.Page, "items": items, "hasMore": result.HasMore})
}

func (h *Handler) getLearnerFoundationLesson(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	row, err := h.service.LearnerFoundationLesson(r.Context(), auth.User, chi.URLParam(r, "topicId"), chi.URLParam(r, "lessonId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"lesson": presentLearnerLessonDetail(row)})
}

func (h *Handler) getLearningSpace(w http.ResponseWriter, r *http.Request) {
	auth, _ := h.authenticateOptional(r)
	limit, ok := parsePositiveInt(w, r.URL.Query().Get("limit"))
	if !ok {
		return
	}
	row, err := h.service.LearningSpace(
		r.Context(),
		auth.User,
		chi.URLParam(r, "pathId"),
		chi.URLParam(r, "subjectId"),
		limit,
	)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, presentLearningSpace(row))
}

func (h *Handler) getLearnerCourse(w http.ResponseWriter, r *http.Request) {
	auth, _ := h.authenticateOptional(r)
	row, err := h.service.LearnerCourse(r.Context(), auth.User, chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"course": presentLearnerCourse(row)})
}

func (h *Handler) getLearnerTopic(w http.ResponseWriter, r *http.Request) {
	auth, _ := h.authenticateOptional(r)
	row, err := h.service.LearnerTopic(r.Context(), auth.User, chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"topic": presentLearnerTopic(row)})
}

func presentLearningSpace(row content.LearningSpace) map[string]any {
	courses := make([]map[string]any, 0, len(row.Courses))
	for _, item := range row.Courses {
		courses = append(courses, presentLearnerCourseSummary(item))
	}
	topics := make([]map[string]any, 0, len(row.Foundation))
	for _, item := range row.Foundation {
		topics = append(topics, presentLearnerTopicSummary(item))
	}
	library := make([]map[string]any, 0, len(row.LibraryItems))
	for _, item := range row.LibraryItems {
		library = append(library, presentLearnerLibrarySummary(item))
	}
	return map[string]any{
		"pathId":    row.PathID,
		"subjectId": row.SubjectID,
		"courses": map[string]any{
			"items":   courses,
			"hasMore": row.CoursesHasMore,
		},
		"foundation": map[string]any{
			"items":   topics,
			"hasMore": row.FoundationHasMore,
		},
		"library": map[string]any{
			"items":   library,
			"hasMore": row.LibraryHasMore,
		},
	}
}

func presentLearnerCourse(row content.LearnerCourse) map[string]any {
	modules := make([]map[string]any, 0, len(row.Modules))
	for _, module := range row.Modules {
		lessons := make([]map[string]any, 0, len(module.Lessons))
		for _, lesson := range module.Lessons {
			lessons = append(lessons, presentLearnerLessonSummary(lesson))
		}
		modules = append(modules, map[string]any{
			"id":          module.ID,
			"title":       module.Title,
			"description": module.Description,
			"sortOrder":   module.SortOrder,
			"lessons":     lessons,
		})
	}
	result := presentLearnerCourseSummary(row.Course)
	if len(row.Course.Presentation) > 0 {
		result["presentation"] = learnerCoursePresentation(row.Course.Presentation, row.AccessAllowed)
	}
	result["modules"] = modules
	result["pathId"] = row.PathID
	result["subjectId"] = row.SubjectID
	if offer := presentCourseOffer(row.CommerceOffer); offer != nil {
		result["commerceOffer"] = offer
	}
	result["access"] = map[string]any{
		"allowed":    row.AccessAllowed,
		"configured": row.AccessConfigured,
		"reason":     row.AccessReason,
	}
	return result
}

func presentLearnerTopic(row content.LearnerTopic) map[string]any {
	result := presentLearnerTopicSummary(row.Topic)
	result["pathId"] = row.PathID
	result["subjectId"] = row.SubjectID
	lessons := make([]map[string]any, 0, len(row.Lessons))
	for _, lesson := range row.Lessons {
		lessons = append(lessons, presentLearnerLessonSummary(lesson))
	}
	library := make([]map[string]any, 0, len(row.LibraryItems))
	for _, item := range row.LibraryItems {
		library = append(library, presentLearnerLibrarySummary(item))
	}
	result["lessons"] = lessons
	result["libraryItems"] = library
	return result
}

// Summaries are public. Strip non-free file URLs unless the course-specific
// access decision has already authorized the learner. External URLs themselves
// still need protection at their hosting provider.
func learnerCoursePresentation(raw json.RawMessage, allowPaid bool) json.RawMessage {
	var presentation map[string]json.RawMessage
	if err := json.Unmarshal(raw, &presentation); err != nil || presentation == nil {
		return json.RawMessage(`{}`)
	}
	// Editable presentation metadata is not evidence of enrollment or learner reviews.
	for _, key := range []string{"rating", "studentsCount", "studentCount", "reviews", "fakeStudentsCount", "fakeRating"} {
		delete(presentation, key)
	}
	if filesRaw, ok := presentation["files"]; ok {
		var files []map[string]json.RawMessage
		if err := json.Unmarshal(filesRaw, &files); err != nil {
			delete(presentation, "files")
		} else {
			for _, file := range files {
				var access string
				_ = json.Unmarshal(file["access"], &access)
				if !allowPaid && access != "free_preview" {
					delete(file, "url")
					delete(file, "assetId")
				}
			}
			presentation["files"], _ = json.Marshal(files)
		}
	}
	encoded, err := json.Marshal(presentation)
	if err != nil {
		return json.RawMessage(`{}`)
	}
	return encoded
}

func presentLearnerCourseSummary(row content.LearnerCourseSummary) map[string]any {
	result := map[string]any{
		"id":                 row.ID,
		"title":              row.Title,
		"description":        row.Description,
		"instructorName":     row.InstructorName,
		"durationMinutes":    row.DurationMinutes,
		"level":              row.Level,
		"thumbnailAssetId":   row.ThumbnailAssetID,
		"dripContentEnabled": row.DripContentEnabled,
		"certificateEnabled": row.CertificateEnabled,
	}
	if len(row.Presentation) > 0 {
		result["presentation"] = learnerCoursePresentation(row.Presentation, false)
	}
	return result
}

func presentLearnerTopicSummary(row content.LearnerTopicSummary) map[string]any {
	return map[string]any{
		"id":            row.ID,
		"parentTopicId": row.ParentTopicID,
		"title":         row.Title,
		"description":   row.Description,
		"sortOrder":     row.SortOrder,
		"isLocked":      row.IsLocked,
		"isFree":        row.IsFree,
	}
}

func presentLearnerLibrarySummary(row content.LearnerLibrarySummary) map[string]any {
	return map[string]any{
		"id":          row.ID,
		"title":       row.Title,
		"description": row.Description,
		"type":        row.ItemType,
		"isLocked":    row.IsLocked,
		"externalUrl": row.ExternalURL,
	}
}

func presentLearnerLessonSummary(row content.LearnerLessonSummary) map[string]any {
	return map[string]any{
		"id":              row.ID,
		"title":           row.Title,
		"description":     row.Description,
		"type":            row.LessonType,
		"durationSeconds": row.DurationSeconds,
		"isLocked":        row.IsLocked,
		"isPreview":       row.IsPreview,
		"commerceLocked":  row.CommerceLocked,
		"sortOrder":       row.SortOrder,
	}
}

func (h *Handler) getLearnerCourseLesson(w http.ResponseWriter, r *http.Request) {
	auth, _ := h.authenticateOptional(r)
	row, err := h.service.LearnerCourseLesson(r.Context(), auth.User, chi.URLParam(r, "courseId"), chi.URLParam(r, "lessonId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"lesson": presentLearnerLessonDetail(row)})
}

func presentLearnerLessonDetail(row content.LearnerLessonDetail) map[string]any {
	result := presentLearnerLessonSummary(row.LearnerLessonSummary)
	result["contentText"] = row.ContentText
	if row.LessonType == content.LessonVideo {
		result["contentText"] = checkpoints.PublicContent(row.ContentText)
		result["checkpointRevision"] = row.CheckpointRevision
	}
	result["videoUrl"] = row.VideoURL
	result["videoSource"] = row.VideoSource
	return result
}

func (h *Handler) downloadLearnerLibraryItem(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	url, err := h.service.LearnerLibraryDownloadURL(r.Context(), auth.User, chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	http.Redirect(w, r, url, http.StatusFound)
}

func (h *Handler) downloadLearnerCourseFile(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	url, err := h.service.LearnerCourseFileDownloadURL(r.Context(), auth.User, chi.URLParam(r, "courseId"), chi.URLParam(r, "assetId"))
	if err != nil {
		writeError(w, err)
		return
	}
	http.Redirect(w, r, url, http.StatusFound)
}
