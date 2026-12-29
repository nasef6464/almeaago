package rewardshttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

type stubAuth struct {
	user identity.User
}

func (s stubAuth) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	if token == "" {
		return identityapp.Authenticated{}, errors.New("unauthorized")
	}
	return identityapp.Authenticated{User: s.user}, nil
}
func (s stubAuth) VerifyCSRF(identityapp.Authenticated, string) error { return nil }

type stubRepo struct {
	lastSubjectID string
}

func (s *stubRepo) EnsureAccount(context.Context, rewards.SubjectType, string) (rewards.Account, error) {
	return rewards.Account{}, nil
}
func (s *stubRepo) GetAccountSummary(_ context.Context, _ rewards.SubjectType, subjectID string, _ int) (rewards.AccountSummary, error) {
	s.lastSubjectID = subjectID
	return rewards.AccountSummary{
		Account: rewards.Account{ID: "acct-1", SubjectType: rewards.SubjectUser, UserID: subjectID, APAvailable: 50, LevelCode: rewards.LevelBronze},
		Entries: []rewards.LedgerEntry{},
	}, nil
}
func (s *stubRepo) SubmitNomination(context.Context, string, rewards.NominationInput) (rewards.Nomination, error) {
	return rewards.Nomination{}, nil
}
func (s *stubRepo) ListNominations(context.Context, string, bool, string, string) ([]rewards.Nomination, error) {
	return nil, nil
}
func (s *stubRepo) FinishNomination(context.Context, string, string, bool) error { return nil }
func (s *stubRepo) ListAppeals(context.Context, string, string, bool) ([]rewards.Appeal, error) {
	return []rewards.Appeal{}, nil
}
func (s *stubRepo) SubmitAppeal(context.Context, string, string, string) error { return nil }
func (s *stubRepo) ReplyAppeal(context.Context, string, string, string) error  { return nil }

func (s *stubRepo) AdminActivity(context.Context) (rewards.AdminActivity, error) {
	return rewards.AdminActivity{}, nil
}
func (s *stubRepo) ListCampaigns(context.Context) ([]rewards.Campaign, error) { return nil, nil }
func (s *stubRepo) CreateCampaignWithBudget(context.Context, rewardsapp.CreateCampaignInput) (rewards.Campaign, rewards.Budget, error) {
	return rewards.Campaign{}, rewards.Budget{}, nil
}
func (s *stubRepo) CreateRule(context.Context, rewardsapp.CreateRuleInput) (rewards.Rule, error) {
	return rewards.Rule{}, nil
}
func (s *stubRepo) RecordEventGrant(context.Context, rewardsapp.GrantEventInput) (rewardsapp.GrantEventResult, error) {
	return rewardsapp.GrantEventResult{}, nil
}
func (s *stubRepo) ReserveSpend(context.Context, rewardsapp.ReserveSpendInput) (rewardsapp.ReserveSpendResult, error) {
	return rewardsapp.ReserveSpendResult{}, nil
}
func (s *stubRepo) ConfirmRedemption(context.Context, string, string, string) (rewards.Redemption, error) {
	return rewards.Redemption{}, nil
}
func (s *stubRepo) ReleaseRedemption(context.Context, string, string, string, string) (rewards.Redemption, error) {
	return rewards.Redemption{}, nil
}
func (s *stubRepo) ReverseEntry(context.Context, string, string, string, string) (rewards.LedgerEntry, error) {
	return rewards.LedgerEntry{}, nil
}
func (s *stubRepo) RecordAdjustment(context.Context, rewardsapp.AdjustmentInput) (rewards.LedgerEntry, error) {
	return rewards.LedgerEntry{}, nil
}
func (s *stubRepo) ReconcileAccount(context.Context, string) (rewards.ReconciliationReport, error) {
	return rewards.ReconciliationReport{}, nil
}
func (s *stubRepo) PendingBudgets(context.Context, string) ([]rewards.ReviewBudget, error) {
	return nil, rewards.ErrReviewForbidden
}
func (s *stubRepo) ApproveBudget(context.Context, string, string, int, int64) error {
	return rewards.ErrReviewForbidden
}
func (s *stubRepo) ReconcileBudgets(context.Context) ([]rewards.BudgetReconciliationReport, error) {
	return []rewards.BudgetReconciliationReport{}, nil
}
func (s *stubRepo) ReconcileBudget(context.Context, string) (rewards.BudgetReconciliationReport, error) {
	return rewards.BudgetReconciliationReport{}, nil
}
func (s *stubRepo) GetKillSwitch(context.Context) (rewards.KillSwitchState, error) {
	return rewards.KillSwitchState{Enabled: true}, nil
}
func (s *stubRepo) SetKillSwitch(_ context.Context, enabled bool, actorUserID, reason string) (rewards.KillSwitchState, error) {
	return rewards.KillSwitchState{Enabled: enabled, UpdatedBy: actorUserID, Reason: reason}, nil
}
func (s *stubRepo) ListAchievements(context.Context, string) ([]rewards.AchievementItem, error) {
	return nil, nil
}
func (s *stubRepo) UnlockMatchingAchievements(context.Context, string, string, string, int64) error {
	return nil
}

