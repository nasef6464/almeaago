package emaildelivery

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"
)

// Instinct review 2026-12-14: a failed recovery-email send must be visible
// to internal monitoring without logging the recipient, the raw token, or a
// provider error string that may embed a URL or credential.
func TestDeliveryFailureIsMonitoredWithoutSensitiveData(t *testing.T) {
	var buf bytes.Buffer
	previous := slog.Default()
	slog.SetDefault(slog.New(slog.NewJSONHandler(&buf, nil)))
	defer slog.SetDefault(previous)

	sender := &fakeSender{ok: false, reason: "POST https://provider.example/hook?token=secret-value failed"}
	delivery, err := New(sender, "https://app.example.com")
	if err != nil {
		t.Fatal(err)
	}
	err = delivery.SendPasswordReset(context.Background(), "student@example.com", "raw-reset-token")
	if err == nil {
		t.Fatal("provider failure must stay explicit")
	}
	for _, leak := range []string{"secret-value", "provider.example", "raw-reset-token", "student@example.com"} {
		if strings.Contains(err.Error(), leak) {
			t.Fatalf("returned error leaks %q: %v", leak, err)
		}
		if strings.Contains(buf.String(), leak) {
			t.Fatalf("monitoring log leaks %q: %s", leak, buf.String())
		}
	}
	logged := buf.String()
	for _, want := range []string{"identity_email_delivery_failed", "password_reset", "fake"} {
		if !strings.Contains(logged, want) {
			t.Fatalf("monitoring log missing %q: %s", want, logged)
		}
	}
}
