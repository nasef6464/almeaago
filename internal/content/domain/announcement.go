package domain

import (
	"bytes"
	"encoding/json"
	"regexp"
	"strings"
	"unicode/utf8"
)

type AnnouncementAd struct {
	ID           string `json:"id"`
	Title        string `json:"title"`
	Body         string `json:"body"`
	ImageURL     string `json:"imageUrl"`
	CTALabel     string `json:"ctaLabel"`
	CTAURL       string `json:"ctaUrl"`
	Audience     string `json:"audience"`
	DisplayMode  string `json:"displayMode"`
	Frequency    string `json:"frequency"`
	ImageFit     string `json:"imageFit"`
	DelaySeconds int    `json:"delaySeconds"`
	IsActive     bool   `json:"isActive"`
	Priority     int    `json:"priority"`
	StartsAt     *int64 `json:"startsAt,omitempty"`
	EndsAt       *int64 `json:"endsAt,omitempty"`
	CreatedAt    int64  `json:"createdAt"`
	UpdatedAt    int64  `json:"updatedAt"`
}

type OptionalTimestamp struct {
	Set   bool
	Value *int64
}

func (o *OptionalTimestamp) UnmarshalJSON(data []byte) error {
	o.Set = true
	trimmed := bytes.TrimSpace(data)
	if bytes.Equal(trimmed, []byte("null")) {
		o.Value = nil
		return nil
	}
	var val int64
	if err := json.Unmarshal(trimmed, &val); err != nil {
		return err
	}
	o.Value = &val
	return nil
}

type AnnouncementAdCreate struct {
	Title        string `json:"title"`
	Body         string `json:"body"`
	ImageURL     string `json:"imageUrl"`
	CTALabel     string `json:"ctaLabel"`
	CTAURL       string `json:"ctaUrl"`
	Audience     string `json:"audience"`
	DisplayMode  string `json:"displayMode"`
	Frequency    string `json:"frequency"`
	ImageFit     string `json:"imageFit"`
	DelaySeconds *int   `json:"delaySeconds"`
	IsActive     *bool  `json:"isActive"`
	Priority     *int   `json:"priority"`
	StartsAt     *int64 `json:"startsAt"`
	EndsAt       *int64 `json:"endsAt"`
}

type AnnouncementAdPatch struct {
	Title        *string           `json:"title"`
	Body         *string           `json:"body"`
	ImageURL     *string           `json:"imageUrl"`
	CTALabel     *string           `json:"ctaLabel"`
	CTAURL       *string           `json:"ctaUrl"`
	Audience     *string           `json:"audience"`
	DisplayMode  *string           `json:"displayMode"`
	Frequency    *string           `json:"frequency"`
	ImageFit     *string           `json:"imageFit"`
	DelaySeconds *int              `json:"delaySeconds"`
	IsActive     *bool             `json:"isActive"`
	Priority     *int              `json:"priority"`
	StartsAt     OptionalTimestamp `json:"startsAt"`
	EndsAt       OptionalTimestamp `json:"endsAt"`
}

var dataImagePattern = regexp.MustCompile(`^data:image/(png|jpeg|jpg|gif|webp|avif);base64,[A-Za-z0-9+/=]+$`)

func ValidAnnouncementAudience(v string) bool {
	switch v {
	case "all", "guest", "student", "parent", "staff":
		return true
	default:
		return false
	}
}

func ValidAnnouncementDisplayMode(v string) bool {
	switch v {
	case "modal", "top-banner":
		return true
	default:
		return false
	}
}

func ValidAnnouncementFrequency(v string) bool {
	switch v {
	case "session", "once", "always":
		return true
	default:
		return false
	}
}

func ValidAnnouncementImageFit(v string) bool {
	switch v {
	case "cover", "contain":
		return true
	default:
		return false
	}
}

func ValidAnnouncementCTAURL(raw string) bool {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return true
	}
	if utf8.RuneCountInString(trimmed) > 500 {
		return false
	}
	if strings.HasPrefix(trimmed, "/") && !strings.HasPrefix(trimmed, "//") {
		return true
	}
	lower := strings.ToLower(trimmed)
	return strings.HasPrefix(lower, "https://") || strings.HasPrefix(lower, "http://")
}

func ValidAnnouncementImageURL(raw string) bool {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return true
	}
	if utf8.RuneCountInString(trimmed) > 1500000 {
		return false
	}
	if strings.HasPrefix(trimmed, "/") && !strings.HasPrefix(trimmed, "//") {
		return true
	}
	lower := strings.ToLower(trimmed)
	if strings.HasPrefix(lower, "https://") || strings.HasPrefix(lower, "http://") {
		return true
	}
	return dataImagePattern.MatchString(trimmed)
}
