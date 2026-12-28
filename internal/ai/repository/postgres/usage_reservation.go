package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
)

type dailyUsageScope struct {
	kind, id string
	limit    int
}

func dailyUsageScopes(userID, capability string, globalLimit, userLimit int) []dailyUsageScope {
	scopes := []dailyUsageScope{{"global", "*", globalLimit}}
	if userID != "" {
		scopes = append(scopes, dailyUsageScope{"user", userID, userLimit})
	}
	return append(scopes, dailyUsageScope{"capability", capability, 0})
}

// The caller must roll back the entire transaction on false, so a denied
// per-user limit cannot consume a global reservation. All capabilities lock
// rows in global, user, capability order. No lock spans an outside provider call.
func reserveDailyUsage(ctx context.Context, tx pgx.Tx, day string, scopes []dailyUsageScope) (bool, error) {
	for _, scope := range scopes {
		tag, err := tx.Exec(ctx, `INSERT INTO ai_usage_daily(day_key,scope_type,scope_id,request_count)
            VALUES($1::date,$2,$3,1)
            ON CONFLICT(day_key,scope_type,scope_id) DO UPDATE
            SET request_count=ai_usage_daily.request_count+1, updated_at=now()
            WHERE $4=0 OR ai_usage_daily.request_count<$4`, day, scope.kind, scope.id, scope.limit)
		if err != nil || tag.RowsAffected() != 1 {
			return false, err
		}
	}
	return true, nil
}
