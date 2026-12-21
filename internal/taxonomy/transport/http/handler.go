package taxonomyhttp

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	taxonomyapp "github.com/nasef6464/almeaago/internal/taxonomy/application"
	taxonomy "github.com/nasef6464/almeaago/internal/taxonomy/domain"
)

type Authenticator interface {
	Authenticate(ctx context.Context, rawToken string) (identityapp.Authenticated, error)
	VerifyCSRF(auth identityapp.Authenticated, rawToken string) error
}

type Handler struct {
	service *taxonomyapp.Service
	auth    Authenticator
}

func New(service *taxonomyapp.Service, authenticators ...Authenticator) http.Handler {
	h := &Handler{service: service}
	if len(authenticators) > 0 {
		h.auth = authenticators[0]
	}
	r := chi.NewRouter()
	r.Get("/bootstrap", h.bootstrap)
	r.Get("/admin/bootstrap", h.adminBootstrap)
	r.Post("/admin/paths", h.createPath)
	r.Patch("/admin/paths/{id}", h.updatePath)
	r.Delete("/admin/paths/{id}", h.deleteTaxonomy("path"))
	r.Post("/admin/levels", h.createLevel)
	r.Patch("/admin/levels/{id}", h.updateLevel)
	r.Delete("/admin/levels/{id}", h.deleteTaxonomy("level"))
	r.Post("/admin/subjects", h.createSubject)
	r.Patch("/admin/subjects/{id}", h.updateSubject)
	r.Delete("/admin/subjects/{id}", h.deleteTaxonomy("subject"))
	r.Post("/admin/skills", h.createSkill)
	r.Patch("/admin/skills/{id}", h.updateSkill)
	r.Delete("/admin/skills/{id}", h.deleteTaxonomy("skill"))
	r.Post("/admin/skill-sections", h.createSkillSection)
	r.Patch("/admin/skill-sections/{id}", h.updateSkillSection)
	r.Delete("/admin/skill-sections/{id}", h.deleteTaxonomy("skill_section"))
	r.Put("/admin/skills/{id}/section", h.setSkillSection)
	r.Post("/admin/bulk-delete/{kind}", h.bulkDeleteTaxonomy)
	return r
}

func (h *Handler) deleteTaxonomy(kind string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		auth, ok := h.authenticateMutation(w, r)
		if !ok {
			return
		}
		err := h.service.DeleteTaxonomy(r.Context(), auth.User, kind, chi.URLParam(r, "id"))
		writeMutation(w, http.StatusOK, map[string]any{"deleted": true}, err)
	}
}

func (h *Handler) bulkDeleteTaxonomy(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateMutation(w, r)
	if !ok {
		return
	}
	var body struct {
		IDs []string `json:"ids"`
	}
	if !decodeJSON(w, r, &body) {
		return
	}
	res, err := h.service.BulkDeleteTaxonomy(r.Context(), auth.User, chi.URLParam(r, "kind"), body.IDs)
	writeMutation(w, http.StatusOK, res, err)
}

func (h *Handler) authenticateRead(w http.ResponseWriter, r *http.Request) (identityapp.Authenticated, bool) {
	if h.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	auth, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Authentication required"})
		return identityapp.Authenticated{}, false
	}
	return auth, true
}

func (h *Handler) authenticateMutation(w http.ResponseWriter, r *http.Request) (identityapp.Authenticated, bool) {
	if h.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	auth, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Authentication required"})
		return identityapp.Authenticated{}, false
	}
	if err := h.auth.VerifyCSRF(auth, identitysession.CSRFToken(r)); err != nil {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Invalid CSRF token"})
		return identityapp.Authenticated{}, false
	}
	return auth, true
}

