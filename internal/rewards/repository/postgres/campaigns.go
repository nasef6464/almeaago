package postgres

import (
	"context"
	"encoding/json"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func (r *Repository) GetKillSwitch(ctx context.Context) (rewards.KillSwitchState, error) {
	var st rewards.KillSwitchState
	err := r.db.QueryRow(ctx, `
SELECT bool_value, reason, COALESCE(updated_by::text,''), updated_at
FROM reward_runtime_settings
WHERE key = 'new_grants_enabled'
`).Scan(&st.Enabled, &st.Reason, &st.UpdatedBy, &st.UpdatedAt)
	if err != nil {
		return st, mapError(err)
	}
	return st, nil
}

func (r *Repository) SetKillSwitch(ctx context.Context, enabled bool, actorUserID, reason string) (rewards.KillSwitchState, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewards.KillSwitchState{}, err
	}
	defer tx.Rollback(ctx)
	var st rewards.KillSwitchState
	err = tx.QueryRow(ctx, `
INSERT INTO reward_runtime_settings (key, bool_value, reason, updated_by, updated_at)
VALUES ('new_grants_enabled', $1, $2, $3::uuid, now())
ON CONFLICT (key) DO UPDATE
SET bool_value = EXCLUDED.bool_value,
    reason = EXCLUDED.reason,
    updated_by = EXCLUDED.updated_by,
    updated_at = now()
RETURNING bool_value, reason, COALESCE(updated_by::text,''), updated_at
`, enabled, reason, nullUUID(actorUserID)).Scan(&st.Enabled, &st.Reason, &st.UpdatedBy, &st.UpdatedAt)
	if err != nil {
		return rewards.KillSwitchState{}, mapError(err)
	}
	if err := r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "rewards.kill_switch.update",
		ResourceType: "reward_runtime_setting",
		ResourceID:   "new_grants_enabled",
		Status:       "succeeded",
		Metadata:     map[string]any{"enabled": enabled, "reason": reason},
	}); err != nil {
		return rewards.KillSwitchState{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return rewards.KillSwitchState{}, err
	}
	return st, nil
}

func (r *Repository) ListCampaigns(ctx context.Context) ([]rewards.Campaign, error) {
	rows, err := r.db.Query(ctx, `
SELECT id::text, code, title, scope_type, COALESCE(school_id::text,''), status,
       starts_at, ends_at, COALESCE(created_by::text,''), created_at, updated_at
FROM reward_campaigns
ORDER BY created_at DESC, id DESC
`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]rewards.Campaign, 0)
	for rows.Next() {
		var c rewards.Campaign
		if err := rows.Scan(&c.ID, &c.Code, &c.Title, &c.ScopeType, &c.SchoolID, &c.Status, &c.StartsAt, &c.EndsAt, &c.CreatedBy, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (r *Repository) CreateCampaignWithBudget(ctx context.Context, in rewardsapp.CreateCampaignInput) (rewards.Campaign, rewards.Budget, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return rewards.Campaign{}, rewards.Budget{}, err
	}
	defer tx.Rollback(ctx)
	var c rewards.Campaign
	err = tx.QueryRow(ctx, `
INSERT INTO reward_campaigns(code, title, scope_type, school_id, status, created_by)
VALUES($1, $2, $3, $4::uuid, $5, $6::uuid)
RETURNING id::text, code, title, scope_type, COALESCE(school_id::text,''), status, starts_at, ends_at, COALESCE(created_by::text,''), created_at, updated_at
`, in.Code, in.Title, in.ScopeType, nullUUID(in.SchoolID), in.Status, nullUUID(in.ActorUserID)).Scan(
		&c.ID, &c.Code, &c.Title, &c.ScopeType, &c.SchoolID, &c.Status,
		&c.StartsAt, &c.EndsAt, &c.CreatedBy, &c.CreatedAt, &c.UpdatedAt,
	)
	if err != nil {
		return rewards.Campaign{}, rewards.Budget{}, mapError(err)
	}
	var b rewards.Budget
	err = tx.QueryRow(ctx, `
INSERT INTO reward_budgets(campaign_id, funding_source, school_id, ap_cap)
VALUES($1::uuid, $2, $3::uuid, $4)
RETURNING id::text, campaign_id::text, funding_source, COALESCE(school_id::text,''), ap_cap, ap_reserved, ap_spent, revision, created_at, updated_at
`, c.ID, in.FundingSource, nullUUID(in.SchoolID), in.APCap).Scan(
		&b.ID, &b.CampaignID, &b.FundingSource, &b.SchoolID, &b.APCap,
		&b.APReserved, &b.APSpent, &b.Revision, &b.CreatedAt, &b.UpdatedAt,
	)
	if err != nil {
		return rewards.Campaign{}, rewards.Budget{}, mapError(err)
	}
	if err := r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  in.ActorUserID,
		Action:       "rewards.campaign.create",
		ResourceType: "reward_campaign",
		ResourceID:   c.ID,
		Status:       "succeeded",
		Metadata:     map[string]any{"code": c.Code, "apCap": b.APCap},
	}); err != nil {
		return rewards.Campaign{}, rewards.Budget{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return rewards.Campaign{}, rewards.Budget{}, err
	}
	return c, b, nil
}

func (r *Repository) CreateRule(ctx context.Context, in rewardsapp.CreateRuleInput) (rewards.Rule, error) {
	condBytes, err := json.Marshal(in.Conditions)
	if err != nil {
		return rewards.Rule{}, err
	}
	if len(condBytes) == 0 || string(condBytes) == "null" {
		condBytes = []byte("{}")
	}
	var rule rewards.Rule
	var condRaw []byte
	err = r.db.QueryRow(ctx, `
INSERT INTO reward_rules(code, version, campaign_id, event_type, xp_amount, ap_amount, per_user_limit, status, conditions, created_by)
VALUES($1, $2, $3::uuid, $4, $5, $6, $7, $8, $9::jsonb, $10::uuid)
RETURNING id::text, code, version, COALESCE(campaign_id::text,''), event_type, xp_amount, ap_amount, per_user_limit, status, conditions, COALESCE(created_by::text,''), created_at
`, in.Code, in.Version, nullUUID(in.CampaignID), in.EventType, in.XPAmount, in.APAmount, in.PerUserLimit, in.Status, condBytes, nullUUID(in.ActorUserID)).Scan(
		&rule.ID, &rule.Code, &rule.Version, &rule.CampaignID, &rule.EventType,
		&rule.XPAmount, &rule.APAmount, &rule.PerUserLimit, &rule.Status, &condRaw, &rule.CreatedBy, &rule.CreatedAt,
	)
	if err != nil {
		return rewards.Rule{}, mapError(err)
	}
	if len(condRaw) > 0 {
		_ = json.Unmarshal(condRaw, &rule.Conditions)
	}
	return rule, nil
}
