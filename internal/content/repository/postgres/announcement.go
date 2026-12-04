package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

const announcementSelectColumns = `
SELECT id::text, title, body, image_url, cta_label, cta_url, audience,
       display_mode, frequency, image_fit, delay_seconds, is_active, priority,
       starts_at, ends_at, created_at, updated_at
FROM content_announcement_ads
`

type announcementScanner interface {
	Scan(dest ...any) error
}

func scanAnnouncementAd(row announcementScanner) (content.AnnouncementAd, error) {
	var ad content.AnnouncementAd
	var startsAt, endsAt *time.Time
	var createdAt, updatedAt time.Time
	err := row.Scan(
		&ad.ID,
		&ad.Title,
		&ad.Body,
		&ad.ImageURL,
		&ad.CTALabel,
		&ad.CTAURL,
		&ad.Audience,
		&ad.DisplayMode,
		&ad.Frequency,
		&ad.ImageFit,
		&ad.DelaySeconds,
		&ad.IsActive,
		&ad.Priority,
		&startsAt,
		&endsAt,
		&createdAt,
		&updatedAt,
	)
	if err != nil {
		return content.AnnouncementAd{}, err
	}
	if startsAt != nil {
		ms := startsAt.UnixMilli()
		ad.StartsAt = &ms
	}
	if endsAt != nil {
		ms := endsAt.UnixMilli()
		ad.EndsAt = &ms
	}
	ad.CreatedAt = createdAt.UnixMilli()
	ad.UpdatedAt = updatedAt.UnixMilli()
	return ad, nil
}

func millisToTimePtr(ms *int64) *time.Time {
	if ms == nil {
		return nil
	}
	t := time.UnixMilli(*ms).UTC()
	return &t
}

func (r *Repository) ListPublicAnnouncementAds(ctx context.Context) ([]content.AnnouncementAd, error) {
	rows, err := r.db.Query(ctx, announcementSelectColumns+`
WHERE is_active = true
  AND (starts_at IS NULL OR starts_at <= now())
  AND (ends_at IS NULL OR ends_at >= now())
ORDER BY priority ASC, created_at DESC
LIMIT 8
`)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := []content.AnnouncementAd{}
	for rows.Next() {
		ad, err := scanAnnouncementAd(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, ad)
	}
	return out, rows.Err()
}

func (r *Repository) ListAllAnnouncementAds(ctx context.Context) ([]content.AnnouncementAd, error) {
	rows, err := r.db.Query(ctx, announcementSelectColumns+`
ORDER BY priority ASC, created_at DESC
LIMIT 200
`)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := []content.AnnouncementAd{}
	for rows.Next() {
		ad, err := scanAnnouncementAd(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, ad)
	}
	return out, rows.Err()
}

func (r *Repository) CreateAnnouncementAd(ctx context.Context, actorID string, ad content.AnnouncementAd) (content.AnnouncementAd, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return content.AnnouncementAd{}, err
	}
	defer tx.Rollback(ctx)

	var createdBy *string
	if actorID != "" {
		createdBy = &actorID
	}

	created, err := scanAnnouncementAd(tx.QueryRow(ctx, `
INSERT INTO content_announcement_ads (
  title, body, image_url, cta_label, cta_url, audience, display_mode,
  frequency, image_fit, delay_seconds, is_active, priority, starts_at, ends_at, created_by
)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::uuid)
RETURNING id::text, title, body, image_url, cta_label, cta_url, audience,
          display_mode, frequency, image_fit, delay_seconds, is_active, priority,
          starts_at, ends_at, created_at, updated_at
`,
		ad.Title, ad.Body, ad.ImageURL, ad.CTALabel, ad.CTAURL, ad.Audience, ad.DisplayMode,
		ad.Frequency, ad.ImageFit, ad.DelaySeconds, ad.IsActive, ad.Priority,
		millisToTimePtr(ad.StartsAt), millisToTimePtr(ad.EndsAt), createdBy,
	))
	if err != nil {
		return content.AnnouncementAd{}, mapError(err)
	}
	if r.audit != nil && actorID != "" {
		if err = r.audit.WriteTx(ctx, tx, operations.AuditEvent{
			ActorUserID:  actorID,
			Action:       "content.announcement_ad.created",
			ResourceType: "content_announcement_ad",
			ResourceID:   created.ID,
			Status:       "success",
		}); err != nil {
			return content.AnnouncementAd{}, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return content.AnnouncementAd{}, err
	}
	return created, nil
}