func (h *Handler) createPath(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateMutation(w, r)
	if !ok {
		return
	}
	var p taxonomy.PathWrite
	if !decodeJSON(w, r, &p) {
		return
	}
	row, err := h.service.CreatePath(r.Context(), auth.User, p)
	writeMutation(w, http.StatusCreated, map[string]any{"path": row}, err)
}
func (h *Handler) updatePath(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateMutation(w, r)
	if !ok {
		return
	}
	var p taxonomy.PathPatch
	if !decodeJSON(w, r, &p) {
		return
	}
	row, err := h.service.UpdatePath(r.Context(), auth.User, chi.URLParam(r, "id"), p)
	writeMutation(w, http.StatusOK, map[string]any{"path": row}, err)
}
func (h *Handler) createLevel(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateMutation(w, r)
	if !ok {
		return
	}
	var p taxonomy.LevelWrite
	if !decodeJSON(w, r, &p) {
		return
	}
	row, err := h.service.CreateLevel(r.Context(), auth.User, p)
	writeMutation(w, http.StatusCreated, map[string]any{"level": row}, err)
}
func (h *Handler) updateLevel(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateMutation(w, r)
	if !ok {
		return
	}
	var p taxonomy.LevelPatch
	if !decodeJSON(w, r, &p) {
		return
	}
	row, err := h.service.UpdateLevel(r.Context(), auth.User, chi.URLParam(r, "id"), p)
	writeMutation(w, http.StatusOK, map[string]any{"level": row}, err)
}
func (h *Handler) createSubject(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateMutation(w, r)
	if !ok {
		return
	}
	var p taxonomy.SubjectWrite
	if !decodeJSON(w, r, &p) {
		return
	}
	row, err := h.service.CreateSubject(r.Context(), auth.User, p)
	writeMutation(w, http.StatusCreated, map[string]any{"subject": row}, err)
}
func (h *Handler) updateSubject(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateMutation(w, r)
	if !ok {
		return
	}
	var p taxonomy.SubjectPatch
	if !decodeJSON(w, r, &p) {
		return
	}
	row, err := h.service.UpdateSubject(r.Context(), auth.User, chi.URLParam(r, "id"), p)
	writeMutation(w, http.StatusOK, map[string]any{"subject": row}, err)
}
func (h *Handler) createSkill(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateMutation(w, r)
	if !ok {
		return
	}
	var p taxonomy.SkillWrite
	if !decodeJSON(w, r, &p) {
		return
	}
	row, err := h.service.CreateSkill(r.Context(), auth.User, p)
	writeMutation(w, http.StatusCreated, map[string]any{"skill": row}, err)
}
func (h *Handler) updateSkill(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateMutation(w, r)
	if !ok {
		return
	}
	var p taxonomy.SkillPatch
	if !decodeJSON(w, r, &p) {
		return
	}
	row, err := h.service.UpdateSkill(r.Context(), auth.User, chi.URLParam(r, "id"), p)
	writeMutation(w, http.StatusOK, map[string]any{"skill": row}, err)
}

func writeMutation(w http.ResponseWriter, status int, body any, err error) {
	if err == nil {
		writeJSON(w, status, body)
		return
	}
	switch {
	case errors.Is(err, taxonomyapp.ErrInvalidInput):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid taxonomy request"})
	case errors.Is(err, taxonomyapp.ErrForbidden):
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Forbidden"})
	case errors.Is(err, taxonomy.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Taxonomy record not found"})
	case errors.Is(err, taxonomy.ErrHasDependencies):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "لا يمكن الحذف لوجود بيانات مرتبطة. انقل المحتوى والارتباطات أو استخدم الأرشفة."})
	case errors.Is(err, taxonomy.ErrConflict):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "Taxonomy hierarchy conflict"})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Internal server error"})
	}
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(dst); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
		return false
	}
	// A mutation must contain exactly one JSON value. Otherwise a valid first
	// object could be persisted while a trailing second document is ignored.
	// Reading to EOF also enforces MaxBytesReader on trailing whitespace.
	if err := d.Decode(&struct{}{}); !errors.Is(err, io.EOF) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
		return false
	}
	return true
}

