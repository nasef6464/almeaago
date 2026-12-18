package realtimehttp

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	realtimeapp "github.com/nasef6464/almeaago/internal/realtime/application"
)

func ordinalParam(r *http.Request) (int, error) {
	value, err := strconv.Atoi(chi.URLParam(r, "ordinal"))
	if err != nil || value < 0 {
		return 0, realtimeapp.ErrInvalidInput
	}
	return value, nil
}

func positiveQuery(r *http.Request, key string, fallback, max int) (int, error) {
	raw := strings.TrimSpace(r.URL.Query().Get(key))
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value < 1 || value > max {
		return 0, realtimeapp.ErrInvalidInput
	}
	return value, nil
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(dst); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
		return false
	}
	var trailing json.RawMessage
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid request"})
		return false
	}
	return true
}

func decodeOptionalJSON(w http.ResponseWriter, r *http.Request, dst any) bool {
	if r.Body == nil || r.ContentLength == 0 {
		return true
	}
	return decodeJSON(w, r, dst)
}

func writeIdentityError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, identityapp.ErrUnauthenticated):
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Authentication required"})
	case errors.Is(err, identityapp.ErrCSRF), errors.Is(err, identityapp.ErrAccountDisabled):
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Forbidden"})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Internal server error"})
	}
}

func writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, realtimeapp.ErrInvalidInput), errors.Is(err, questionapp.ErrInvalidInput),
		errors.Is(err, questionapp.ErrClassroomQuestionUnavailable):
		writeJSON(w, http.StatusBadRequest, map[string]string{"message": "Invalid classroom request"})
	case errors.Is(err, realtimeapp.ErrForbidden):
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Forbidden"})
	case errors.Is(err, realtimeapp.ErrNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"message": "Classroom session not found"})
	case errors.Is(err, realtimeapp.ErrConflict):
		writeJSON(w, http.StatusConflict, map[string]string{"message": "Classroom state conflict"})
	case errors.Is(err, realtimeapp.ErrUnavailable):
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Realtime service unavailable"})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"message": "Internal server error"})
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}