func (r *Repository) UpdateAnnouncementAd(ctx context.Context, actorID, id string, patch content.AnnouncementAdPatch) (content.AnnouncementAd, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return content.AnnouncementAd{}, err
	}
	defer tx.Rollback(ctx)

	current, err := scanAnnouncementAd(tx.QueryRow(ctx, announcementSelectColumns+` WHERE id = $1::uuid FOR UPDATE`, id))
	if errors.Is(err, pgx.ErrNoRows) {
		return content.AnnouncementAd{}, content.ErrNotFound
	}
	if err != nil {
		return content.AnnouncementAd{}, mapError(err)
	}

	if patch.Title != nil {
		current.Title = *patch.Title
	}
	if patch.Body != nil {
		current.Body = *patch.Body
	}
	if patch.ImageURL != nil {
		current.ImageURL = *patch.ImageURL
	}
	if patch.CTALabel != nil {
		current.CTALabel = *patch.CTALabel
	}
	if patch.CTAURL != nil {
		current.CTAURL = *patch.CTAURL
	}
	if patch.Audience != nil {
		current.Audience = *patch.Audience
	}
	if patch.DisplayMode != nil {
		current.DisplayMode = *patch.DisplayMode
	}
	if patch.Frequency != nil {
		current.Frequency = *patch.Frequency
	}
	if patch.ImageFit != nil {
		current.ImageFit = *patch.ImageFit
	}
	if patch.DelaySeconds != nil {
		current.DelaySeconds = *patch.DelaySeconds
	}
	if patch.IsActive != nil {
		current.IsActive = *patch.IsActive
	}
	if patch.Priority != nil {
		current.Priority = *patch.Priority
	}
	if patch.StartsAt.Set {
		current.StartsAt = patch.StartsAt.Value
	}
	if patch.EndsAt.Set {
		current.EndsAt = patch.EndsAt.Value
	}

	updated, err := scanAnnouncementAd(tx.QueryRow(ctx, `
UPDATE content_announcement_ads
SET title=$2, body=$3, image_url=$4, cta_label=$5, cta_url=$6, audience=$7,
    display_mode=$8, frequency=$9, image_fit=$10, delay_seconds=$11,
    is_active=$12, priority=$13, starts_at=$14, ends_at=$15, updated_at=now()
WHERE id=$1::uuid
RETURNING id::text, title, body, image_url, cta_label, cta_url, audience,
          display_mode, frequency, image_fit, delay_seconds, is_active, priority,
          starts_at, ends_at, created_at, updated_at
`,
		id, current.Title, current.Body, current.ImageURL, current.CTALabel, current.CTAURL,
		current.Audience, current.DisplayMode, current.Frequency, current.ImageFit,
		current.DelaySeconds, current.IsActive, current.Priority,
		millisToTimePtr(current.StartsAt), millisToTimePtr(current.EndsAt),
	))
	if err != nil {
		return content.AnnouncementAd{}, mapError(err)
	}
	if r.audit != nil && actorID != "" {
		if err = r.audit.WriteTx(ctx, tx, operations.AuditEvent{
			ActorUserID:  actorID,
			Action:       "content.announcement_ad.updated",
			ResourceType: "content_announcement_ad",
			ResourceID:   id,
			Status:       "success",
		}); err != nil {
			return content.AnnouncementAd{}, err
		}
	}
	if err = tx.Commit(ctx); err != nil {
		return content.AnnouncementAd{}, err
	}
	return updated, nil
}

func (r *Repository) DeleteAnnouncementAd(ctx context.Context, actorID, id string) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	tag, err := tx.Exec(ctx, `DELETE FROM content_announcement_ads WHERE id = $1::uuid`, id)
	if err != nil {
		return mapError(err)
	}
	if tag.RowsAffected() == 0 {
		return content.ErrNotFound
	}
	if r.audit != nil && actorID != "" {
		if err = r.audit.WriteTx(ctx, tx, operations.AuditEvent{
			ActorUserID:  actorID,
			Action:       "content.announcement_ad.deleted",
			ResourceType: "content_announcement_ad",
			ResourceID:   id,
			Status:       "success",
		}); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}