func (h *Handler) adminBootstrap(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticateRead(w, r)
	if !ok {
		return
	}
	result, err := h.service.AdminBootstrap(r.Context(), auth.User)
	if err != nil {
		if errors.Is(err, taxonomyapp.ErrForbidden) {
			writeJSON(w, http.StatusForbidden, map[string]string{"message": "Forbidden"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Internal server error"})
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, presentAdminBootstrap(result))
}

func (h *Handler) bootstrap(w http.ResponseWriter, r *http.Request) {
	phase := strings.TrimSpace(r.URL.Query().Get("phase"))
	result, err := h.service.PublicBootstrap(r.Context(), phase)
	if errors.Is(err, taxonomyapp.ErrInvalidPhase) {
		http.Error(w, "invalid taxonomy bootstrap phase", http.StatusBadRequest)
		return
	}
	if err != nil {
		http.Error(w, "taxonomy unavailable", http.StatusInternalServerError)
		return
	}
	if phase == "" {
		phase = "full"
	}
	w.Header().Set("X-Taxonomy-Phase", phase)
	if phase != "full" {
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, presentBootstrap(result))
		return
	}
	// Admin visibility mutations must be reflected by the next public/learner read, so the
	// response is never served from a cache without asking us first ("no-cache" = always
	// revalidate). An ETag lets the browser get a tiny 304 instead of re-downloading the
	// whole payload when nothing changed.
	body, err := json.Marshal(presentBootstrap(result))
	if err != nil {
		http.Error(w, "taxonomy unavailable", http.StatusInternalServerError)
		return
	}
	sum := sha256.Sum256(body)
	// Weak validator remains valid across the HTTP compression layer.
	etag := `W/"` + hex.EncodeToString(sum[:]) + `"`
	w.Header().Set("Cache-Control", "private, no-cache, must-revalidate")
	w.Header().Set("ETag", etag)
	w.Header().Add("Vary", "Accept-Encoding")
	if match := r.Header.Get("If-None-Match"); match != "" && etagMatches(match, etag) {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(append(body, '\n'))
}

type adminPathResponse struct {
	IsVisible        *bool  `json:"isVisible,omitempty"`
	ID               string `json:"id"`
	Code             string `json:"code"`
	Name             string `json:"name"`
	ParentPathID     string `json:"parentPathId,omitempty"`
	Description      string `json:"description"`
	SortOrder        int    `json:"sortOrder"`
	Status           string `json:"status"`
	Color            string `json:"color,omitempty"`
	Icon             string `json:"icon,omitempty"`
	IconURL          string `json:"iconUrl,omitempty"`
	IconStyle        string `json:"iconStyle,omitempty"`
	ShowInHome       *bool  `json:"showInHome,omitempty"`
	ShowInNavbar     *bool  `json:"showInNavbar,omitempty"`
	ShowSubjectCards *bool  `json:"showSubjectCards,omitempty"`
	ShowMockExamCard *bool  `json:"showMockExamCard,omitempty"`
	ShowPackageCard  *bool  `json:"showPackageCard,omitempty"`
	Settings         any    `json:"settings,omitempty"`
}
type adminLevelResponse struct {
	IsVisible *bool  `json:"isVisible,omitempty"`
	ID        string `json:"id"`
	PathID    string `json:"pathId"`
	Code      string `json:"code"`
	Name      string `json:"name"`
	SortOrder int    `json:"sortOrder"`
	Status    string `json:"status"`
	Icon      string `json:"icon,omitempty"`
	IconURL   string `json:"iconUrl,omitempty"`
}
type adminSubjectResponse struct {
	IsVisible *bool          `json:"isVisible,omitempty"`
	ID        string         `json:"id"`
	PathID    string         `json:"pathId"`
	LevelID   string         `json:"levelId,omitempty"`
	Code      string         `json:"code"`
	Name      string         `json:"name"`
	SortOrder int            `json:"sortOrder"`
	Status    string         `json:"status"`
	Color     string         `json:"color,omitempty"`
	Icon      string         `json:"icon,omitempty"`
	IconURL   string         `json:"iconUrl,omitempty"`
	IconStyle string         `json:"iconStyle,omitempty"`
	Settings  map[string]any `json:"settings,omitempty"`
}
type adminSkillResponse struct {
	ID            string `json:"id"`
	SubjectID     string `json:"subjectId"`
	SectionID     string `json:"sectionId,omitempty"`
	ParentSkillID string `json:"parentSkillId,omitempty"`
	Code          string `json:"code"`
	Name          string `json:"name"`
	Description   string `json:"description"`
	Kind          string `json:"kind"`
	SortOrder     int    `json:"sortOrder"`
	Status        string `json:"status"`
}

type pathResponse struct {
	ID               string `json:"id"`
	Code             string `json:"code"`
	Name             string `json:"name"`
	ParentPathID     string `json:"parentPathId,omitempty"`
	Description      string `json:"description"`
	SortOrder        int    `json:"sortOrder"`
	Color            string `json:"color,omitempty"`
	Icon             string `json:"icon,omitempty"`
	IconURL          string `json:"iconUrl,omitempty"`
	IconStyle        string `json:"iconStyle,omitempty"`
	ShowInHome       *bool  `json:"showInHome,omitempty"`
	ShowInNavbar     *bool  `json:"showInNavbar,omitempty"`
	ShowSubjectCards *bool  `json:"showSubjectCards,omitempty"`
	ShowMockExamCard *bool  `json:"showMockExamCard,omitempty"`
	ShowPackageCard  *bool  `json:"showPackageCard,omitempty"`
	Settings         any    `json:"settings,omitempty"`
}
type levelResponse struct {
	ID        string `json:"id"`
	PathID    string `json:"pathId"`
	Code      string `json:"code"`
	Name      string `json:"name"`
	SortOrder int    `json:"sortOrder"`
	Icon      string `json:"icon,omitempty"`
	IconURL   string `json:"iconUrl,omitempty"`
}
type subjectResponse struct {
	ID        string         `json:"id"`
	PathID    string         `json:"pathId"`
	LevelID   string         `json:"levelId,omitempty"`
	Code      string         `json:"code"`
	Name      string         `json:"name"`
	SortOrder int            `json:"sortOrder"`
	Color     string         `json:"color,omitempty"`
	Icon      string         `json:"icon,omitempty"`
	IconURL   string         `json:"iconUrl,omitempty"`
	IconStyle string         `json:"iconStyle,omitempty"`
	Settings  map[string]any `json:"settings,omitempty"`
}
type skillResponse struct {
	ID            string `json:"id"`
	SubjectID     string `json:"subjectId"`
	SectionID     string `json:"sectionId,omitempty"`
	ParentSkillID string `json:"parentSkillId,omitempty"`
	Code          string `json:"code"`
	Name          string `json:"name"`
	Description   string `json:"description"`
	Kind          string `json:"kind"`
	SortOrder     int    `json:"sortOrder"`
}

type skillSectionResponse struct {
	ID        string `json:"id"`
	SubjectID string `json:"subjectId"`
	Name      string `json:"name"`
	SortOrder int    `json:"sortOrder"`
	Status    string `json:"status,omitempty"`
}

func presentSkillSections(rows []taxonomy.SkillSection, admin bool) []skillSectionResponse {
	sections := make([]skillSectionResponse, 0, len(rows))
	for _, row := range rows {
		section := skillSectionResponse{ID: row.ID, SubjectID: row.SubjectID, Name: row.Name, SortOrder: row.SortOrder}
		if admin {
			section.Status = string(row.Status)
		}
		sections = append(sections, section)
	}
	return sections
}

func presentAdminBootstrap(value taxonomy.Bootstrap) map[string]any {
	paths := make([]adminPathResponse, 0, len(value.Paths))
	for _, row := range value.Paths {
		paths = append(paths, adminPathResponse{
			IsVisible:        row.IsVisible,
			ID:               row.ID,
			Code:             row.Code,
			Name:             row.Name,
			ParentPathID:     row.ParentPathID,
			Description:      row.Description,
			SortOrder:        row.SortOrder,
			Status:           string(row.Status),
			Color:            row.Color,
			Icon:             row.Icon,
			IconURL:          row.IconURL,
			IconStyle:        row.IconStyle,
			ShowInHome:       row.ShowInHome,
			ShowInNavbar:     row.ShowInNavbar,
			ShowSubjectCards: row.ShowSubjectCards,
			ShowMockExamCard: row.ShowMockExamCard,
			ShowPackageCard:  row.ShowPackageCard,
			Settings:         row.Settings,
		})
	}
	levels := make([]adminLevelResponse, 0, len(value.Levels))
	for _, row := range value.Levels {
		levels = append(levels, adminLevelResponse{
			IsVisible: row.IsVisible,
			ID:        row.ID,
			PathID:    row.PathID,
			Code:      row.Code,
			Name:      row.Name,
			SortOrder: row.SortOrder,
			Status:    string(row.Status),
			Icon:      row.Icon,
			IconURL:   row.IconURL,
		})
	}
	subjects := make([]adminSubjectResponse, 0, len(value.Subjects))
	for _, row := range value.Subjects {
		subjects = append(subjects, adminSubjectResponse{
			IsVisible: row.IsVisible,
			ID:        row.ID,
			PathID:    row.PathID,
			LevelID:   row.LevelID,
			Code:      row.Code,
			Name:      row.Name,
			SortOrder: row.SortOrder,
			Status:    string(row.Status),
			Color:     row.Color,
			Icon:      row.Icon,
			IconURL:   row.IconURL,
			IconStyle: row.IconStyle,
			Settings:  row.Settings,
		})
	}
	skills := make([]adminSkillResponse, 0, len(value.Skills))
	for _, row := range value.Skills {
		skills = append(skills, adminSkillResponse{
			ID:            row.ID,
			SubjectID:     row.SubjectID,
			SectionID:     row.SectionID,
			ParentSkillID: row.ParentSkillID,
			Code:          row.Code,
			Name:          row.Name,
			Description:   row.Description,
			Kind:          row.Kind,
			SortOrder:     row.SortOrder,
			Status:        string(row.Status),
		})
	}
	return map[string]any{"snapshot": taxonomy.TaxonomySnapshot(value), "paths": paths, "levels": levels, "subjects": subjects, "sections": presentSkillSections(value.Sections, true), "skills": skills}
}

func presentBootstrap(value taxonomy.Bootstrap) map[string]any {
	paths := make([]pathResponse, 0, len(value.Paths))
	for _, row := range value.Paths {
		paths = append(paths, pathResponse{
			ID:               row.ID,
			Code:             row.Code,
			Name:             row.Name,
			ParentPathID:     row.ParentPathID,
			Description:      row.Description,
			SortOrder:        row.SortOrder,
			Color:            row.Color,
			Icon:             row.Icon,
			IconURL:          row.IconURL,
			IconStyle:        row.IconStyle,
			ShowInHome:       row.ShowInHome,
			ShowInNavbar:     row.ShowInNavbar,
			ShowSubjectCards: row.ShowSubjectCards,
			ShowMockExamCard: row.ShowMockExamCard,
			ShowPackageCard:  row.ShowPackageCard,
			Settings:         row.Settings,
		})
	}
	levels := make([]levelResponse, 0, len(value.Levels))
	for _, row := range value.Levels {
		levels = append(levels, levelResponse{
			ID:        row.ID,
			PathID:    row.PathID,
			Code:      row.Code,
			Name:      row.Name,
			SortOrder: row.SortOrder,
			Icon:      row.Icon,
			IconURL:   row.IconURL,
		})
	}
	subjects := make([]subjectResponse, 0, len(value.Subjects))
	for _, row := range value.Subjects {
		subjects = append(subjects, subjectResponse{
			ID:        row.ID,
			PathID:    row.PathID,
			LevelID:   row.LevelID,
			Code:      row.Code,
			Name:      row.Name,
			SortOrder: row.SortOrder,
			Color:     row.Color,
			Icon:      row.Icon,
			IconURL:   row.IconURL,
			IconStyle: row.IconStyle,
			Settings:  row.Settings,
		})
	}
	skills := make([]skillResponse, 0, len(value.Skills))
	for _, row := range value.Skills {
		skills = append(skills, skillResponse{
			ID:            row.ID,
			SubjectID:     row.SubjectID,
			SectionID:     row.SectionID,
			ParentSkillID: row.ParentSkillID,
			Code:          row.Code,
			Name:          row.Name,
			Description:   row.Description,
			Kind:          row.Kind,
			SortOrder:     row.SortOrder,
		})
	}
	return map[string]any{"paths": paths, "levels": levels, "subjects": subjects, "sections": presentSkillSections(value.Sections, false), "skills": skills}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func etagMatches(header, etag string) bool {
	etag = strings.TrimPrefix(etag, "W/")
	for _, part := range strings.Split(header, ",") {
		part = strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(part), "W/"))
		if part == etag || part == "*" {
			return true
		}
	}
	return false
}
