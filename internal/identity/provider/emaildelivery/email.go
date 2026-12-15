// Package emaildelivery adapts the communication email sender (Resend or
// HTTP webhook) to the identity Delivery contract, so password-reset and
// email-verification messages leave through the real configured provider
// instead of being discarded.
package emaildelivery

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"regexp"
	"strings"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
)

// Sender is the communication provider surface this adapter needs.
type Sender interface {
	Send(ctx context.Context, delivery communication.Delivery) (communication.DeliveryAttemptResult, bool)
}

type Delivery struct {
	sender Sender
	origin string
}

// New validates the sender and the primary web origin used to build links.
// webOrigin may carry a comma-separated allow-list; the first entry wins.
func New(sender Sender, webOrigin string) (*Delivery, error) {
	if sender == nil {
		return nil, errors.New("email sender is required")
	}
	origin := strings.TrimSpace(strings.Split(webOrigin, ",")[0])
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Host == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") {
		return nil, fmt.Errorf("web origin %q must be an absolute http(s) origin", origin)
	}
	return &Delivery{sender: sender, origin: strings.TrimRight(origin, "/")}, nil
}

func (d *Delivery) SendPasswordReset(ctx context.Context, email, rawToken string) error {
	link := d.origin + "/reset-password?token=" + url.QueryEscape(rawToken)
	body := "طلبت إعادة تعيين كلمة المرور في منصة المئة.\n\n" +
		"افتح الرابط التالي لتعيين كلمة مرور جديدة (صالح لمدة ساعة واحدة ولمرة واحدة فقط):\n" +
		link + "\n\nإذا لم تطلب ذلك، تجاهل هذه الرسالة ولن يتغير حسابك."
	return d.send(ctx, "password_reset", email, "إعادة تعيين كلمة المرور — منصة المئة", body)
}

func (d *Delivery) SendEmailVerification(ctx context.Context, email, rawToken string) error {
	link := d.origin + "/verify-email?token=" + url.QueryEscape(rawToken)
	body := "أهلًا بك في منصة المئة.\n\n" +
		"افتح الرابط التالي لتأكيد بريدك الإلكتروني (صالح لمدة 24 ساعة ولمرة واحدة فقط):\n" +
		link + "\n\nإذا لم تنشئ حسابًا، تجاهل هذه الرسالة."
	return d.send(ctx, "email_verification", email, "تأكيد البريد الإلكتروني — منصة المئة", body)
}

func (d *Delivery) send(ctx context.Context, kind, email, subject, body string) error {
	id, err := messageID()
	if err != nil {
		return err
	}
	result, ok := d.sender.Send(ctx, communication.Delivery{
		ID:             id,
		Channel:        communication.ChannelEmail,
		RecipientEmail: email,
		Subject:        subject,
		Title:          subject,
		Body:           body,
	})
	if !ok {
		reason := safeFailureCode(result.FailureReason)
		// Internal monitoring: the public recovery response stays generic
		// and never reveals account existence, so this structured warning
		// is how operators see a broken provider. It carries no recipient,
		// token, link, or raw provider error text.
		slog.WarnContext(ctx, "identity_email_delivery_failed",
			"kind", kind,
			"provider", safeFailureCode(result.Provider),
			"reason", reason,
		)
		// Explicit failure: callers must never promise a message that the
		// provider did not accept. The raw token is never included.
		return fmt.Errorf("identity email delivery failed: %s", reason)
	}
	return nil
}

var failureCodePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_.-]{0,63}$`)

// safeFailureCode keeps only short machine codes. Provider error strings
// can embed URLs or credentials, so anything else collapses to one code.
func safeFailureCode(raw string) string {
	code := strings.ToLower(strings.TrimSpace(raw))
	if failureCodePattern.MatchString(code) {
		return code
	}
	return "email_provider_error"
}

func messageID() (string, error) {
	raw := make([]byte, 16)
	if _, err := rand.Read(raw); err != nil {
		return "", fmt.Errorf("identity email message id: %w", err)
	}
	return "identity-" + hex.EncodeToString(raw), nil
}
