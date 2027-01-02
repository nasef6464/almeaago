package organizationshttp

import (
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"github.com/nasef6464/almeaago/internal/platform/httpguard"
)

type schoolContractHandler struct {
	service *orgapp.SchoolContractService
	auth    Authenticator
}

func NewSchoolContractHandler(service *orgapp.SchoolContractService, auth Authenticator) http.Handler {
	h := &schoolContractHandler{service: service, auth: auth}
	r := chi.NewRouter()
	r.Get("/{schoolId}", h.get)
	r.Put("/{schoolId}", h.upsert)
	return httpguard.GuardUUIDs(r)
}

func (h *schoolContractHandler) authenticate(
	w http.ResponseWriter,
	r *http.Request,
	requireCSRF bool,
) (identityapp.Authenticated, bool) {
	if h.auth == nil {
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Authentication service unavailable"})
		return identityapp.Authenticated{}, false
	}
	auth, err := h.auth.Authenticate(r.Context(), identitysession.Token(r))
	if err != nil {
		writeIdentityError(w, err)
		return identityapp.Authenticated{}, false
	}
	if requireCSRF && h.auth.VerifyCSRF(auth, identitysession.CSRFToken(r)) != nil {
		writeJSON(w, http.StatusForbidden, map[string]string{"message": "Invalid CSRF token"})
		return identityapp.Authenticated{}, false
	}
	return auth, true
}

func presentSchoolContract(contract org.SchoolContract) map[string]any {
	modules := make([]string, 0, len(contract.Modules))
	for _, module := range contract.Modules {
		modules = append(modules, string(module))
	}
	metadata := contract.Metadata
	if len(metadata) == 0 {
		metadata = []byte("{}")
	}
	return map[string]any{
		"id":         contract.ID,
		"schoolId":   contract.SchoolID,
		"status":     contract.Status,
		"modules":    modules,
		"validFrom":  contract.ValidFrom,
		"validUntil": contract.ValidUntil,
		"revision":   contract.Revision,
		"metadata":   json.RawMessage(metadata),
		"createdAt":  contract.CreatedAt,
		"updatedAt":  contract.UpdatedAt,
	}
}

func (h *schoolContractHandler) get(w http.ResponseWriter, r *http.Request) {
	// Module entitlements can be revoked or revised between requests.
	// Never let a cached response outlive the current school contract.
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	contract, err := h.service.Get(r.Context(), auth.User, chi.URLParam(r, "schoolId"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"contract": presentSchoolContract(contract)})
}

func (h *schoolContractHandler) upsert(w http.ResponseWriter, r *http.Request) {
	// Include failures (CSRF, validation, revision conflicts) in the no-store contract.
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, true)
	if !ok {
		return
	}
	var payload struct {
		Status           org.SchoolContractStatus `json:"status"`
		Modules          []org.SchoolModule       `json:"modules"`
		ValidFrom        *time.Time               `json:"validFrom"`
		ValidUntil       *time.Time               `json:"validUntil"`
		ExpectedRevision int                      `json:"expectedRevision"`
		Metadata         json.RawMessage          `json:"metadata"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	contract, err := h.service.Upsert(r.Context(), auth.User, chi.URLParam(r, "schoolId"), org.SchoolContractWrite{
		Status:           payload.Status,
		Modules:          payload.Modules,
		ValidFrom:        payload.ValidFrom,
		ValidUntil:       payload.ValidUntil,
		ExpectedRevision: payload.ExpectedRevision,
		Metadata:         payload.Metadata,
	})
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"contract": presentSchoolContract(contract)})
}
