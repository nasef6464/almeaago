package application

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func normalizeChannels(values []communication.Channel) ([]communication.Channel, error) {
	seen := map[communication.Channel]struct{}{}
	out := make([]communication.Channel, 0, len(values))
	for _, channel := range values {
		if !communication.ValidChannel(channel) {
			return nil, ErrInvalidInput
		}
		if _, exists := seen[channel]; exists {
			continue
		}
		seen[channel] = struct{}{}
		out = append(out, channel)
	}
	if len(out) < 1 || len(out) > 3 {
		return nil, ErrInvalidInput
	}
	return out, nil
}

var audienceUUIDPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

func normalizeAudience(input communication.CampaignWrite) ([]string, []identity.Role, error) {
	userSeen := map[string]struct{}{}
	userIDs := make([]string, 0, len(input.UserIDs))
	for _, raw := range input.UserIDs {
		value := strings.TrimSpace(raw)
		if value == "" {
			continue
		}
		if len(value) > 120 || !audienceUUIDPattern.MatchString(value) {
			return nil, nil, ErrInvalidInput
		}
		if _, exists := userSeen[value]; exists {
			continue
		}
		userSeen[value] = struct{}{}
		userIDs = append(userIDs, value)
	}
	roleSeen := map[identity.Role]struct{}{}
	roles := make([]identity.Role, 0, len(input.Roles))
	for _, raw := range input.Roles {
		role := identity.Role(strings.TrimSpace(raw))
		if !identity.ValidRole(role) {
			return nil, nil, ErrInvalidInput
		}
		if _, exists := roleSeen[role]; exists {
			continue
		}
		roleSeen[role] = struct{}{}
		roles = append(roles, role)
	}
	if len(userIDs) == 0 && len(roles) == 0 {
		return nil, nil, ErrInvalidInput
	}
	return userIDs, roles, nil
}

func (s *Service) resolveMessage(
	ctx context.Context,
	input communication.CampaignWrite,
	channels []communication.Channel,
) (communication.CampaignMessage, error) {
	var template communication.Template
	var err error
	if strings.TrimSpace(input.TemplateKey) != "" {
		template, err = s.repo.TemplateByKey(ctx, strings.TrimSpace(input.TemplateKey), true)
		if err != nil {
			return communication.CampaignMessage{}, err
		}
	}

	title := strings.TrimSpace(input.Title)
	subject := strings.TrimSpace(input.Subject)
	body := strings.TrimSpace(input.Body)
	if title == "" {
		title = template.Title
	}
	if subject == "" {
		subject = template.Subject
	}
	if subject == "" {
		subject = title
	}
	if body == "" {
		body = template.Body
	}

	title, err = render(title, input.Variables)
	if err != nil {
		return communication.CampaignMessage{}, err
	}
	subject, err = render(subject, input.Variables)
	if err != nil {
		return communication.CampaignMessage{}, err
	}
	body, err = render(body, input.Variables)
	if err != nil {
		return communication.CampaignMessage{}, err
	}
	if charLen(title) < 2 || charLen(title) > 220 || charLen(subject) > 220 || charLen(body) < 2 || charLen(body) > 4000 {
		return communication.CampaignMessage{}, ErrInvalidInput
	}

	return communication.CampaignMessage{
		TemplateID: template.ID, TemplateKey: template.Key,
		Title: title, Subject: subject, Body: body, Channels: channels,
	}, nil
}

func (s *Service) resolveAudience(
	ctx context.Context,
	userIDs []string,
	roles []identity.Role,
) ([]identity.NotificationRecipient, error) {
	total, err := s.audience.CountNotificationAudience(ctx, userIDs, roles)
	if err != nil {
		return nil, err
	}
	if total > MaxCampaignRecipients {
		return nil, ErrAudienceTooLarge
	}
	if total == 0 {
		return []identity.NotificationRecipient{}, nil
	}

	out := make([]identity.NotificationRecipient, 0, total)
	afterID := ""
	for len(out) < total {
		remaining := total - len(out)
		limit := campaignAudiencePageSize
		if remaining < limit {
			limit = remaining
		}
		page, pageErr := s.audience.ResolveNotificationAudiencePage(ctx, userIDs, roles, afterID, limit)
		if pageErr != nil {
			return nil, pageErr
		}
		if len(page) == 0 {
			break
		}
		out = append(out, page...)
		afterID = page[len(page)-1].ID
	}
	if len(out) != total {
		return nil, errors.New("notification audience changed during resolution")
	}
	return out, nil
}

func hasChannel(channels []communication.Channel, target communication.Channel) bool {
	for _, channel := range channels {
		if channel == target {
			return true
		}
	}
	return false
}