func TestRewardsHandlerScopeAndAuth(t *testing.T) {
	repo := &stubRepo{}
	svc := rewardsapp.NewService(repo)
	h := New(svc, stubAuth{user: identity.User{ID: "student-123", Roles: []identity.Role{identity.RoleStudent}}})

	// Unauthenticated request -> 401
	reqUnauth := httptest.NewRequest(http.MethodGet, "/me", nil)
	recUnauth := httptest.NewRecorder()
	h.ServeHTTP(recUnauth, reqUnauth)
	if recUnauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 for unauthenticated /me, got %d", recUnauth.Code)
	}

	// Authenticated student /me -> 200 scoped strictly to student-123
	reqMe := httptest.NewRequest(http.MethodGet, "/me", nil)
	reqMe.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "tok"})
	recMe := httptest.NewRecorder()
	h.ServeHTTP(recMe, reqMe)
	if recMe.Code != http.StatusOK || repo.lastSubjectID != "student-123" {
		t.Fatalf("expected 200 scoped to student-123, got %d (%s)", recMe.Code, repo.lastSubjectID)
	}

	// Student attempting admin campaign creation or kill-switch toggle -> 403
	reqAdmin := httptest.NewRequest(http.MethodPost, "/admin/campaigns", strings.NewReader(`{"code":"C1","title":"T"}`))
	reqAdmin.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "tok"})
	recAdmin := httptest.NewRecorder()
	h.ServeHTTP(recAdmin, reqAdmin)
	if recAdmin.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for student on /admin/campaigns, got %d", recAdmin.Code)
	}

	reqKS := httptest.NewRequest(http.MethodPut, "/admin/settings/kill-switch", strings.NewReader(`{"enabled":false,"reason":"test"}`))
	reqKS.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "tok"})
	recKS := httptest.NewRecorder()
	h.ServeHTTP(recKS, reqKS)
	if recKS.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for student on /admin/settings/kill-switch, got %d", recKS.Code)
	}
}

func TestAdminActivityRequiresAdminAndOptIn(t *testing.T) {
	for _, tt := range []struct {
		role     identity.Role
		query    string
		status   int
		activity bool
	}{
		{identity.RoleAdmin, "", 200, false},
		{identity.RoleAdmin, "?activity=recent", 200, true},
		{identity.RoleTeacher, "?activity=recent", 403, false},
		{identity.RoleStudent, "?activity=recent", 403, false},
		{identity.RoleParent, "?activity=recent", 403, false},
		{identity.RoleSupervisor, "?activity=recent", 403, false},
		{identity.RoleSchoolAdmin, "?activity=recent", 403, false},
	} {
		h := New(rewardsapp.NewService(&stubRepo{}), stubAuth{user: identity.User{ID: "actor", Roles: []identity.Role{tt.role}}})
		req := httptest.NewRequest(http.MethodGet, "/admin/campaigns"+tt.query, nil)
		req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "tok"})
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != tt.status || rec.Header().Get("Cache-Control") != "private, no-store" || strings.Contains(rec.Body.String(), `"activity"`) != tt.activity {
			t.Errorf("%s %s: status %d cache %q response %s", tt.role, tt.query, rec.Code, rec.Header().Get("Cache-Control"), rec.Body.String())
		}
	}
}

