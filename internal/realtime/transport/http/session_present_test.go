package realtimehttp

import (
	"testing"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func TestPresentSessionIncludesPublishedQuestionCount(t *testing.T) {
	got := presentSession(realtime.Session{ID: "session-1", TotalQuestions: 3})
	if got["totalQuestions"] != 3 {
		t.Fatalf("totalQuestions = %#v, want 3", got["totalQuestions"])
	}
	if got["id"] != "session-1" {
		t.Fatalf("session id missing: %#v", got["id"])
	}
}
