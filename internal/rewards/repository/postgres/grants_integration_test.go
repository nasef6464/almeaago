package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func TestRecordEventGrantPerUserLimitCountsDistinctSourceEvents(t *testing.T) {
	db := openRewardsTestDB(t)
	ctx := context.Background()
	repo := New(db, auditStub{})
	svc := rewardsapp.NewService(repo)

	suffix := fmt.Sprint(time.Now().UnixNano())
	var adminID, studentID string
	for _, item := range []struct {
		dst  *string
		name string
	}{
		{&adminID, "grant-limit-admin"},
		{&studentID, "grant-limit-student"},
	} {
		if err := db.QueryRow(ctx, `
INSERT INTO users(email, name, password_hash)
VALUES($1, $2, 'not-a-login')
RETURNING id::text
`, item.name+"-"+suffix+"@example.invalid", item.name).Scan(item.dst); err != nil {
			t.Fatalf("insert user %s: %v", item.name, err)
		}
	}
	if _, err := svc.SetNewGrantsEnabled(ctx, true, adminID, "grant per-user limit test"); err != nil {
		t.Fatalf("SetNewGrantsEnabled: %v", err)
	}
	t.Cleanup(func() {
		_, _ = svc.SetNewGrantsEnabled(context.Background(), false, adminID, "cleanup")
	})

	limit := 1
	rule, err := svc.CreateRule(ctx, rewardsapp.CreateRuleInput{
		Code: "grant-limit-" + suffix, Version: 1, EventType: "GrantLimitEvent",
		XPAmount: 5, APAmount: 0, PerUserLimit: &limit,
		Status: rewards.RuleActive, ActorUserID: adminID,
	})
	if err != nil {
		t.Fatalf("CreateRule: %v", err)
	}

	input := rewardsapp.GrantEventInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID,
		RuleCode: rule.Code, RuleVersion: rule.Version, SourceEvent: "GrantLimitEvent",
		SourceEventID: "limit-ev-1-" + suffix, IdempotencyKey: "limit-key-1-" + suffix,
		Reason: "per-user limit test", ActorUserID: adminID,
	}
	first, err := svc.RecordEventGrant(ctx, input)
	if err != nil {
		t.Fatalf("first RecordEventGrant: %v", err)
	}
	if first.Deduplicated || first.Account.XPBalance != 5 || len(first.Entries) != 1 {
		t.Fatalf("unexpected first grant: %+v", first)
	}

	// An exact retry is served by the idempotency path before the limit is counted.
	replay, err := svc.RecordEventGrant(ctx, input)
	if err != nil || !replay.Deduplicated || replay.Account.XPBalance != 5 {
		t.Fatalf("expected deduplicated replay at 5 XP, err=%v res=%+v", err, replay)
	}

	// A second distinct source event exceeds the per-user limit and rolls back.
	second := input
	second.SourceEventID = "limit-ev-2-" + suffix
	second.IdempotencyKey = "limit-key-2-" + suffix
	if _, err := svc.RecordEventGrant(ctx, second); !errors.Is(err, rewards.ErrPerUserLimitReached) {
		t.Fatalf("expected ErrPerUserLimitReached for second distinct event, got %v", err)
	}

	var entryCount int
	if err := db.QueryRow(ctx, `
SELECT COUNT(*) FROM reward_ledger_entries
WHERE account_id = $1::uuid AND rule_id = $2::uuid AND entry_type = 'grant'
`, first.Account.ID, rule.ID).Scan(&entryCount); err != nil {
		t.Fatalf("count grant entries: %v", err)
	}
	if entryCount != 1 {
		t.Fatalf("expected only the first committed grant entry, got %d", entryCount)
	}
	var xpBalance int64
	if err := db.QueryRow(ctx, `SELECT xp_balance FROM reward_accounts WHERE id = $1::uuid`, first.Account.ID).Scan(&xpBalance); err != nil {
		t.Fatalf("read xp balance: %v", err)
	}
	if xpBalance != 5 {
		t.Fatalf("expected rejected grant to leave 5 XP untouched, got %d", xpBalance)
	}
}