func (s *Service) publishInboxRefreshes(
	ctx context.Context,
	campaignID string,
	recipients []identity.NotificationRecipient,
) {
	if s.realtime == nil || len(recipients) == 0 {
		return
	}
	now := time.Now().UTC()
	events := make([]communication.InboxEvent, 0, len(recipients))
	for _, recipient := range recipients {
		events = append(events, communication.InboxEvent{
			Type: "refresh", UserID: recipient.ID, CampaignID: campaignID, At: now,
		})
	}
	if batch, ok := s.realtime.(communication.InboxEventBatchPublisher); ok {
		_ = batch.PublishBatch(ctx, events)
		return
	}
	for _, event := range events {
		_ = s.realtime.Publish(ctx, event)
	}
}

func campaignRequestFingerprint(
	message communication.CampaignMessage,
	userIDs []string,
	roles []identity.Role,
	variables map[string]any,
) (string, error) {
	sortedChannels := make([]string, 0, len(message.Channels))
	for _, ch := range message.Channels {
		sortedChannels = append(sortedChannels, string(ch))
	}
	sort.Strings(sortedChannels)

	sortedUsers := append([]string(nil), userIDs...)
	sort.Strings(sortedUsers)

	sortedRoles := make([]string, 0, len(roles))
	for _, r := range roles {
		sortedRoles = append(sortedRoles, string(r))
	}
	sort.Strings(sortedRoles)

	payload := struct {
		TemplateID  string         `json:"templateId"`
		TemplateKey string         `json:"templateKey"`
		Title       string         `json:"title"`
		Subject     string         `json:"subject"`
		Body        string         `json:"body"`
		Channels    []string       `json:"channels"`
		UserIDs     []string       `json:"userIds"`
		Roles       []string       `json:"roles"`
		Variables   map[string]any `json:"variables"`
	}{
		TemplateID:  message.TemplateID,
		TemplateKey: message.TemplateKey,
		Title:       message.Title,
		Subject:     message.Subject,
		Body:        message.Body,
		Channels:    sortedChannels,
		UserIDs:     sortedUsers,
		Roles:       sortedRoles,
		Variables:   variables,
	}
	encoded, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(encoded)
	return hex.EncodeToString(sum[:]), nil
}

func recipientIDsDigest(recipients []identity.NotificationRecipient) string {
	ids := make([]string, 0, len(recipients))
	for _, recipient := range recipients {
		ids = append(ids, recipient.ID)
	}
	sort.Strings(ids)
	sum := sha256.Sum256([]byte(strings.Join(ids, "|")))
	return hex.EncodeToString(sum[:])
}

func (s *Service) signPreviewToken(actorID, fingerprint, audienceDigest string, recipientCount int, expiresAt time.Time) string {
	expUnix := expiresAt.UTC().Unix()
	mac := hmac.New(sha256.New, s.previewKey)
	_, _ = fmt.Fprintf(mac, "v2|%s|%s|%s|%d|%d", actorID, fingerprint, audienceDigest, recipientCount, expUnix)
	return fmt.Sprintf("v2.%d.%s", expUnix, hex.EncodeToString(mac.Sum(nil)))
}

func (s *Service) verifyPreviewToken(token, actorID, fingerprint, audienceDigest string, recipientCount int, now time.Time) error {
	trimmed := strings.TrimSpace(token)
	if trimmed == "" {
		return ErrInvalidInput
	}
	parts := strings.Split(trimmed, ".")
	if len(parts) != 3 || parts[0] != "v2" {
		return ErrInvalidInput
	}
	expUnix, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil {
		return ErrInvalidInput
	}
	if now.UTC().Unix() > expUnix {
		return ErrConflict
	}
	sig, err := hex.DecodeString(parts[2])
	if err != nil {
		return ErrInvalidInput
	}
	mac := hmac.New(sha256.New, s.previewKey)
	_, _ = fmt.Fprintf(mac, "v2|%s|%s|%s|%d|%d", actorID, fingerprint, audienceDigest, recipientCount, expUnix)
	if !hmac.Equal(sig, mac.Sum(nil)) {
		return ErrConflict
	}
	return nil
}

