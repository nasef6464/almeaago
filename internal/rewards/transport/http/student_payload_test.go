package rewardshttp

import (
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

// The student-facing payload must carry only what the rewards UI renders.
// Internal ledger bookkeeping (idempotency keys, metadata, actor ids,
// campaign/rule linkage) must never reach the learner, and a userId query
// parameter must not widen the scope beyond the authenticated student.
func TestStudentRewardsPayloadIsNarrowAndSelfScoped(t *testing.T) {
	repo := &stubRepo{
		summary: &rewards.AccountSummary{
			Account: rewards.Account{
				ID: "acct-secret", SubjectType: rewards.SubjectUser, UserID: "student-123",
				XPBalance: 120, APAvailable: 30, LevelCode: rewards.LevelBronze,
			},
			Entries: []rewards.LedgerEntry{{
				ID: "entry-1", AccountID: "acct-secret", Currency: rewards.CurrencyXP,
				EntryType: rewards.EntryGrant, Amount: 120, SignedDelta: 120,
				FundingSource: rewards.FundingPlatform, CampaignID: "camp-1",
				RuleID: "rule-1", SourceEventType: "lesson_completed",
				SourceEventID: "evt-secret", IdempotencyKey: "idem-secret",
				Reason: "إتمام درس", Metadata: map[string]any{"internal": "note"},
				CreatedBy: "admin-9", CreatedAt: time.Now(),
			}},
		},
		achievements: []rewards.AchievementItem{{
			ID: "ach-1", Code: "first_lesson", Title: "الانطلاقة", Description: "أول درس",
			BadgeIcon: "🚀", RuleCode: "internal_rule", MinXP: 10, Unlocked: true,
		}},
	}
	h := New(rewardsapp.NewService(repo), stubAuth{user: identity.User{ID: "student-123", Roles: []identity.Role{identity.RoleStudent}}})

	req := httptest.NewRequest(http.MethodGet, "/me?limit=10&userId=other-student", nil)
	req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "tok"})
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if repo.lastSubjectID != "student-123" {
		t.Fatalf("scope widened beyond actor: %q", repo.lastSubjectID)
	}
	body := rec.Body.String()
	for _, leaked := range []string{
		"idempotencyKey", "idem-secret", "metadata", "createdBy", "admin-9",
		"accountId", "acct-secret", "sourceEventId", "evt-secret",
		"campaignId", "ruleId", "fundingSource", "subjectType", "userId",
	} {
		if strings.Contains(body, leaked) {
			t.Fatalf("student payload leaks %q: %s", leaked, body)
		}
	}
	for _, want := range []string{`"xpBalance":120`, `"apAvailable":30`, `"signedDelta":120`, `"levelCode":"bronze"`} {
		if !strings.Contains(body, want) {
			t.Fatalf("student payload missing %q: %s", want, body)
		}
	}

	reqAch := httptest.NewRequest(http.MethodGet, "/achievements", nil)
	reqAch.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "tok"})
	recAch := httptest.NewRecorder()
	h.ServeHTTP(recAch, reqAch)
	if recAch.Code != http.StatusOK {
		t.Fatalf("expected 200 achievements, got %d", recAch.Code)
	}
	if strings.Contains(recAch.Body.String(), "ruleCode") || strings.Contains(recAch.Body.String(), "internal_rule") {
		t.Fatalf("achievements payload leaks ruleCode: %s", recAch.Body.String())
	}
	if !strings.Contains(recAch.Body.String(), `"unlocked":true`) {
		t.Fatalf("achievements payload missing unlock state: %s", recAch.Body.String())
	}
}