func TestRecordEventGrantLegacyIdempotencyBindsVerifiedPayload(t *testing.T) {
	db := openRewardsTestDB(t)
	ctx := context.Background()
	repo := New(db, auditStub{})
	svc := rewardsapp.NewService(repo)

	suffix := fmt.Sprint(time.Now().UnixNano())
	var adminID, studentID string
	for _, item := range []struct {
		dst  *string
		name string
	}{
		{&adminID, "grant-legacy-admin"},
		{&studentID, "grant-legacy-student"},
	} {
		if err := db.QueryRow(ctx, `
INSERT INTO users(email, name, password_hash)
VALUES($1, $2, 'not-a-login')
RETURNING id::text
`, item.name+"-"+suffix+"@example.invalid", item.name).Scan(item.dst); err != nil {
			t.Fatalf("insert user %s: %v", item.name, err)
		}
	}
	if _, err := svc.SetNewGrantsEnabled(ctx, true, adminID, "grant legacy idempotency test"); err != nil {
		t.Fatalf("SetNewGrantsEnabled: %v", err)
	}
	t.Cleanup(func() {
		_, _ = svc.SetNewGrantsEnabled(context.Background(), false, adminID, "cleanup")
	})

	rule, err := svc.CreateRule(ctx, rewardsapp.CreateRuleInput{
		Code: "grant-legacy-" + suffix, Version: 1, EventType: "GrantLegacyEvent",
		XPAmount: 10, APAmount: 0, Status: rewards.RuleActive, ActorUserID: adminID,
	})
	if err != nil {
		t.Fatalf("CreateRule: %v", err)
	}

	key := "grant-legacy-key-" + suffix
	input := rewardsapp.GrantEventInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID,
		RuleCode: rule.Code, RuleVersion: rule.Version, SourceEvent: "GrantLegacyEvent",
		SourceEventID: "legacy-ev-1-" + suffix, IdempotencyKey: key,
		Reason: "legacy grant test", ActorUserID: adminID,
	}
	first, err := svc.RecordEventGrant(ctx, input)
	if err != nil {
		t.Fatalf("first RecordEventGrant: %v", err)
	}
	var originalHash string
	if err := db.QueryRow(ctx, `SELECT request_hash FROM reward_idempotency_keys WHERE idempotency_key = $1`, key).Scan(&originalHash); err != nil {
		t.Fatalf("read request hash: %v", err)
	}
	if _, err := db.Exec(ctx, `UPDATE reward_idempotency_keys SET request_hash = 'legacy:grant:' || resource_id WHERE idempotency_key = $1`, key); err != nil {
		t.Fatalf("mark legacy key: %v", err)
	}

	// A legacy key with a tampered payload must not bind or grant again.
	tampered := input
	tampered.SourceEventID = "legacy-ev-tampered-" + suffix
	if _, err := svc.RecordEventGrant(ctx, tampered); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch for tampered legacy replay, got %v", err)
	}
	var stillLegacy string
	if err := db.QueryRow(ctx, `SELECT request_hash FROM reward_idempotency_keys WHERE idempotency_key = $1`, key).Scan(&stillLegacy); err != nil {
		t.Fatalf("read tampered hash: %v", err)
	}
	if !strings.HasPrefix(stillLegacy, "legacy:grant:") {
		t.Fatalf("expected tampered replay to leave legacy hash untouched, got %q", stillLegacy)
	}

	// A verified legacy replay deduplicates and replaces the legacy hash with the bound hash.
	replay, err := svc.RecordEventGrant(ctx, input)
	if err != nil || !replay.Deduplicated || replay.Account.XPBalance != 10 || len(replay.Entries) != 1 || replay.Entries[0].ID != first.Entries[0].ID {
		t.Fatalf("expected verified legacy replay to deduplicate, err=%v res=%+v", err, replay)
	}
	var boundHash string
	if err := db.QueryRow(ctx, `SELECT request_hash FROM reward_idempotency_keys WHERE idempotency_key = $1`, key).Scan(&boundHash); err != nil {
		t.Fatalf("read bound hash: %v", err)
	}
	if boundHash != originalHash {
		t.Fatalf("expected verified legacy replay to bind original hash %q, got %q", originalHash, boundHash)
	}

	// A legacy key without committed ledger entries must not start a fresh grant.
	orphanKey := "grant-legacy-orphan-" + suffix
	if _, err := db.Exec(ctx, `
INSERT INTO reward_idempotency_keys(idempotency_key, operation, request_hash, resource_id)
VALUES($1, 'grant', $2, $3)
`, orphanKey, "legacy:grant:"+first.Account.ID, first.Account.ID); err != nil {
		t.Fatalf("insert orphan legacy key: %v", err)
	}
	orphan := input
	orphan.SourceEventID = "legacy-ev-orphan-" + suffix
	orphan.IdempotencyKey = orphanKey
	if _, err := svc.RecordEventGrant(ctx, orphan); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch for legacy key without grant entries, got %v", err)
	}
}
