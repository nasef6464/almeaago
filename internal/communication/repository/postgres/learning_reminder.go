package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
)

const reminderPolicyColumns = "enabled,timezone,days,minute_of_day,quiet_start_minute,quiet_end_minute,max_per_week,revision"

func scanReminderPolicy(row interface{ Scan(...any) error }) (communication.LearningReminderPolicy, error) {
	var p communication.LearningReminderPolicy
	err := row.Scan(&p.Enabled, &p.Timezone, &p.Days, &p.MinuteOfDay, &p.QuietStartMinute, &p.QuietEndMinute, &p.MaxPerWeek, &p.Revision)
	return p, err
}
func (r *Repository) GetLearningReminderPolicy(ctx context.Context, userID string) (communication.LearningReminderPolicy, error) {
	p, err := scanReminderPolicy(r.db.QueryRow(ctx, "SELECT "+reminderPolicyColumns+" FROM student_learning_reminder_policies WHERE user_id=$1", userID))
	if errors.Is(err, pgx.ErrNoRows) {
		return communication.DefaultLearningReminderPolicy(), nil
	}
	return p, err
}

// Saving an enabling policy is compare-and-swap. An explicit disable always
// wins over stale settings without overwriting newer scheduling preferences.
func (r *Repository) SaveLearningReminderPolicy(ctx context.Context, userID string, p communication.LearningReminderPolicy, expected int) (communication.LearningReminderPolicy, error) {
	out, err := scanReminderPolicy(r.db.QueryRow(ctx, `
 INSERT INTO student_learning_reminder_policies AS existing
 (user_id,enabled,timezone,days,minute_of_day,quiet_start_minute,quiet_end_minute,max_per_week,revision)
 SELECT $1,$2,$3,$4,$5,$6,$7,$8,1
 WHERE $9=0 OR NOT $2 OR EXISTS (SELECT 1 FROM student_learning_reminder_policies WHERE user_id=$1)
 ON CONFLICT(user_id) DO UPDATE SET
 enabled=excluded.enabled,
 timezone=CASE WHEN existing.revision=$9 THEN excluded.timezone ELSE existing.timezone END,
 days=CASE WHEN existing.revision=$9 THEN excluded.days ELSE existing.days END,
 minute_of_day=CASE WHEN existing.revision=$9 THEN excluded.minute_of_day ELSE existing.minute_of_day END,
 quiet_start_minute=CASE WHEN existing.revision=$9 THEN excluded.quiet_start_minute ELSE existing.quiet_start_minute END,
 quiet_end_minute=CASE WHEN existing.revision=$9 THEN excluded.quiet_end_minute ELSE existing.quiet_end_minute END,
 max_per_week=CASE WHEN existing.revision=$9 THEN excluded.max_per_week ELSE existing.max_per_week END,
 revision=existing.revision+1,updated_at=now()
 WHERE existing.revision=$9 OR NOT excluded.enabled
 RETURNING `+reminderPolicyColumns, userID, p.Enabled, p.Timezone, p.Days, p.MinuteOfDay, p.QuietStartMinute, p.QuietEndMinute, p.MaxPerWeek, expected))
	if errors.Is(err, pgx.ErrNoRows) {
		return out, communication.ErrConflict
	}
	return out, err
}
