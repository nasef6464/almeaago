package organizationshttp

import (
	orgapp "github.com/nasef6464/almeaago/internal/organizations/application"
	"net/http"
	"strconv"
	"strings"
)

func parsePageLimit(r *http.Request, page, limit *int) error {
	*page = 1
	*limit = 50
	if raw := strings.TrimSpace(r.URL.Query().Get("page")); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 1 {
			return orgapp.ErrInvalidInput
		}
		*page = value
	}
	if raw := strings.TrimSpace(r.URL.Query().Get("limit")); raw != "" {
		value, err := strconv.Atoi(raw)
		if err != nil || value < 1 || value > 100 {
			return orgapp.ErrInvalidInput
		}
		*limit = value
	}
	return nil
}

func pagination(page, limit, total int) map[string]int {
	totalPages := 0
	if total > 0 {
		totalPages = (total + limit - 1) / limit
	}
	return map[string]int{
		"page": page, "limit": limit, "total": total, "totalPages": totalPages,
	}
}
