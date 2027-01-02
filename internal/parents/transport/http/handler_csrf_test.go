package parentshttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	parentapp "github.com/nasef6464/almeaago/internal/parents/application"
	parents "github.com/nasef6464/almeaago/internal/parents/domain"
	parentsdomain "github.com/nasef6464/almeaago/internal/parents/domain"
)

type csrfAuthStub struct{ validToken string }

func (s csrfAuthStub) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{
		User: identity.User{ID: "parent-1", Roles: []identity.Role{identity.RoleParent}},
	}, nil
}

func (s csrfAuthStub) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != s.validToken {
		return errors.New("invalid csrf token")
	}
	return nil
}

type authorityStub struct{ calls int }

func (s *authorityStub) ParentAuthority(context.Context, identity.User) (org.ParentAuthority, error) {
	s.calls++
	return org.ParentAuthority{Relationships: []org.ParentStudentRelationship{
		{ID: "rel-1", StudentID: "student-1", Status: "active"},
	}}, nil
}

type studentDirectoryStub struct{}

func (studentDirectoryStub) ParentStudentProfiles(_ context.Context, _ []string) ([]identity.ParentStudentProfile, error) {
	return []identity.ParentStudentProfile{{ID: "student-1", Name: "طالب"}}, nil
}

type assessmentReaderStub struct{}

func (assessmentReaderStub) ParentStudentAssessmentSnapshots(
	context.Context, []string, time.Time, time.Time, int,
) (map[string]assessment.ParentStudentAssessmentSnapshot, error) {
	return map[string]assessment.ParentStudentAssessmentSnapshot{}, nil
}

func (assessmentReaderStub) ParentStudentResults(
	context.Context, string, int, int,
) (assessment.ParentResultPage, error) {
	return assessment.ParentResultPage{}, nil
}

type learningReaderStub struct{}

func (learningReaderStub) ParentStudentLearningSnapshots(
	context.Context, []string, int,
) (map[string]learning.ParentStudentLearningSnapshot, error) {
	return map[string]learning.ParentStudentLearningSnapshot{}, nil
}

type approvalStoreStub struct{ decisions int }

func (s *approvalStoreStub) ListPendingApprovals(context.Context, []string) ([]parents.PaymentApproval, error) {
	return nil, nil
}

func (s *approvalStoreStub) GetApprovalTarget(context.Context, string) (string, string, string, int, error) {
	return "student-1", "pending", "pending", 1, nil
}

func (s *approvalStoreStub) DecideApproval(
	_ context.Context, requestID, _, decision string, revision int,
) (parents.PaymentApproval, error) {
	s.decisions++
	return parents.PaymentApproval{ID: requestID, Status: decision, Revision: revision}, nil
}

type linkStoreStub struct{ revocations int }

func (s *linkStoreStub) RevokeStudentLink(_ context.Context, _, _ string, undoUntil time.Time) (time.Time, error) {
	s.revocations++
	return undoUntil.Add(-parentapp.UnlinkUndoWindow), nil
}
func (s *linkStoreStub) RestoreStudentLink(context.Context, string, string) error { return nil }
func (s *linkStoreStub) RecentlyUnlinkedStudents(context.Context, string) ([]parentsdomain.RecentlyUnlinkedStudent, error) {
	return nil, nil
}

type reportSenderStub struct{ sends int }

func (s *reportSenderStub) SendParentWeeklySummary(
	context.Context, string, string, string, string,
) (string, int, int, error) {
	s.sends++
	return "campaign-1", 1, 1, nil
}

type parentCSRFHarness struct {
	handler   http.Handler
	authority *authorityStub
	approvals *approvalStoreStub
	links     *linkStoreStub
	sender    *reportSenderStub
}

func newParentCSRFHarness() *parentCSRFHarness {
	h := &parentCSRFHarness{
		authority: &authorityStub{},
		approvals: &approvalStoreStub{},
		links:     &linkStoreStub{},
		sender:    &reportSenderStub{},
	}
	service := parentapp.NewService(
		h.authority, studentDirectoryStub{}, assessmentReaderStub{}, learningReaderStub{},
	).WithExtras(h.approvals, h.links, h.sender)
	h.handler = New(service, csrfAuthStub{validToken: "valid-token"})
	return h
}

func (h *parentCSRFHarness) serviceCalls() int {
	return h.authority.calls + h.approvals.decisions + h.links.revocations + h.sender.sends
}

func TestParentWriteRoutesRequireCSRFToken(t *testing.T) {
	writes := []struct {
		name   string
		method string
		path   string
		body   string
	}{
		{"send weekly report", http.MethodPost, "/weekly-report/send", `{"operationId":"018f0000-0000-7000-b000-0000000000d1"}`},
		{"approve request", http.MethodPost, "/approvals/req-1/approve", `{"expectedRevision":1}`},
		{"reject request", http.MethodPost, "/approvals/req-1/reject", `{"expectedRevision":1}`},
		{"link student", http.MethodPost, "/linked-students", ""},
		{"unlink student", http.MethodDelete, "/linked-students/student-1", ""},
	}
	for _, write := range writes {
		for _, token := range []string{"", "forged-token"} {
			h := newParentCSRFHarness()
			req := httptest.NewRequest(write.method, write.path, strings.NewReader(write.body))
			if token != "" {
				req.Header.Set("X-CSRF-Token", token)
			}
			rec := httptest.NewRecorder()
			h.handler.ServeHTTP(rec, req)
			if rec.Code != http.StatusForbidden {
				t.Errorf("%s with token %q: expected 403, got %d: %s",
					write.name, token, rec.Code, rec.Body.String())
			}
			if h.serviceCalls() != 0 {
				t.Errorf("%s with token %q: service was reached despite missing CSRF verification",
					write.name, token)
			}
		}

		h := newParentCSRFHarness()
		req := httptest.NewRequest(write.method, write.path, strings.NewReader(write.body))
		req.Header.Set("X-CSRF-Token", "valid-token")
		rec := httptest.NewRecorder()
		h.handler.ServeHTTP(rec, req)
		if rec.Code == http.StatusForbidden && strings.Contains(rec.Body.String(), "CSRF") {
			t.Errorf("%s with valid token: rejected as CSRF failure: %s", write.name, rec.Body.String())
		}
		if h.serviceCalls() == 0 {
			t.Errorf("%s with valid token: service was never reached (status %d: %s)",
				write.name, rec.Code, rec.Body.String())
		}
	}
}

func TestParentDecisionRejectsAmbiguousBodyBeforeWrite(t *testing.T) {
	for _, body := range []string{
		`{"expectedRevision":1}{}`,
		`{"expectedRevision":1,"decision":"approved"}`,
		`{"expectedRevision":1}` + strings.Repeat(" ", 8192),
	} {
		h := newParentCSRFHarness()
		req := httptest.NewRequest(http.MethodPost, "/approvals/req-1/reject", strings.NewReader(body))
		req.Header.Set("X-CSRF-Token", "valid-token")
		rec := httptest.NewRecorder()
		h.handler.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest || h.approvals.decisions != 0 {
			t.Fatalf("status %d, decisions %d", rec.Code, h.approvals.decisions)
		}
	}
}

func TestParentReadRoutesDoNotRequireCSRFToken(t *testing.T) {
	h := newParentCSRFHarness()
	rec := httptest.NewRecorder()
	h.handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/authority", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for read without CSRF token, got %d: %s", rec.Code, rec.Body.String())
	}
}
