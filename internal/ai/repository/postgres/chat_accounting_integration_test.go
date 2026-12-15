package postgres

import (
	"context"
	"testing"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestChatAccountingReservationPostgres(t *testing.T) {
	db := openAITestDB(t)
	ctx := context.Background()
	repo := New(db, operationspg.NewAuditWriter())
	suffix := time.Now().UTC().Format("20060102150405.000000")
	var userID, otherID, schoolID string
	if err := db.QueryRow(ctx, `INSERT INTO users(email,name,status) VALUES($1,'AI accounting student','active') RETURNING id::text`, "ai-accounting-"+suffix+"@example.test").Scan(&userID); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO users(email,name,status) VALUES($1,'AI accounting other','active') RETURNING id::text`, "ai-accounting-other-"+suffix+"@example.test").Scan(&otherID); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO schools(code,name,status) VALUES($1,'مدرسة حساب الذكاء','active') RETURNING id::text`, "SCH-AI-ACCT-"+suffix).Scan(&schoolID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(context.Background(), `DELETE FROM ai_interactions WHERE user_id IN ($1::uuid,$2::uuid)`, userID, otherID)
		_, _ = db.Exec(context.Background(), `DELETE FROM ai_usage_daily WHERE scope_id IN ($1,$2,$3)`, userID, otherID, schoolID)
		_, _ = db.Exec(context.Background(), `DELETE FROM schools WHERE id=$1::uuid`, schoolID)
		_, _ = db.Exec(context.Background(), `DELETE FROM users WHERE id IN ($1::uuid,$2::uuid)`, userID, otherID)
	})
	if _, err := db.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active')`, schoolID, userID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO ai_school_quotas(school_id,token_limit,tokens_used) VALUES($1::uuid,100,90)`, schoolID); err != nil {
		t.Fatal(err)
	}

	// Estimate exceeds the 10 tokens left: blocked before any provider cost,
	// and the blocked attempt must not consume student/school quota.
	blocked, err := repo.ReserveChatUsage(ctx, ai.ChatUsageReservationRequest{
		UserID: userID, RequestID: "blocked-" + suffix, EstimatedTokens: 20,
		UserDailyLimit: 2, GlobalDailyLimit: 100000,
	})
	if err != nil {
		t.Fatal(err)
	}
	if blocked.Allowed || blocked.BlockedScope != "school" || blocked.SchoolTokensRemaining == nil || *blocked.SchoolTokensRemaining != 10 {
		t.Fatalf("expected school block with 10 remaining, got %+v", blocked)
	}

	reserved, err := repo.ReserveChatUsage(ctx, ai.ChatUsageReservationRequest{
		UserID: userID, RequestID: "ok-" + suffix, EstimatedTokens: 10,
		UserDailyLimit: 2, GlobalDailyLimit: 100000,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !reserved.Allowed || reserved.InteractionID == "" || reserved.SchoolID != schoolID || reserved.UserRequestsRemaining != 1 {
		t.Fatalf("unexpected reservation %+v", reserved)
	}
	// Same request id is the same reservation, never a second charge.
	again, err := repo.ReserveChatUsage(ctx, ai.ChatUsageReservationRequest{
		UserID: userID, RequestID: "ok-" + suffix, EstimatedTokens: 10,
		UserDailyLimit: 2, GlobalDailyLimit: 100000,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !again.Duplicate || again.InteractionID != reserved.InteractionID {
		t.Fatalf("duplicate request was not idempotent: %+v vs %+v", again, reserved)
	}

	settled, err := repo.SettleChatUsage(ctx, reserved, ai.ChatUsageSettlement{
		Provider: ai.ProviderOllama, Model: "fake-local", Status: ai.InteractionSuccess,
		Usage: ai.ProviderUsage{InputTokens: 3, OutputTokens: 4, TotalTokens: 7}, ResponseLength: 12, LatencyMS: 5,
	})
	if err != nil {
		t.Fatal(err)
	}
	if settled.UserRequestsRemaining != 1 || settled.SchoolTokensRemaining == nil || *settled.SchoolTokensRemaining != 3 {
		t.Fatalf("unexpected settled remaining %+v", settled)
	}
	// Settling twice must not double-count.
	if _, err = repo.SettleChatUsage(ctx, reserved, ai.ChatUsageSettlement{
		Provider: ai.ProviderOllama, Model: "fake-local", Status: ai.InteractionSuccess,
		Usage: ai.ProviderUsage{InputTokens: 3, OutputTokens: 4, TotalTokens: 7}, ResponseLength: 12,
	}); err != nil {
		t.Fatal(err)
	}
	var interactions, userRequests int
	var schoolUsed int64
	if err = db.QueryRow(ctx, `SELECT count(*) FROM ai_interactions WHERE user_id=$1::uuid AND capability='tutor_chat' AND status='success'`, userID).Scan(&interactions); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(ctx, `SELECT request_count FROM ai_usage_daily WHERE day_key=(now() AT TIME ZONE 'UTC')::date AND scope_type='user' AND scope_id=$1`, userID).Scan(&userRequests); err != nil {
		t.Fatal(err)
	}
	if err = db.QueryRow(ctx, `SELECT tokens_used FROM ai_school_quotas WHERE school_id=$1::uuid`, schoolID).Scan(&schoolUsed); err != nil {
		t.Fatal(err)
	}
	if interactions != 1 || userRequests != 1 || schoolUsed != 97 {
		t.Fatalf("counted more than once: interactions=%d userRequests=%d schoolUsed=%d", interactions, userRequests, schoolUsed)
	}

	// Another student is isolated from this school's exhausted quota.
	other, err := repo.ReserveChatUsage(ctx, ai.ChatUsageReservationRequest{
		UserID: otherID, RequestID: "other-" + suffix, EstimatedTokens: 10,
		UserDailyLimit: 2, GlobalDailyLimit: 100000,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !other.Allowed || other.SchoolID != "" || other.SchoolTokensRemaining != nil {
		t.Fatalf("other student leaked into school quota: %+v", other)
	}
	if _, err = repo.SettleChatUsage(ctx, other, ai.ChatUsageSettlement{
		Provider: ai.ProviderNone, Model: "trusted-fallback", Status: ai.InteractionFallback, UsedFallback: true, ResponseLength: 10,
	}); err != nil {
		t.Fatal(err)
	}
	var otherRequests int
	err = db.QueryRow(ctx, `SELECT COALESCE((SELECT request_count FROM ai_usage_daily WHERE day_key=(now() AT TIME ZONE 'UTC')::date AND scope_type='user' AND scope_id=$1),0)`, otherID).Scan(&otherRequests)
	if err != nil {
		t.Fatal(err)
	}
	if otherRequests != 0 {
		t.Fatalf("fallback consumed paid quota: %d", otherRequests)
	}
}
