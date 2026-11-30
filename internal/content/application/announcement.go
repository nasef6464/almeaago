package application

import (
	"context"
	"regexp"
	"strings"
	"unicode/utf8"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

var announcementUUIDPattern = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

type AnnouncementRepository interface {
	ListPublicAnnouncementAds(context.Context) ([]content.AnnouncementAd, error)
	ListAllAnnouncementAds(context.Context) ([]content.AnnouncementAd, error)
	CreateAnnouncementAd(context.Context, string, content.AnnouncementAd) (content.AnnouncementAd, error)
	UpdateAnnouncementAd(context.Context, string, string, content.AnnouncementAdPatch) (content.AnnouncementAd, error)
	DeleteAnnouncementAd(context.Context, string, string) error
}

type AnnouncementService struct {
	repo AnnouncementRepository
}

func NewAnnouncementService(repo AnnouncementRepository) *AnnouncementService {
	return &AnnouncementService{repo: repo}
}

func (s *AnnouncementService) ListPublic(ctx context.Context) ([]content.AnnouncementAd, error) {
	if s == nil || s.repo == nil {
		return []content.AnnouncementAd{}, nil
	}
	items, err := s.repo.ListPublicAnnouncementAds(ctx)
	if err != nil {
		return nil, err
	}
	if items == nil {
		return []content.AnnouncementAd{}, nil
	}
	return items, nil
}

func (s *AnnouncementService) ListAdmin(ctx context.Context, actor identity.User) ([]content.AnnouncementAd, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return nil, ErrForbidden
	}
	if s == nil || s.repo == nil {
		return []content.AnnouncementAd{}, nil
	}
	items, err := s.repo.ListAllAnnouncementAds(ctx)
	if err != nil {
		return nil, err
	}
	if items == nil {
		return []content.AnnouncementAd{}, nil
	}
	return items, nil
}

func (s *AnnouncementService) Create(ctx context.Context, actor identity.User, input content.AnnouncementAdCreate) (content.AnnouncementAd, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return content.AnnouncementAd{}, ErrForbidden
	}
	if s == nil || s.repo == nil {
		return content.AnnouncementAd{}, ErrInvalidInput
	}

	title := strings.TrimSpace(input.Title)
	if title == "" || utf8.RuneCountInString(title) > 200 {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	if utf8.RuneCountInString(input.Body) > 2000 {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	imageURL := strings.TrimSpace(input.ImageURL)
	if !content.ValidAnnouncementImageURL(imageURL) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	ctaLabel := strings.TrimSpace(input.CTALabel)
	if utf8.RuneCountInString(ctaLabel) > 120 {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	ctaURL := strings.TrimSpace(input.CTAURL)
	if !content.ValidAnnouncementCTAURL(ctaURL) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}

	audience := strings.TrimSpace(input.Audience)
	if audience == "" {
		audience = "all"
	}
	if !content.ValidAnnouncementAudience(audience) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}

	displayMode := strings.TrimSpace(input.DisplayMode)
	if displayMode == "" {
		displayMode = "modal"
	}
	if !content.ValidAnnouncementDisplayMode(displayMode) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}

	frequency := strings.TrimSpace(input.Frequency)
	if frequency == "" {
		frequency = "session"
	}
	if !content.ValidAnnouncementFrequency(frequency) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}

	imageFit := strings.TrimSpace(input.ImageFit)
	if imageFit == "" {
		imageFit = "cover"
	}
	if !content.ValidAnnouncementImageFit(imageFit) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}

	delaySeconds := 0
	if input.DelaySeconds != nil {
		delaySeconds = *input.DelaySeconds
	}
	if delaySeconds < 0 || delaySeconds > 30 {
		return content.AnnouncementAd{}, ErrInvalidInput
	}

	isActive := true
	if input.IsActive != nil {
		isActive = *input.IsActive
	}
	priority := 10
	if input.Priority != nil {
		priority = *input.Priority
	}
	if input.StartsAt != nil && input.EndsAt != nil && *input.EndsAt < *input.StartsAt {
		return content.AnnouncementAd{}, ErrInvalidInput
	}

	return s.repo.CreateAnnouncementAd(ctx, actor.ID, content.AnnouncementAd{
		Title:        title,
		Body:         input.Body,
		ImageURL:     imageURL,
		CTALabel:     ctaLabel,
		CTAURL:       ctaURL,
		Audience:     audience,
		DisplayMode:  displayMode,
		Frequency:    frequency,
		ImageFit:     imageFit,
		DelaySeconds: delaySeconds,
		IsActive:     isActive,
		Priority:     priority,
		StartsAt:     input.StartsAt,
		EndsAt:       input.EndsAt,
	})
}

