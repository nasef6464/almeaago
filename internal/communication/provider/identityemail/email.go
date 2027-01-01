// Package identityemail adapts the communication sender to identity recovery
// mail. It lives with communication (the sender owner) and satisfies the
// identity application delivery port structurally, so identity does not
// import communication. It reuses the existing provider (Resend/webhook);
// no new vendor or library.
package identityemail

import (
	"context"
	"errors"
	"net/url"
	"strings"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	communicationprovider "github.com/nasef6464/almeaago/internal/communication/provider"
)

var ErrUnavailable = errors.New("email delivery unavailable")

type sender interface {
	Send(context.Context, communication.Delivery) (communication.DeliveryAttemptResult, bool)
}

type Delivery struct {
	sender     sender
	webOrigin  string
	configured bool
}

// New builds recovery delivery. configured must come from
// config.Config.EmailConfigured so console/empty providers fail closed.
func New(cfg communicationprovider.Config, webOrigin string, configured bool) *Delivery {
	origin := strings.TrimSpace(strings.Split(webOrigin, ",")[0])
	return &Delivery{
		sender:     communicationprovider.New(cfg),
		webOrigin:  strings.TrimRight(origin, "/"),
		configured: configured && origin != "",
	}
}

func (d *Delivery) Available() bool { return d != nil && d.configured }

func (d *Delivery) SendPasswordReset(ctx context.Context, email, rawToken string) error {
	link := d.webOrigin + "/reset-password?token=" + url.QueryEscape(rawToken)
	return d.send(ctx, email, "استعادة كلمة المرور — منصة المئة",
		"وصلنا طلب لاستعادة كلمة المرور لحسابك في منصة المئة.\n\n"+
			"لتعيين كلمة مرور جديدة افتح الرابط التالي:\n"+link+"\n\n"+
			"إذا لم تطلب الاستعادة فتجاهل هذه الرسالة؛ لن يتغير حسابك.")
}

func (d *Delivery) SendEmailVerification(ctx context.Context, email, rawToken string) error {
	link := d.webOrigin + "/verify-email?token=" + url.QueryEscape(rawToken)
	return d.send(ctx, email, "تأكيد البريد الإلكتروني — منصة المئة",
		"مرحبًا بك في منصة المئة.\n\nلتأكيد بريدك الإلكتروني افتح الرابط التالي:\n"+link)
}

func (d *Delivery) send(ctx context.Context, email, subject, body string) error {
	if !d.Available() {
		return ErrUnavailable
	}
	_, ok := d.sender.Send(ctx, communication.Delivery{
		Channel:        communication.ChannelEmail,
		RecipientEmail: email,
		Subject:        subject,
		Title:          subject,
		Body:           body,
	})
	if !ok {
		return ErrUnavailable
	}
	return nil
}
