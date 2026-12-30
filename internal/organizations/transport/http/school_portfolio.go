package organizationshttp

import (
	"net/http"
	"net/url"
	"strconv"

	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

type portfolioSchoolResponse struct {
	schoolResponse
	ContractEffective bool `json:"contractEffective"`
	ReadinessScore    int  `json:"readinessScore"`
}

func parseSchoolPortfolioQuery(r *http.Request) (org.SchoolPortfolioQuery, error) {
	q := org.SchoolPortfolioQuery{Page: 1, Limit: 25, Readiness: "all"}
	valuesByKey, err := url.ParseQuery(r.URL.RawQuery)
	if err != nil {
		return q, orgapp.ErrInvalidInput
	}
	for key, values := range valuesByKey {
		if len(values) != 1 {
			return q, orgapp.ErrInvalidInput
		}
		switch key {
		case "page":
			n, err := strconv.Atoi(values[0])
			if err != nil {
				return q, orgapp.ErrInvalidInput
			}
			q.Page = n
		case "limit":
			n, err := strconv.Atoi(values[0])
			if err != nil {
				return q, orgapp.ErrInvalidInput
			}
			q.Limit = n
		case "search":
			q.Search = values[0]
		case "readiness":
			q.Readiness = values[0]
		default:
			return q, orgapp.ErrInvalidInput
		}
	}
	return q, nil
}
func (h *Handler) schoolPortfolio(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	q, err := parseSchoolPortfolioQuery(r)
	if err != nil {
		writeError(w, err)
		return
	}
	out, err := h.service.SchoolPortfolio(r.Context(), auth.User, q)
	if err != nil {
		writeError(w, err)
		return
	}
	items := make([]portfolioSchoolResponse, 0, len(out.Schools))
	for _, item := range out.Schools {
		items = append(items, portfolioSchoolResponse{presentSchool(item.School), item.ContractEffective, item.ReadinessScore})
	}
	writeJSON(w, http.StatusOK, map[string]any{"schools": items, "page": out.Page, "limit": out.Limit, "hasMore": out.HasMore})
}
func (h *Handler) schoolPortfolioSummary(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	auth, ok := h.authenticate(w, r, false)
	if !ok {
		return
	}
	if r.URL.RawQuery != "" {
		writeError(w, orgapp.ErrInvalidInput)
		return
	}
	out, err := h.service.SchoolPortfolioSummary(r.Context(), auth.User)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}
