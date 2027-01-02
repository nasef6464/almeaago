package application

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type repoStub struct {
	template        communication.Template
	templateWrite   communication.TemplateWrite
	campaign        communication.CampaignCommand
	campaigns       []communication.CampaignCommand
	campaignCalls   int
	inboxUser       string
	deliveries      communication.DeliveryPage
	templates       communication.TemplatePage
	adminDeliveries communication.DeliveryPage
	preferences     map[string]communication.Preferences
}

func (r *repoStub) ListTemplates(context.Context, int, int) (communication.TemplatePage, error) {
	return r.templates, nil
}
func (r *repoStub) TemplateByKey(context.Context, string, bool) (communication.Template, error) {
	if r.template.ID == "" {
		return communication.Template{}, communication.ErrNotFound
	}
	return r.template, nil
}
func (r *repoStub) UpsertTemplate(_ context.Context, _ string, write communication.TemplateWrite) (communication.Template, error) {
	r.templateWrite = write
	return communication.Template{ID: "template-1", Key: write.Key, Revision: write.ExpectedRevision + 1}, nil
}
func (r *repoStub) CreateCampaign(_ context.Context, command communication.CampaignCommand) (communication.CampaignResult, error) {
	r.campaignCalls++
	r.campaign = command
	r.campaigns = append(r.campaigns, command)
	return communication.CampaignResult{CampaignID: "campaign-1", Recipients: len(command.Recipients), Created: len(command.Recipients) * len(command.Message.Channels)}, nil
}
func (r *repoStub) ListInbox(_ context.Context, userID string, _, _ int) (communication.DeliveryPage, error) {
	r.inboxUser = userID
	return r.deliveries, nil
}
func (r *repoStub) UnreadCount(context.Context, string) (int, error) { return 2, nil }
func (r *repoStub) MarkRead(context.Context, string, string) (communication.Delivery, error) {
	return communication.Delivery{ID: "delivery-1"}, nil
}
func (r *repoStub) MarkAllRead(context.Context, string) (int64, error) { return 2, nil }
func (r *repoStub) ListDeliveries(context.Context, communication.DeliveryFilter) (communication.DeliveryPage, error) {
	return r.adminDeliveries, nil
}
func (r *repoStub) GetPreferences(_ context.Context, userID string) (communication.Preferences, error) {
	if item, ok := r.preferences[userID]; ok {
		return item, nil
	}
	return communication.Preferences{UserID: userID}, nil
}
func (r *repoStub) PreferencesForUsers(_ context.Context, userIDs []string) (map[string]communication.Preferences, error) {
	out := make(map[string]communication.Preferences, len(userIDs))
	for _, userID := range userIDs {
		item, _ := r.GetPreferences(context.Background(), userID)
		out[userID] = item
	}
	return out, nil
}
func (r *repoStub) UpdatePreferences(_ context.Context, userID string, write communication.PreferencesWrite) (communication.Preferences, error) {
	if r.preferences == nil {
		r.preferences = map[string]communication.Preferences{}
	}
	item := communication.Preferences{
		UserID:                      userID,
		ParentWhatsAppDigestEnabled: write.ParentWhatsAppDigestEnabled,
		Revision:                    write.ExpectedRevision + 1,
	}
	r.preferences[userID] = item
	return item, nil
}

type audienceStub struct {
	rows       []identity.NotificationRecipient
	count      int
	countCalls int
	pageCalls  int
	pageLimits []int
}

func (a *audienceStub) CountNotificationAudience(
	_ context.Context,
	_ []string,
	_ []identity.Role,
) (int, error) {
	a.countCalls++
	if a.count > 0 {
		return a.count, nil
	}
	return len(a.rows), nil
}

func (a *audienceStub) ResolveNotificationAudiencePage(
	_ context.Context,
	_ []string,
	_ []identity.Role,
	afterID string,
	limit int,
) ([]identity.NotificationRecipient, error) {
	a.pageCalls++
	a.pageLimits = append(a.pageLimits, limit)
	start := 0
	if afterID != "" {
		for i, row := range a.rows {
			if row.ID == afterID {
				start = i + 1
				break
			}
		}
	}
	end := start + limit
	if end > len(a.rows) {
		end = len(a.rows)
	}
	return append([]identity.NotificationRecipient(nil), a.rows[start:end]...), nil
}

