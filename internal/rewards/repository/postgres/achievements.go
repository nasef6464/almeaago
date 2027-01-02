package postgres

import (
	"context"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func (r *Repository) ListAchievements(ctx context.Context, userID string) ([]rewards.AchievementItem, error) {
	acct, err := r.accountForRead(ctx, rewards.SubjectUser, userID)
	if err != nil {
		return nil, err
	}
	rows, err := r.db.Query(ctx, `
SELECT d.id::text, d.code, d.title, d.description, d.badge_icon,
       COALESCE(d.rule_code, ''), d.min_xp,
       (sa.id IS NOT NULL) AS unlocked,
       sa.unlocked_at
FROM reward_achievement_definitions d
LEFT JOIN reward_student_achievements sa
  ON sa.achievement_id = d.id AND sa.account_id = $1::uuid
WHERE d.status = 'active'
ORDER BY d.sort_order ASC, d.created_at ASC
`, acct.ID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]rewards.AchievementItem, 0)
	for rows.Next() {
		var item rewards.AchievementItem
		if err := rows.Scan(&item.ID, &item.Code, &item.Title, &item.Description, &item.BadgeIcon, &item.RuleCode, &item.MinXP, &item.Unlocked, &item.UnlockedAt); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (r *Repository) UnlockMatchingAchievements(ctx context.Context, accountID, ruleCode, sourceEventID string, xpBalance int64) error {
	_, err := r.db.Exec(ctx, `
INSERT INTO reward_student_achievements (account_id, achievement_id, source_event_id)
SELECT $1::uuid, d.id, $4
FROM reward_achievement_definitions d
WHERE d.status = 'active'
  AND (
    (d.rule_code IS NOT NULL AND d.rule_code = $2 AND $3 >= d.min_xp)
    OR (d.rule_code IS NULL AND $3 >= d.min_xp)
  )
ON CONFLICT (account_id, achievement_id) DO NOTHING
`, accountID, ruleCode, xpBalance, sourceEventID)
	return err
}
