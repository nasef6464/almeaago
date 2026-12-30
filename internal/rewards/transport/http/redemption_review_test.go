package rewardshttp

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

type redemptionReviewStub struct {
	*stubRepo
	calls   int
	account string
	status  rewards.RedemptionStatus
	before  *rewards.RedemptionReviewCursor
}

func (s *redemptionReviewStub) ReviewRedemptions(_ context.Context, account string, status rewards.RedemptionStatus, before *rewards.RedemptionReviewCursor) (rewards.RedemptionReview, error) {
	s.calls++
	s.account = account
	s.status = status
	s.before = before
	return rewards.RedemptionReview{AccountID: account, Status: status, Limit: 20, Before: before, Items: []rewards.RedemptionReviewItem{{ID: "fixture", Status: status, APAmount: 15, CreatedAt: time.Unix(0, 0), UpdatedAt: time.Unix(0, 0)}}}, nil
}
func TestRedemptionReviewAdminOnlyBoundedPrivate(t *testing.T) {
	const id = "00000000-0000-4000-8000-000000000001"
	repo := &redemptionReviewStub{stubRepo: &stubRepo{}}
	request := func(role identity.Role, path string, signed bool) *httptest.ResponseRecorder {
		router := New(rewardsapp.NewService(repo), stubAuth{user: identity.User{ID: id, Roles: []identity.Role{role}}})
		r := httptest.NewRequest(http.MethodGet, path, nil)
		if signed {
			r.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "fixture"})
		}
		w := httptest.NewRecorder()
		router.ServeHTTP(w, r)
		return w
	}
	resource := "/admin/redemptions/" + id
	if w := request(identity.RoleAdmin, resource, false); w.Code != 401 {
		t.Fatalf("guest: %d", w.Code)
	}
	for _, role := range []identity.Role{identity.RoleStudent, identity.RoleSupervisor, identity.Role("finance")} {
		if w := request(role, resource, true); w.Code != 403 {
			t.Fatalf("role %s: %d", role, w.Code)
		}
	}
	for _, path := range []string{"/admin/redemptions/no-uuid", resource + "?status=bogus", resource + "?status=reserved&status=failed", resource + "?limit=500", resource + "?status=", resource + "?beforeId=" + id, resource + "?beforeCreatedAt=2026-12-28T08%3A00%3A00Z", resource + "?beforeId=no&beforeCreatedAt=2026-12-28T08%3A00%3A00Z", resource + "?beforeId=" + id + "&beforeCreatedAt=bad", resource + "?beforeId=" + id + "&beforeCreatedAt=2026-12-28T08%3A00%3A00.1234567891Z", resource + "?beforeId=" + id + "&beforeCreatedAt=2026-12-28T08%3A00%3A00%2C123456Z", resource + "?beforeId=" + id + "&beforeCreatedAt=2026-12-28T08%3A00%3A00%2B00%3A00", resource + "?beforeId=" + id + "&beforeId=" + id + "&beforeCreatedAt=2026-12-28T08%3A00%3A00Z"} {
		if w := request(identity.RoleAdmin, path, true); w.Code != 400 {
			t.Fatalf("invalid %s: %d", path, w.Code)
		}
	}
	if repo.calls != 0 {
		t.Fatal("invalid request reached repository")
	}
	for _, query := range []string{"", "?status=failed", "?status=failed&beforeId=" + id + "&beforeCreatedAt=2026-12-28T08%3A00%3A00.123456Z"} {
		w := request(identity.RoleAdmin, resource+query, true)
		if w.Code != 200 || w.Header().Get("Cache-Control") != "private, no-store" || !strings.Contains(w.Body.String(), `"apAmount":"15"`) {
			t.Fatalf("review response %d", w.Code)
		}
		for _, field := range []string{"targetId", "failureReason", "idempotencyKey", "userId"} {
			if strings.Contains(w.Body.String(), field) {
				t.Fatalf("unexpected response field %s", field)
			}
		}
	}
	if repo.calls != 3 || repo.account != id || repo.status != rewards.RedemptionFailed || repo.before == nil || repo.before.ID != id || repo.before.CreatedAt.Nanosecond() != 123456000 {
		t.Errorf("unexpected review parameters: %d %s %s", repo.calls, repo.account, repo.status)
	}
}