func (s *Service) sendCampaign(
	ctx context.Context,
	actorID string,
	input communication.CampaignWrite,
	idempotencyKey string,
	requirePreview bool,
) (communication.CampaignResult, error) {
	if s.audience == nil {
		return communication.CampaignResult{}, errors.New("notification audience resolver is not configured")
	}
	channels, err := normalizeChannels(input.Channels)
	if err != nil {
		return communication.CampaignResult{}, err
	}
	userIDs, roles, err := normalizeAudience(input)
	if err != nil {
		return communication.CampaignResult{}, err
	}
	message, err := s.resolveMessage(ctx, input, channels)
	if err != nil {
		return communication.CampaignResult{}, err
	}
	fingerprint, err := campaignRequestFingerprint(message, userIDs, roles, input.Variables)
	if err != nil {
		return communication.CampaignResult{}, err
	}

	recipients, err := s.resolveAudience(ctx, userIDs, roles)
	if err != nil {
		return communication.CampaignResult{}, err
	}
	if requirePreview {
		audienceDigest := recipientIDsDigest(recipients)
		if err := s.verifyPreviewToken(input.PreviewToken, actorID, fingerprint, audienceDigest, len(recipients), time.Now().UTC()); err != nil {
			return communication.CampaignResult{}, err
		}
	}
	command := communication.CampaignCommand{
		ActorUserID:        actorID,
		IdempotencyKey:     strings.TrimSpace(idempotencyKey),
		RequestFingerprint: fingerprint,
		Message:            message,
		Recipients:         make([]communication.CampaignRecipient, 0, len(recipients)),
	}
	for _, recipient := range recipients {
		command.Recipients = append(command.Recipients, communication.CampaignRecipient{
			UserID: recipient.ID, Email: recipient.Email, Phone: recipient.Phone, Name: recipient.Name,
		})
	}
	out, err := s.repo.CreateCampaign(ctx, command)
	if err != nil {
		return communication.CampaignResult{}, err
	}
	if !out.Reused && hasChannel(channels, communication.ChannelInApp) {
		s.publishInboxRefreshes(ctx, out.CampaignID, recipients)
	}
	return out, nil
}

func (s *Service) PreviewCampaign(
	ctx context.Context,
	actor identity.User,
	input communication.CampaignWrite,
) (communication.CampaignPreview, error) {
	if requireAdmin(actor) != nil {
		return communication.CampaignPreview{}, ErrForbidden
	}
	if s.audience == nil {
		return communication.CampaignPreview{}, errors.New("notification audience resolver is not configured")
	}
	channels, err := normalizeChannels(input.Channels)
	if err != nil {
		return communication.CampaignPreview{}, err
	}
	userIDs, roles, err := normalizeAudience(input)
	if err != nil {
		return communication.CampaignPreview{}, err
	}
	message, err := s.resolveMessage(ctx, input, channels)
	if err != nil {
		return communication.CampaignPreview{}, err
	}
	fingerprint, err := campaignRequestFingerprint(message, userIDs, roles, input.Variables)
	if err != nil {
		return communication.CampaignPreview{}, err
	}
	total, err := s.audience.CountNotificationAudience(ctx, userIDs, roles)
	if err != nil {
		return communication.CampaignPreview{}, err
	}
	preview := communication.CampaignPreview{
		RecipientCount: total,
		MaxRecipients:  MaxCampaignRecipients,
		ExceedsLimit:   total > MaxCampaignRecipients,
		TemplateKey:    message.TemplateKey,
		Title:          message.Title,
		Subject:        message.Subject,
		Body:           message.Body,
		Channels:       channels,
	}
	if total > 0 && !preview.ExceedsLimit {
		recipients, resolveErr := s.resolveAudience(ctx, userIDs, roles)
		if resolveErr != nil {
			return communication.CampaignPreview{}, resolveErr
		}
		audienceDigest := recipientIDsDigest(recipients)
		expiresAt := time.Now().UTC().Add(previewTokenTTL)
		preview.RecipientCount = len(recipients)
		preview.PreviewToken = s.signPreviewToken(actor.ID, fingerprint, audienceDigest, len(recipients), expiresAt)
		preview.ExpiresAt = &expiresAt
	}
	return preview, nil
}

func (s *Service) SendCampaign(
	ctx context.Context,
	actor identity.User,
	input communication.CampaignWrite,
) (communication.CampaignResult, error) {
	if requireAdmin(actor) != nil {
		return communication.CampaignResult{}, ErrForbidden
	}
	key := strings.TrimSpace(input.IdempotencyKey)
	if len(key) > 200 {
		return communication.CampaignResult{}, ErrInvalidInput
	}
	return s.sendCampaign(ctx, actor.ID, input, key, true)
}

func (s *Service) SendSystemCampaign(
	ctx context.Context,
	idempotencyKey string,
	input communication.CampaignWrite,
) (communication.CampaignResult, error) {
	if strings.TrimSpace(idempotencyKey) == "" {
		return communication.CampaignResult{}, ErrInvalidInput
	}
	return s.sendCampaign(ctx, "", input, idempotencyKey, false)
}
