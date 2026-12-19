package aihttp

import (
	"bytes"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	aiapp "github.com/nasef6464/almeaago/internal/ai/application"
	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// writeDeadlineRecorder is an httptest recorder that also exposes the deadline
// the handler sets through http.ResponseController.
type writeDeadlineRecorder struct {
	*httptest.ResponseRecorder
	deadline time.Time
	calls    int
}

func (w *writeDeadlineRecorder) SetWriteDeadline(deadline time.Time) error {
	w.deadline = deadline
	w.calls++
	return nil
}

// writeDeadlineUnwrapper models middleware wrappers such as chi's compressor:
// http.ResponseController reaches the underlying writer through Unwrap.
type writeDeadlineUnwrapper struct {
	http.ResponseWriter
}

func (w writeDeadlineUnwrapper) Unwrap() http.ResponseWriter { return w.ResponseWriter }

// failingWriteDeadlineRecorder models a writer that advertises deadline support
// but rejects the call, e.g. a connection that is already gone.
type failingWriteDeadlineRecorder struct {
	*httptest.ResponseRecorder
}

func (w *failingWriteDeadlineRecorder) SetWriteDeadline(time.Time) error {
	return errors.New("write deadline unavailable")
}

func newWriteDeadlineTestHandler() http.Handler {
	authStub := staticAuthStub{
		user: identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}},
	}
	client := &mockMultimodalHTTPClient{
		result: ai.ProviderCallResult{
			Text:  `[{"text":"ما ناتج جمع 15 + 25؟","options":["30","35","40","45"],"correctAnswer":2,"explanation":"15 + 25 = 40","difficulty":"easy","skills":["العمليات الحسابية"]}]`,
			Model: "gemini-2.5-flash",
		},
	}
	svc := aiapp.NewService(repoWithGeminiStub{}, nil, nil, client, aiapp.Config{}).
		WithAssessmentGeneratorScope(generatorScopeStub{hasScope: true, canAuthor: true})
	return New(svc, authStub)
}

func writeDeadlineTestRequest() *http.Request {
	req := httptest.NewRequest(http.MethodPost, "/generate-assessment", bytes.NewBufferString(`{"promptText":"استخرج الأسئلة","pathId":"11111111-1111-4111-8111-111111111111","subjectId":"22222222-2222-4222-8222-222222222222"}`))
	req.Header.Set("Authorization", "Bearer valid-token")
	req.Header.Set("X-CSRF-Token", "valid-csrf")
	return req
}

func assertWriteDeadlineIsNowPlus65s(t *testing.T, writer *writeDeadlineRecorder, before, after time.Time) {
	t.Helper()
	if writer.calls != 1 {
		t.Fatalf("SetWriteDeadline calls = %d, want 1", writer.calls)
	}
	if writer.deadline.Before(before) || writer.deadline.After(after) {
		t.Fatalf("write deadline = %s, want within [%s, %s] (now + 65s)", writer.deadline, before, after)
	}
}

func TestGenerateAssessmentExtendsWriteDeadline(t *testing.T) {
	writer := &writeDeadlineRecorder{ResponseRecorder: httptest.NewRecorder()}
	before := time.Now().Add(65 * time.Second)
	newWriteDeadlineTestHandler().ServeHTTP(writer, writeDeadlineTestRequest())
	after := time.Now().Add(65 * time.Second)

	if writer.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body: %s)", writer.Code, writer.Body.String())
	}
	assertWriteDeadlineIsNowPlus65s(t, writer, before, after)
}

func TestGenerateAssessmentExtendsWriteDeadlineThroughWrappingWriter(t *testing.T) {
	inner := &writeDeadlineRecorder{ResponseRecorder: httptest.NewRecorder()}
	before := time.Now().Add(65 * time.Second)
	newWriteDeadlineTestHandler().ServeHTTP(writeDeadlineUnwrapper{ResponseWriter: inner}, writeDeadlineTestRequest())
	after := time.Now().Add(65 * time.Second)

	if inner.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body: %s)", inner.Code, inner.Body.String())
	}
	assertWriteDeadlineIsNowPlus65s(t, inner, before, after)
}

func TestGenerateAssessmentToleratesUnsupportedWriteDeadline(t *testing.T) {
	recorder := httptest.NewRecorder()
	newWriteDeadlineTestHandler().ServeHTTP(recorder, writeDeadlineTestRequest())

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 with an unsupported ResponseWriter (body: %s)", recorder.Code, recorder.Body.String())
	}
}

func TestGenerateAssessmentToleratesWriteDeadlineError(t *testing.T) {
	recorder := &failingWriteDeadlineRecorder{ResponseRecorder: httptest.NewRecorder()}
	newWriteDeadlineTestHandler().ServeHTTP(recorder, writeDeadlineTestRequest())

	if recorder.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 when SetWriteDeadline fails (body: %s)", recorder.Code, recorder.Body.String())
	}
}