func adminActor() identity.User {
	return identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
}

func previewAndSendCampaign(
	t *testing.T,
	service *Service,
	actor identity.User,
	input communication.CampaignWrite,
) (communication.CampaignResult, error) {
	t.Helper()
	preview, err := service.PreviewCampaign(context.Background(), actor, input)
	if err != nil {
		return communication.CampaignResult{}, err
	}
	input.PreviewToken = preview.PreviewToken
	return service.SendCampaign(context.Background(), actor, input)
}

func TestSendCampaignResolvesAudienceAndRendersTemplate(t *testing.T) {
	repo := &repoStub{template: communication.Template{
		ID: "template-1", Key: "weekly.parent", Title: "مرحبًا {{name}}",
		Body: "نتيجتك {{score}} {{missing}}", Subject: "تقرير {{name}}", IsActive: true,
	}}
	audience := &audienceStub{rows: []identity.NotificationRecipient{
		{ID: "user-1", Name: "سارة", Email: "sara@example.com", Phone: "966500000001"},
	}}
	service := NewService(repo, audience)

	out, err := previewAndSendCampaign(t, service, adminActor(), communication.CampaignWrite{
		TemplateKey: "weekly.parent",
		Channels:    []communication.Channel{communication.ChannelInApp, communication.ChannelEmail, communication.ChannelInApp},
		Roles:       []string{"parent"},
		Variables:   map[string]any{"name": "سارة", "score": float64(88)},
	})
	if err != nil {
		t.Fatal(err)
	}
	if audience.countCalls != 3 || audience.pageCalls != 2 {
		t.Fatalf("unexpected audience resolution calls count=%d pages=%d", audience.countCalls, audience.pageCalls)
	}
	if out.Recipients != 1 || repo.campaignCalls != 1 {
		t.Fatalf("unexpected result %#v calls=%d", out, repo.campaignCalls)
	}
	if repo.campaign.Message.Title != "مرحبًا سارة" ||
		repo.campaign.Message.Body != "نتيجتك 88" ||
		repo.campaign.Message.Subject != "تقرير سارة" {
		t.Fatalf("template was not rendered: %#v", repo.campaign.Message)
	}
	if len(repo.campaign.Message.Channels) != 2 {
		t.Fatalf("channels were not deduplicated: %#v", repo.campaign.Message.Channels)
	}
	if len(repo.campaign.Recipients) != 1 || repo.campaign.Recipients[0].Email != "sara@example.com" {
		t.Fatalf("audience projection not preserved: %#v", repo.campaign.Recipients)
	}
}

func TestSendCampaignFailsClosedAboveAudienceLimit(t *testing.T) {
	repo := &repoStub{}
	audience := &audienceStub{count: MaxCampaignRecipients + 1}
	service := NewService(repo, audience)

	_, err := service.SendCampaign(context.Background(), adminActor(), communication.CampaignWrite{
		Title: "تنبيه", Body: "رسالة", Channels: []communication.Channel{communication.ChannelInApp},
		Roles: []string{"student"},
	})
	if !errors.Is(err, ErrAudienceTooLarge) {
		t.Fatalf("expected audience limit, got %v", err)
	}
	if repo.campaignCalls != 0 {
		t.Fatal("campaign persisted despite oversized audience")
	}
	if audience.pageCalls != 0 {
		t.Fatal("oversized audience must fail before paging recipient contacts")
	}
}

func TestSendCampaignRequiresAdmin(t *testing.T) {
	service := NewService(&repoStub{}, &audienceStub{rows: []identity.NotificationRecipient{{ID: "user-1"}}})
	for _, actor := range []identity.User{
		{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}},
		{ID: "supervisor-1", Roles: []identity.Role{identity.RoleSupervisor}},
	} {
		input := communication.CampaignWrite{
			Title: "تنبيه", Body: "رسالة", Channels: []communication.Channel{communication.ChannelInApp},
			UserIDs: []string{"user-1"},
		}
		if _, err := service.PreviewCampaign(context.Background(), actor, input); !errors.Is(err, ErrForbidden) {
			t.Fatalf("expected admin-only guard on PreviewCampaign for %v, got %v", actor.Roles, err)
		}
		if _, err := service.SendCampaign(context.Background(), actor, input); !errors.Is(err, ErrForbidden) {
			t.Fatalf("expected admin-only guard on SendCampaign for %v, got %v", actor.Roles, err)
		}
	}
}

