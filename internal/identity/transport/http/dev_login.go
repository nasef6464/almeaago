package identityhttp

import (
	"net"
	"net/http"
)

// devLogin is development-only and labelled in every response. It stands in
// for Google/WhatsApp/email provider sign-in against seeded demo accounts.
// Loopback only: even if DEV_AUTH_ENABLED leaks into a deployed config
// (config already refuses production/staging), remote callers get 404.
func (h *Handler) devLogin(w http.ResponseWriter, r *http.Request) {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil || !net.ParseIP(host).IsLoopback() {
		http.NotFound(w, r)
		return
	}
	var payload struct {
		Provider string `json:"provider"`
		Email    string `json:"email"`
	}
	if !decodeJSON(w, r, &payload) {
		return
	}
	result, err := h.service.DevLogin(r.Context(), payload.Provider, payload.Email)
	if err != nil {
		writeApplicationError(w, err)
		return
	}
	w.Header().Set("X-Almeaa-Dev-Auth", "development-only:"+payload.Provider)
	h.writeAuthResult(w, http.StatusOK, result)
}