func TestAppealRoutesValidateRoleScopeAndBody(t *testing.T) {
	const id = "018f0000-0000-7000-8000-000000000001"
	const message = `{"text":"طلب مراجعة"}`
	for _, tc := range []struct {
		role       identity.Role
		path, body string
		want       int
	}{
		{identity.RoleStudent, "/appeals", "", 200},
		{identity.RoleStudent, "/appeals?before=bad", "", 400},
		{identity.RoleStudent, "/appeals/" + id, message, 204},
		{identity.RoleStudent, "/appeals/" + id, `{"text":" "}`, 400},
		{identity.RoleStudent, "/appeals/" + id, `{"text":"test","actorId":"other"}`, 400},
		{identity.RoleStudent, "/appeals/" + id, message + message, 400},
		{identity.RoleStudent, "/appeals/" + id, `{"text":"` + strings.Repeat("س", 501) + `"}`, 400},
		{identity.RoleStudent, "/appeals/not-an-id", message, 400},
		{identity.RoleTeacher, "/appeals/" + id, message, 403},
		{identity.RoleParent, "/appeals", "", 403},
		{identity.RoleSchoolAdmin, "/admin/appeals", "", 403},
		{identity.RoleSupervisor, "/admin/appeals/" + id + "/reply", message, 403},
		{identity.RoleStudent, "/admin/appeals/" + id + "/reply", message, 403},
		{identity.RoleAdmin, "/admin/appeals/" + id + "/reply", message, 204},
	} {
		method := http.MethodGet
		if tc.body != "" {
			method = http.MethodPost
		}
		h := New(rewardsapp.NewService(&stubRepo{}), stubAuth{user: identity.User{ID: "actor", Roles: []identity.Role{tc.role}}})
		req := httptest.NewRequest(method, tc.path, strings.NewReader(tc.body))
		req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "tok"})
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != tc.want || rec.Header().Get("Cache-Control") != "private, no-store" {
			t.Errorf("%s %s: got %d want %d", tc.role, tc.path, rec.Code, tc.want)
		}
	}
}

func TestBudgetReviewIsAdminOnly(t *testing.T) {
	for _, role := range []identity.Role{identity.RoleAdmin, identity.RoleStudent, identity.RoleTeacher, identity.RoleSupervisor, identity.RoleParent, identity.RoleSchoolAdmin} {
		h := New(rewardsapp.NewService(&stubRepo{}), stubAuth{user: identity.User{ID: "actor", Roles: []identity.Role{role}}})
		req := httptest.NewRequest(http.MethodGet, "/admin/reconcile-budgets", nil)
		req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "tok"})
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		want := http.StatusForbidden
		if role == identity.RoleAdmin {
			want = http.StatusOK
		}
		if rec.Code != want || rec.Header().Get("Cache-Control") != "private, no-store" || strings.Contains(rec.Body.String(), `"budgets"`) != (role == identity.RoleAdmin) {
			t.Errorf("%s: got %d %s", role, rec.Code, rec.Body.String())
		}
	}
}

func TestPlatformRolesDoNotImplyBudgetApproval(t *testing.T) {
	for _, role := range []identity.Role{identity.RoleAdmin, identity.RoleStudent, identity.RoleParent, identity.RoleSupervisor, identity.RoleTeacher, identity.RoleSchoolAdmin} {
		h := New(rewardsapp.NewService(&stubRepo{}), stubAuth{user: identity.User{ID: "actor", Roles: []identity.Role{role}}})
		for _, method := range []string{http.MethodGet, http.MethodPost} {
			path := "/finance/budgets"
			if method == http.MethodPost {
				path += "/018f0000-0000-7000-8000-000000000001/approve"
			}
			req := httptest.NewRequest(method, path, strings.NewReader(`{"revision":1,"apCap":0}`))
			req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "tok"})
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			if rec.Code != http.StatusForbidden || rec.Header().Get("Cache-Control") != "private, no-store" {
				t.Errorf("%s %s: %d", role, method, rec.Code)
			}
		}
	}
}