func TestInboxIsAlwaysScopedToCurrentActor(t *testing.T) {
	repo := &repoStub{}
	service := NewService(repo, &audienceStub{})
	_, err := service.Inbox(context.Background(), identity.User{
		ID: "student-1", Roles: []identity.Role{identity.RoleStudent},
	}, 1, 20)
	if err != nil {
		t.Fatal(err)
	}
	if repo.inboxUser != "student-1" {
		t.Fatalf("inbox read escaped actor scope: %s", repo.inboxUser)
	}
}

func TestTemplateWriteNormalizesVariablesAndRevision(t *testing.T) {
	repo := &repoStub{}
	service := NewService(repo, &audienceStub{})
	out, err := service.UpsertTemplate(context.Background(), adminActor(), communication.TemplateWrite{
		Key: " exam.reminder ", Name: " تذكير ", Channel: communication.ChannelInApp,
		Title: " عنوان ", Body: " نص ", Variables: []string{"student", "score", "student"},
		IsActive: true, ExpectedRevision: 2,
	})
	if err != nil {
		t.Fatal(err)
	}
	if out.Revision != 3 {
		t.Fatalf("unexpected template revision %#v", out)
	}
	if len(repo.templateWrite.Variables) != 2 || repo.templateWrite.Variables[0] != "score" || repo.templateWrite.Variables[1] != "student" {
		t.Fatalf("variables not normalized: %#v", repo.templateWrite.Variables)
	}
}

type queueStub struct {
	items   []communication.Delivery
	results []bool
}

func (q *queueStub) ClaimPending(context.Context, int, time.Duration) ([]communication.Delivery, error) {
	return q.items, nil
}
func (q *queueStub) CompleteAttempt(_ context.Context, _ string, ok bool, _ communication.DeliveryAttemptResult, _ time.Time) error {
	q.results = append(q.results, ok)
	return nil
}

type senderStub struct{}

func (senderStub) Send(_ context.Context, item communication.Delivery) (communication.DeliveryAttemptResult, bool) {
	if item.ID == "success" {
		return communication.DeliveryAttemptResult{Provider: "console"}, true
	}
	return communication.DeliveryAttemptResult{Provider: "none", FailureReason: "not configured"}, false
}

func TestProcessorTracksSentRetryingAndFailed(t *testing.T) {
	repo := &queueStub{items: []communication.Delivery{
		{ID: "success", RetryCount: 0},
		{ID: "retry", RetryCount: 1},
		{ID: "fail", RetryCount: 3},
	}}
	processor := NewProcessor(repo, senderStub{})
	processor.now = func() time.Time { return time.Date(2026, 9, 27, 0, 0, 0, 0, time.UTC) }

	out, err := processor.ProcessBatch(context.Background(), 25)
	if err != nil {
		t.Fatal(err)
	}
	if out.Claimed != 3 || out.Sent != 1 || out.Retrying != 1 || out.Failed != 1 {
		t.Fatalf("unexpected processor stats %#v", out)
	}
	if len(repo.results) != 3 || !repo.results[0] || repo.results[1] || repo.results[2] {
		t.Fatalf("unexpected completion results %#v", repo.results)
	}
}

type inboxPublisherStub struct {
	events []communication.InboxEvent
}

func (p *inboxPublisherStub) Publish(_ context.Context, event communication.InboxEvent) error {
	p.events = append(p.events, event)
	return nil
}