func (s *AnnouncementService) Update(ctx context.Context, actor identity.User, id string, patch content.AnnouncementAdPatch) (content.AnnouncementAd, error) {
	if !actor.HasRole(identity.RoleAdmin) {
		return content.AnnouncementAd{}, ErrForbidden
	}
	id = strings.TrimSpace(id)
	if !announcementUUIDPattern.MatchString(id) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	if s == nil || s.repo == nil {
		return content.AnnouncementAd{}, content.ErrNotFound
	}

	if patch.Title != nil {
		trimmed := strings.TrimSpace(*patch.Title)
		if trimmed == "" || utf8.RuneCountInString(trimmed) > 200 {
			return content.AnnouncementAd{}, ErrInvalidInput
		}
		patch.Title = &trimmed
	}
	if patch.Body != nil && utf8.RuneCountInString(*patch.Body) > 2000 {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	if patch.ImageURL != nil {
		trimmed := strings.TrimSpace(*patch.ImageURL)
		if !content.ValidAnnouncementImageURL(trimmed) {
			return content.AnnouncementAd{}, ErrInvalidInput
		}
		patch.ImageURL = &trimmed
	}
	if patch.CTALabel != nil {
		trimmed := strings.TrimSpace(*patch.CTALabel)
		if utf8.RuneCountInString(trimmed) > 120 {
			return content.AnnouncementAd{}, ErrInvalidInput
		}
		patch.CTALabel = &trimmed
	}
	if patch.CTAURL != nil {
		trimmed := strings.TrimSpace(*patch.CTAURL)
		if !content.ValidAnnouncementCTAURL(trimmed) {
			return content.AnnouncementAd{}, ErrInvalidInput
		}
		patch.CTAURL = &trimmed
	}
	if patch.Audience != nil && !content.ValidAnnouncementAudience(*patch.Audience) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	if patch.DisplayMode != nil && !content.ValidAnnouncementDisplayMode(*patch.DisplayMode) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	if patch.Frequency != nil && !content.ValidAnnouncementFrequency(*patch.Frequency) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	if patch.ImageFit != nil && !content.ValidAnnouncementImageFit(*patch.ImageFit) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	if patch.DelaySeconds != nil && (*patch.DelaySeconds < 0 || *patch.DelaySeconds > 30) {
		return content.AnnouncementAd{}, ErrInvalidInput
	}
	if patch.StartsAt.Set && patch.StartsAt.Value != nil && patch.EndsAt.Set && patch.EndsAt.Value != nil && *patch.EndsAt.Value < *patch.StartsAt.Value {
		return content.AnnouncementAd{}, ErrInvalidInput
	}

	return s.repo.UpdateAnnouncementAd(ctx, actor.ID, id, patch)
}

func (s *AnnouncementService) Delete(ctx context.Context, actor identity.User, id string) error {
	if !actor.HasRole(identity.RoleAdmin) {
		return ErrForbidden
	}
	id = strings.TrimSpace(id)
	if !announcementUUIDPattern.MatchString(id) {
		return ErrInvalidInput
	}
	if s == nil || s.repo == nil {
		return content.ErrNotFound
	}
	return s.repo.DeleteAnnouncementAd(ctx, actor.ID, id)
}
