package emaildelivery

import (
	"context"
	"strings"
	"testing"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
)

type fakeSender struct {
	delivery communication.Delivery
	ok       bool
	reason   string
}

func (f *fakeSender) Send(_ context.Context, delivery communication.Delivery) (communication.DeliveryAttemptResult, bool) {
	f.delivery = delivery
	return communication.DeliveryAttemptResult{Provider: "fake", FailureReason: f.reason}, f.ok
}

func TestPasswordResetBuildsSafeLinkThroughRealSender(t *testing.T) {
	sender := &fakeSender{ok: true}
	delivery, err := New(sender, "https://app.example.com,https://other.example.com")
	if err != nil {
		t.Fatal(err)
	}
	if err := delivery.SendPasswordReset(context.Background(), "student@example.com", "raw token/+"); err != nil {
		t.Fatal(err)
	}
	got := sender.delivery
	if got.Channel != communication.ChannelEmail || got.RecipientEmail != "student@example.com" {
		t.Fatalf("delivery mismatch %#v", got)
	}
	if !strings.Contains(got.Body, "https://app.example.com/reset-password?token=raw+token%2F%2B") {
		t.Fatalf("reset link missing or unescaped: %q", got.Body)
	}
	if !strings.Contains(got.Body, "ساعة") || got.ID == "" || got.Subject == "" {
		t.Fatalf("message incomplete %#v", got)
	}
}

func TestEmailVerificationBuildsLinkAndFailureIsExplicit(t *testing.T) {
	sender := &fakeSender{ok: false, reason: "email_provider_not_configured"}
	delivery, err := New(sender, "http://127.0.0.1:5173")
	if err != nil {
		t.Fatal(err)
	}
	err = delivery.SendEmailVerification(context.Background(), "student@example.com", "verify-token")
	if err == nil || !strings.Contains(err.Error(), "email_provider_not_configured") {
		t.Fatalf("provider failure must be explicit, got %v", err)
	}
	if !strings.Contains(sender.delivery.Body, "/verify-email?token=verify-token") {
		t.Fatalf("verification link missing: %q", sender.delivery.Body)
	}
}

func TestNewRejectsMissingSenderAndBadOrigin(t *testing.T) {
	if _, err := New(nil, "https://app.example.com"); err == nil {
		t.Fatal("missing sender must fail")
	}
	if _, err := New(&fakeSender{ok: true}, "app.example.com"); err == nil {
		t.Fatal("relative origin must fail")
	}
}