func TestSendCampaignPaginatesLargeAudienceWithoutTruncation(t *testing.T) {
	rows := make([]identity.NotificationRecipient, 0, 501)
	for i := 0; i < 501; i++ {
		rows = append(rows, identity.NotificationRecipient{ID: fmt.Sprintf("user-%03d", i)})
	}
	repo := &repoStub{}
	audience := &audienceStub{rows: rows}
	realtime := &inboxPublisherStub{}
	service := NewServiceWithRealtime(repo, audience, realtime)

	out, err := previewAndSendCampaign(t, service, adminActor(), communication.CampaignWrite{
		Title:    "تنبيه",
		Body:     "رسالة bounded",
		Channels: []communication.Channel{communication.ChannelInApp},
		Roles:    []string{"student"},
	})
	if err != nil {
		t.Fatal(err)
	}
	if out.Recipients != 501 || repo.campaignCalls != 1 {
		t.Fatalf("unexpected campaign result %#v calls=%d", out, repo.campaignCalls)
	}
	if audience.pageCalls != 4 || len(audience.pageLimits) != 4 ||
		audience.pageLimits[0] != 500 || audience.pageLimits[1] != 1 ||
		audience.pageLimits[2] != 500 || audience.pageLimits[3] != 1 {
		t.Fatalf("expected 500+1 keyset pages for preview and send, got calls=%d limits=%v", audience.pageCalls, audience.pageLimits)
	}
	if len(realtime.events) != 501 {
		t.Fatalf("expected self-scoped refresh event per in-app recipient, got %d", len(realtime.events))
	}
	for _, event := range realtime.events {
		if event.Type != "refresh" || event.UserID == "" {
			t.Fatalf("unexpected realtime event %#v", event)
		}
	}
}

func TestParentCanOptInToWeeklyWhatsAppDigestWithOptimisticRevision(t *testing.T) {
	repo := &repoStub{}
	service := NewService(repo, &audienceStub{})
	parent := identity.User{ID: "parent-1", Roles: []identity.Role{identity.RoleParent}}
	out, err := service.UpdatePreferences(context.Background(), parent, communication.PreferencesWrite{
		ParentWhatsAppDigestEnabled: true,
		ExpectedRevision:            0,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !out.ParentWhatsAppDigestEnabled || out.Revision != 1 {
		t.Fatalf("unexpected preference %#v", out)
	}
	_, err = service.UpdatePreferences(context.Background(), identity.User{
		ID: "student-1", Roles: []identity.Role{identity.RoleStudent},
	}, communication.PreferencesWrite{ParentWhatsAppDigestEnabled: true})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("student must not gain parent digest preference, got %v", err)
	}
}

func TestPreviewCampaignAndIdempotencyKey(t *testing.T) {
	repo := &repoStub{}
	audience := &audienceStub{rows: []identity.NotificationRecipient{{ID: "u1"}, {ID: "u2"}}}
	service := NewService(repo, audience)
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}

	if _, err := service.PreviewCampaign(context.Background(), student, communication.CampaignWrite{
		Title:    "اختبار",
		Body:     "نص تجريبي",
		Channels: []communication.Channel{communication.ChannelInApp},
		Roles:    []string{"student"},
	}); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden for student PreviewCampaign, got %v", err)
	}

	preview, err := service.PreviewCampaign(context.Background(), admin, communication.CampaignWrite{
		Title:     "مرحبًا {{name}}",
		Body:      "لديك {{count}} مهام",
		Channels:  []communication.Channel{communication.ChannelInApp},
		Roles:     []string{"student"},
		Variables: map[string]any{"name": "سارة", "count": float64(3)},
	})
	if err != nil {
		t.Fatalf("PreviewCampaign failed: %v", err)
	}
	if preview.RecipientCount != 2 || preview.ExceedsLimit || preview.Title != "مرحبًا سارة" || preview.Body != "لديك 3 مهام" || preview.PreviewToken == "" {
		t.Fatalf("unexpected preview: %#v", preview)
	}
	if repo.campaignCalls != 0 {
		t.Fatalf("PreviewCampaign must not create campaign rows, got calls=%d", repo.campaignCalls)
	}

	// Missing previewToken must fail closed.
	if _, err := service.SendCampaign(context.Background(), admin, communication.CampaignWrite{
		IdempotencyKey: "camp-idem-001",
		Title:          "مرحبًا {{name}}",
		Body:           "لديك {{count}} مهام",
		Channels:       []communication.Channel{communication.ChannelInApp},
		Roles:          []string{"student"},
		Variables:      map[string]any{"name": "سارة", "count": float64(3)},
	}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("expected ErrInvalidInput when previewToken is missing, got %v", err)
	}

	// Stale previewToken after editing body must fail with ErrConflict.
	if _, err := service.SendCampaign(context.Background(), admin, communication.CampaignWrite{
		IdempotencyKey: "camp-idem-001",
		PreviewToken:   preview.PreviewToken,
		Title:          "مرحبًا {{name}}",
		Body:           "تم تعديل المحتوى",
		Channels:       []communication.Channel{communication.ChannelInApp},
		Roles:          []string{"student"},
		Variables:      map[string]any{"name": "سارة", "count": float64(3)},
	}); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected ErrConflict for stale previewToken, got %v", err)
	}

	// Valid previewToken succeeds and forwards fingerprint + idempotencyKey.
	if _, err := service.SendCampaign(context.Background(), admin, communication.CampaignWrite{
		IdempotencyKey: "camp-idem-001",
		PreviewToken:   preview.PreviewToken,
		Title:          "مرحبًا {{name}}",
		Body:           "لديك {{count}} مهام",
		Channels:       []communication.Channel{communication.ChannelInApp},
		Roles:          []string{"student"},
		Variables:      map[string]any{"name": "سارة", "count": float64(3)},
	}); err != nil {
		t.Fatalf("SendCampaign failed: %v", err)
	}
	if repo.campaign.IdempotencyKey != "camp-idem-001" || repo.campaign.RequestFingerprint == "" {
		t.Fatalf("expected IdempotencyKey and RequestFingerprint passed to CreateCampaign, got %#v", repo.campaign)
	}
}

