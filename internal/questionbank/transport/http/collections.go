package questionhttp

import (
	"github.com/go-chi/chi/v5"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	"net/http"
)

func (h *Handler) listCollections(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	q := r.URL.Query()
	rows, err := h.service.ListCollections(r.Context(), auth.User, q.Get("pathId"), q.Get("subjectId"))
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, map[string]any{"items": rows})
}
func (h *Handler) saveCollection(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var in struct {
		question.Collection
		ShowLibrary *bool   `json:"showLibrary"`
		Description *string `json:"description"`
		SortOrder   *int    `json:"sortOrder"`
		IsArchived  *bool   `json:"isArchived"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	in.Collection.ID = chi.URLParam(r, "collectionId")
	if in.ShowLibrary != nil {
		in.Collection.ShowLibrary = *in.ShowLibrary
		in.Collection.ShowLibrarySet = true
	}
	if in.Description != nil {
		in.Collection.Description = *in.Description
		in.Collection.DescriptionSet = true
	}
	if in.SortOrder != nil {
		in.Collection.SortOrder = *in.SortOrder
		in.Collection.SortOrderSet = true
	}
	if in.IsArchived != nil {
		in.Collection.IsArchived = *in.IsArchived
		in.Collection.IsArchivedSet = true
	}
	out, err := h.service.SaveCollection(r.Context(), auth.User, in.Collection)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"item": out})
}
func (h *Handler) getCollectionsForQuestion(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	ids, err := h.service.QuestionCollectionIDs(r.Context(), auth.User, chi.URLParam(r, "id"))
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, map[string]any{"collectionIds": ids})
}
func (h *Handler) setCollectionsForQuestion(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var input struct {
		IDs *[]string `json:"collectionIds"`
	}
	if !decodeJSON(w, r, &input) {
		return
	}
	if input.IDs == nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "collectionIds is required"})
		return
	}
	if err := h.service.SetQuestionCollectionIDs(r.Context(), auth.User, chi.URLParam(r, "id"), *input.IDs); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"collectionIds": *input.IDs})
}

func (h *Handler) collectionCatalog(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	rows, err := h.service.CollectionCatalog(r.Context(), q.Get("pathId"), q.Get("subjectId"), q.Get("surface"))
	if err != nil {
		writeError(w, err)
		return
	}
	type label struct {
		ID        string `json:"id"`
		Name      string `json:"name"`
		Color     string `json:"color"`
		SubjectID string `json:"subjectId"`
	}
	out := make([]label, 0, len(rows))
	for _, c := range rows {
		out = append(out, label{c.ID, c.Name, c.Color, c.SubjectID})
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, map[string]any{"items": out})
}

func (h *Handler) changeCollectionMembers(w http.ResponseWriter, r *http.Request) {
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var in struct {
		QuestionIDs []string `json:"questionIds"`
		Operation   string   `json:"operation"`
	}
	if !decodeJSON(w, r, &in) {
		return
	}
	if in.Operation != "add" && in.Operation != "remove" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid collection membership operation"})
		return
	}
	changed, err := h.service.ChangeCollectionMembers(r.Context(), auth.User, chi.URLParam(r, "collectionId"), in.QuestionIDs, in.Operation == "add")
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]int{"changed": changed})
}

func (h *Handler) changeMatchingCollectionMembers(w http.ResponseWriter, r *http.Request) {
	apply := r.Method == http.MethodPost
	auth, ok := h.authenticate(w, r, apply)
	if !ok {
		return
	}
	op := r.URL.Query().Get("operation")
	filters, valid := parseListQuery(r)
	if !valid || (op != "add" && op != "remove") {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid bank operation or filters"})
		return
	}
	var token *string
	if apply {
		var in struct {
			Token string `json:"token"`
		}
		if !decodeJSON(w, r, &in) {
			return
		}
		token = &in.Token
	}
	out, err := h.service.ChangeMatchingCollectionMembers(r.Context(), auth.User, chi.URLParam(r, "collectionId"), filters, op == "add", token)
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "private, no-store")
	writeJSON(w, http.StatusOK, out)
}
