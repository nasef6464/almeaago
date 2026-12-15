package emaildelivery

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	communicationprovider "github.com/nasef6464/almeaago/internal/communication/provider"
)

// Local fake mailbox: the real communication sender posts to an httptest
// webhook on a random loopback port. No real provider or mailbox is touched.
func TestPasswordResetReachesLocalFakeMailboxThroughRealSender(t *testing.T) {
	var captured map[string]any
	var authorization string
	mailbox := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		authorization = r.Header.Get("Authorization")
		if err := json.NewDecoder(r.Body).Decode(&captured); err != nil {
			t.Errorf("decode mailbox payload: %v", err)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"local-mailbox-1"}`))
	}))
	defer mailbox.Close()

	sender := communicationprovider.New(communicationprovider.Config{
		EmailProvider:     "http",
		EmailWebhookURL:   mailbox.URL,
		EmailWebhookToken: "local-test-token",
	})
	delivery, err := New(sender, "https://app.example.com,https://other.example.com")
	if err != nil {
		t.Fatal(err)
	}
	if err := delivery.SendPasswordReset(context.Background(), "student@example.com", "local-token"); err != nil {
		t.Fatal(err)
	}
	if authorization != "Bearer local-test-token" {
		t.Fatalf("webhook authorization missing: %q", authorization)
	}
	if captured["recipientEmail"] != "student@example.com" || captured["channel"] != "email" {
		t.Fatalf("mailbox payload mismatch %#v", captured)
	}
	body, _ := captured["body"].(string)
	if !strings.Contains(body, "https://app.example.com/reset-password?token=local-token") {
		t.Fatalf("reset link missing from mailbox body: %q", body)
	}
	subject, _ := captured["subject"].(string)
	if !strings.Contains(subject, "إعادة تعيين كلمة المرور") {
		t.Fatalf("Arabic subject missing: %q", subject)
	}
}
