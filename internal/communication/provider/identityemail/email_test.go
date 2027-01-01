package identityemail

import (
	"context"
	"errors"
	"strings"
	"testing"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	communicationprovider "github.com/nasef6464/almeaago/internal/communication/provider"
)

type fakeSender struct {
	last communication.Delivery
	ok   bool
}

func (f *fakeSender) Send(_ context.Context, delivery communication.Delivery) (communication.DeliveryAttemptResult, bool) {
	f.last = delivery
	return communication.DeliveryAttemptResult{Provider: "fake"}, f.ok
}

func TestRecoveryMailLinksAndFailClosed(t *testing.T) {
	fake := &fakeSender{ok: true}
	d := &Delivery{sender: fake, webOrigin: "https://example.test", configured: true}
	if err := d.SendPasswordReset(context.Background(), "a@example.com", "tok en"); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(fake.last.Body, "https://example.test/reset-password?token=tok+en") {
		t.Fatalf("reset link missing: %q", fake.last.Body)
	}
	if err := d.SendEmailVerification(context.Background(), "a@example.com", "abc"); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(fake.last.Body, "https://example.test/verify-email?token=abc") {
		t.Fatalf("verify link missing: %q", fake.last.Body)
	}
	fake.ok = false
	if err := d.SendPasswordReset(context.Background(), "a@example.com", "x"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("provider failure must surface: %v", err)
	}
	unconfigured := New(communicationprovider.Config{EmailProvider: "console"}, "https://example.test", false)
	if unconfigured.Available() {
		t.Fatal("console provider must not count as delivery")
	}
	if err := unconfigured.SendPasswordReset(context.Background(), "a@example.com", "x"); !errors.Is(err, ErrUnavailable) {
		t.Fatalf("unconfigured must fail closed: %v", err)
	}
}