func TestPreviewTokenRejectsEqualCountAudienceReplacement(t *testing.T) {
	repo := &repoStub{}
	audience := &audienceStub{rows: []identity.NotificationRecipient{{ID: "u1"}, {ID: "u2"}}}
	service := NewService(repo, audience)
	admin := identity.User{ID: "admin-1", Roles: []identity.Role{identity.RoleAdmin}}
	input := communication.CampaignWrite{
		Title:    "تنبيه",
		Body:     "محتوى",
		Channels: []communication.Channel{communication.ChannelInApp},
		Roles:    []string{"student"},
	}

	preview, err := service.PreviewCampaign(context.Background(), admin, input)
	if err != nil {
		t.Fatalf("PreviewCampaign failed: %v", err)
	}

	// Replace u2 with u3 keeping the same recipient count (2).
	audience.rows = []identity.NotificationRecipient{{ID: "u1"}, {ID: "u3"}}
	input.PreviewToken = preview.PreviewToken
	if _, err := service.SendCampaign(context.Background(), admin, input); !errors.Is(err, ErrConflict) {
		t.Fatalf("expected ErrConflict when recipient set changes with same count, got %v", err)
	}
}

// Notification limits are character limits (the database checks
// char_length), so a long Arabic body within 4000 characters must pass
// even though its UTF-8 byte length is far larger.
func TestNotificationLimitsCountCharactersNotBytes(t *testing.T) {
	body := strings.Repeat("ملاحظة ", 400) // 2800 characters, >4000 bytes
	if len(body) <= 4000 {
		t.Fatalf("fixture must exceed byte limit: %d", len(body))
	}
	if _, err := normalizeTemplateWrite(communication.TemplateWrite{
		Key: "review.rejected", Name: "رفض مراجعة", Channel: communication.ChannelInApp,
		Title: strings.Repeat("عنوان ", 30), Body: body,
	}); err != nil {
		t.Fatalf("arabic template within character limits rejected: %v", err)
	}
	tooLong := strings.Repeat("أ", 4001)
	if _, err := normalizeTemplateWrite(communication.TemplateWrite{
		Key: "review.rejected", Name: "رفض مراجعة", Channel: communication.ChannelInApp,
		Title: "عنوان صالح", Body: tooLong,
	}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("body over 4000 characters must be rejected, got %v", err)
	}
}
