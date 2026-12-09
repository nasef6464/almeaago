package postgres

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

func TestRW1ReversalRedemptionIdempotencyAndCrossOpCollisions(t *testing.T) {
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
		{&adminID, "rw1-rel-admin"},
		{&studentID, "rw1-rel-student"},
	} {
		if err := db.QueryRow(ctx, `
INSERT INTO users(email, name, password_hash)
VALUES($1, $2, 'not-a-login')
RETURNING id::text
`, item.name+"-"+suffix+"@example.invalid", item.name).Scan(item.dst); err != nil {
			t.Fatalf("insert user %s: %v", item.name, err)
		}
	}

	if _, err := svc.SetNewGrantsEnabled(ctx, true, adminID, "rw1 reliability test"); err != nil {
		t.Fatalf("SetNewGrantsEnabled: %v", err)
	}
	t.Cleanup(func() {
		_, _ = svc.SetNewGrantsEnabled(context.Background(), false, adminID, "rw1 reliability test cleanup")
	})

	_, budget, err := repo.CreateCampaignWithBudget(ctx, rewardsapp.CreateCampaignInput{
		Code: "REL-CAMP-" + suffix, Title: "Reliability Campaign", ScopeType: "platform",
		Status: rewards.CampaignActive, FundingSource: rewards.FundingPlatform,
		APCap: 500, ActorUserID: adminID,
	})
	if err != nil {
		t.Fatalf("CreateCampaignWithBudget: %v", err)
	}
	_, err = repo.CreateRule(ctx, rewardsapp.CreateRuleInput{
		Code: "rel_rule_" + suffix, Version: 1, EventType: "RelEvent",
		XPAmount: 10, APAmount: 100, Status: rewards.RuleActive, ActorUserID: adminID,
	})
	if err != nil {
		t.Fatalf("CreateRule: %v", err)
	}

	grantKey := "rel-grant-" + suffix
	g1, err := svc.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID,
		RuleCode: "rel_rule_" + suffix, RuleVersion: 1, BudgetID: budget.ID,
		SourceEvent: "RelEvent", SourceEventID: "ev-1-" + suffix,
		IdempotencyKey: grantKey, Reason: "initial grant", ActorUserID: adminID,
	})
	if err != nil {
		t.Fatalf("RecordEventGrant 1: %v", err)
	}
	g2, err := svc.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID,
		RuleCode: "rel_rule_" + suffix, RuleVersion: 1, BudgetID: budget.ID,
		SourceEvent: "RelEvent", SourceEventID: "ev-2-" + suffix,
		IdempotencyKey: "rel-grant2-" + suffix, Reason: "second grant", ActorUserID: adminID,
	})
	if err != nil {
		t.Fatalf("RecordEventGrant 2: %v", err)
	}

	// Find AP entry from g1 & g2
	var entry1ID, entry2ID string
	for _, e := range g1.Entries {
		if e.Currency == rewards.CurrencyAP {
			entry1ID = e.ID
		}
	}
	for _, e := range g2.Entries {
		if e.Currency == rewards.CurrencyAP {
			entry2ID = e.ID
		}
	}
	if entry1ID == "" || entry2ID == "" {
		t.Fatalf("expected AP entries for g1 and g2")
	}

	// Cross-operation collision: grant key cannot be reused for reserve or reversal
	if _, err := svc.ReserveSpend(ctx, rewardsapp.ReserveSpendInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID, APAmount: 20,
		TargetKind: "order", TargetID: "ord-cross-" + suffix,
		IdempotencyKey: grantKey, Reason: "cross-op", ActorUserID: studentID,
	}); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch reusing grant key on reserve, got %v", err)
	}
	if _, err := svc.ReverseEntry(ctx, entry1ID, grantKey, "cross-op", adminID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch reusing grant key on reversal, got %v", err)
	}

	// ReverseEntry: same key + same args deduplicates; different entry/reason/actor fails
	revKey := "rel-rev-" + suffix
	rev1, err := svc.ReverseEntry(ctx, entry1ID, revKey, "mistake", adminID)
	if err != nil {
		t.Fatalf("ReverseEntry: %v", err)
	}
	revRetry, err := svc.ReverseEntry(ctx, entry1ID, revKey, "mistake", adminID)
	if err != nil || revRetry.ID != rev1.ID {
		t.Fatalf("ReverseEntry retry failed: revRetry=%+v err=%v", revRetry, err)
	}
	if _, err := svc.ReverseEntry(ctx, entry2ID, revKey, "mistake", adminID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch on different entryID, got %v", err)
	}
	if _, err := svc.ReverseEntry(ctx, entry1ID, revKey, "different reason", adminID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch on different reason, got %v", err)
	}
	if _, err := svc.ReverseEntry(ctx, entry1ID, revKey, "mistake", studentID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch on different actor, got %v", err)
	}

	// Reserve + Release idempotency binding and cross-operation collision
	resKey1 := "rel-res1-" + suffix
	resKey2 := "rel-res2-" + suffix
	r1, err := svc.ReserveSpend(ctx, rewardsapp.ReserveSpendInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID, APAmount: 25,
		TargetKind: "order", TargetID: "ord-1-" + suffix,
		IdempotencyKey: resKey1, Reason: "hold", ActorUserID: studentID,
	})
	if err != nil {
		t.Fatalf("ReserveSpend 1: %v", err)
	}
	r2, err := svc.ReserveSpend(ctx, rewardsapp.ReserveSpendInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID, APAmount: 25,
		TargetKind: "order", TargetID: "ord-2-" + suffix,
		IdempotencyKey: resKey2, Reason: "hold", ActorUserID: studentID,
	})
	if err != nil {
		t.Fatalf("ReserveSpend 2: %v", err)
	}

	relKey := "rel-release-" + suffix
	if _, err := svc.ReleaseRedemption(ctx, r1.Redemption.ID, relKey, "cancelled", adminID); err != nil {
		t.Fatalf("ReleaseRedemption r1: %v", err)
	}
	if _, err := svc.ReleaseRedemption(ctx, r1.Redemption.ID, relKey, "cancelled", adminID); err != nil {
		t.Fatalf("ReleaseRedemption r1 retry: %v", err)
	}
	if _, err := svc.ReleaseRedemption(ctx, r2.Redemption.ID, relKey, "cancelled", adminID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch reusing release key on r2, got %v", err)
	}
	if _, err := svc.ConfirmRedemption(ctx, r2.Redemption.ID, relKey, adminID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch reusing release key on confirm, got %v", err)
	}

	// A legacy release must still bind its original redemption, actor and reason.
	if _, err := db.Exec(ctx, `UPDATE reward_idempotency_keys SET request_hash = 'legacy:release:' || resource_id WHERE idempotency_key = $1`, relKey); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.ReleaseRedemption(ctx, r1.Redemption.ID, relKey, "tampered", adminID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("legacy release reason mismatch: %v", err)
	}
	if _, err := svc.ReleaseRedemption(ctx, r1.Redemption.ID, relKey, "cancelled", studentID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("legacy release actor mismatch: %v", err)
	}
	if _, err := svc.ReleaseRedemption(ctx, r2.Redemption.ID, relKey, "cancelled", adminID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("legacy release resource mismatch: %v", err)
	}
	if _, err := svc.ReleaseRedemption(ctx, r1.Redemption.ID, relKey, "cancelled", adminID); err != nil {
		t.Fatalf("matching legacy release: %v", err)
	}
	if _, err := svc.ConfirmRedemption(ctx, r2.Redemption.ID, grantKey+":xp", adminID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("derived grant alias used as confirm key: %v", err)
	}

	confKey := "rel-confirm-" + suffix
	if _, err := svc.ConfirmRedemption(ctx, r2.Redemption.ID, confKey, adminID); err != nil {
		t.Fatalf("ConfirmRedemption r2: %v", err)
	}
	if _, err := svc.ConfirmRedemption(ctx, r1.Redemption.ID, confKey, adminID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch reusing confirm key on r1, got %v", err)
	}

	rec, err := svc.ReconcileAccount(ctx, g1.Account.ID)
	if err != nil || !rec.Consistent {
		t.Fatalf("expected consistent account after reversals/releases/confirms, got %+v err=%v", rec, err)
	}
}

func TestRW2OutboxTransientFailureRecoveryAndStatusDistinction(t *testing.T) {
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
		{&adminID, "rw2-ob-admin"},
		{&studentID, "rw2-ob-student"},
	} {
		if err := db.QueryRow(ctx, `
INSERT INTO users(email, name, password_hash)
VALUES($1, $2, 'not-a-login')
RETURNING id::text
`, item.name+"-"+suffix+"@example.invalid", item.name).Scan(item.dst); err != nil {
			t.Fatalf("insert user %s: %v", item.name, err)
		}
	}

	// 1. Governance: disabled kill switch marks outbox skipped_disabled (distinguished from transient errors)
	if _, err := svc.SetNewGrantsEnabled(ctx, false, adminID, "governance pause check"); err != nil {
		t.Fatalf("SetNewGrantsEnabled(false): %v", err)
	}
	disabledEv := rewards.EducationalEventInput{
		UserID:    studentID,
		EventType: "LessonQualified",
		EventID:   "lesson:disabled:" + suffix,
	}
	if err := svc.EnqueueAndDispatchEducationalEvent(ctx, disabledEv); err != nil {
		t.Fatalf("expected nil error for disabled event, got %v", err)
	}
	recDisabled, err := repo.GetOutboxEventByEventID(ctx, disabledEv.EventID)
	if err != nil || recDisabled.Status != "skipped_disabled" {
		t.Fatalf("expected skipped_disabled outbox status, got %+v err=%v", recDisabled, err)
	}

	// 2. Enable grants and verify ineligible attempt (<90%) marks skipped_ineligible
	if _, err := svc.SetNewGrantsEnabled(ctx, true, adminID, "enable for outbox recovery"); err != nil {
		t.Fatalf("SetNewGrantsEnabled(true): %v", err)
	}
	t.Cleanup(func() {
		_, _ = svc.SetNewGrantsEnabled(context.Background(), false, adminID, "cleanup")
	})

	lowPct := 65
	ineligibleEv := rewards.EducationalEventInput{
		UserID: studentID, EventType: "AttemptFinalized", EventID: "attempt:low:" + suffix, AccuracyPct: &lowPct,
	}
	if err := svc.EnqueueAndDispatchEducationalEvent(ctx, ineligibleEv); err != nil {
		t.Fatalf("expected nil error for ineligible event, got %v", err)
	}
	recIneligible, err := repo.GetOutboxEventByEventID(ctx, ineligibleEv.EventID)
	if err != nil || recIneligible.Status != "skipped_ineligible" {
		t.Fatalf("expected skipped_ineligible outbox status, got %+v err=%v", recIneligible, err)
	}

	// 3. Injected transient failure stays pending and recovers on restart/replay exactly once
	svc.SetBeforeOutboxDispatchHook(func(context.Context, rewards.EducationalEventInput) error {
		return errors.New("injected transient storage timeout")
	})
	skillEv := rewards.EducationalEventInput{
		UserID: studentID, EventType: "SkillMasteryChanged", EventID: "skill:" + studentID + ":sk-" + suffix,
		PreviousStatus: "developing", NewStatus: "mastered",
	}
	if err := svc.EnqueueAndDispatchEducationalEvent(ctx, skillEv); err == nil {
		t.Fatalf("expected injected transient error")
	}
	recPending, err := repo.GetOutboxEventByEventID(ctx, skillEv.EventID)
	if err != nil || recPending.Status != "pending" || recPending.Attempts != 1 {
		t.Fatalf("expected pending with 1 attempt, got %+v err=%v", recPending, err)
	}
	// Make next_attempt_at immediately due for deterministic replay test
	if _, err := db.Exec(ctx, `UPDATE reward_event_outbox SET next_attempt_at = now() - interval '1 second' WHERE event_id = $1`, skillEv.EventID); err != nil {
		t.Fatal(err)
	}

	// Simulate fresh server instance after restart (no hook)
	restartedSvc := rewardsapp.NewService(New(db, auditStub{}))
	stats, err := restartedSvc.ProcessPendingOutbox(ctx, 50)
	if err != nil || stats.Processed < 1 {
		t.Fatalf("ProcessPendingOutbox expected >= 1 processed, got %+v err=%v", stats, err)
	}
	recDone, err := repo.GetOutboxEventByEventID(ctx, skillEv.EventID)
	if err != nil || recDone.Status != "processed" {
		t.Fatalf("expected processed outbox status, got %+v err=%v", recDone, err)
	}

	summary, err := restartedSvc.GetMyAccountSummary(ctx, identityUserForTest(studentID), 10)
	if err != nil || summary.Account.XPBalance != 100 {
		t.Fatalf("expected 100 XP after recovery, got %+v err=%v", summary.Account, err)
	}
	ach, err := restartedSvc.ListAchievements(ctx, identityUserForTest(studentID))
	if err != nil {
		t.Fatalf("ListAchievements: %v", err)
	}
	unlocked := false
	for _, a := range ach {
		if a.Code == "skill_mastery_badge" && a.Unlocked {
			unlocked = true
		}
	}
	if !unlocked {
		t.Fatalf("expected skill_mastery_badge unlocked after outbox recovery, got %+v", ach)
	}

	// Replay again -> no duplicate grant (XP stays 100)
	if _, err := restartedSvc.ProcessPendingOutbox(ctx, 50); err != nil {
		t.Fatalf("second ProcessPendingOutbox: %v", err)
	}
	summary2, err := restartedSvc.GetMyAccountSummary(ctx, identityUserForTest(studentID), 10)
	if err != nil || summary2.Account.XPBalance != 100 {
		t.Fatalf("expected idempotent 100 XP on replay, got %+v err=%v", summary2.Account, err)
	}

	// 4. Disabled event stays skipped_disabled even after enabling and re-enqueueing
	if err := restartedSvc.EnqueueAndDispatchEducationalEvent(ctx, disabledEv); err != nil {
		t.Fatalf("re-dispatch disabled event: %v", err)
	}
	recDisabledAfter, err := repo.GetOutboxEventByEventID(ctx, disabledEv.EventID)
	if err != nil || recDisabledAfter.Status != "skipped_disabled" {
		t.Fatalf("expected skipped_disabled to remain immutable after enabling, got %+v err=%v", recDisabledAfter, err)
	}
	summary3, err := restartedSvc.GetMyAccountSummary(ctx, identityUserForTest(studentID), 10)
	if err != nil || summary3.Account.XPBalance != 100 {
		t.Fatalf("expected XP unchanged at 100 after disabled-then-enabled retry, got %+v err=%v", summary3.Account, err)
	}

	// 5. Concurrent workers + synchronous delivery on a due pending event + restart after grant before status update
	var studentConc string
	if err := db.QueryRow(ctx, `
INSERT INTO users(email, name, password_hash)
VALUES($1, 'rw2-conc-student', 'not-a-login')
RETURNING id::text
`, "rw2-conc-"+suffix+"@example.invalid").Scan(&studentConc); err != nil {
		t.Fatal(err)
	}
	concEv := rewards.EducationalEventInput{
		UserID: studentConc, EventType: "LessonQualified", EventID: "lesson:conc:" + suffix,
	}
	if err := repo.EnqueueEducationalEvent(ctx, concEv); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for w := 0; w < 4; w++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			if idx%2 == 0 {
				_, _ = restartedSvc.ProcessPendingOutbox(ctx, 50)
			} else {
				_ = restartedSvc.EnqueueAndDispatchEducationalEvent(ctx, concEv)
			}
		}(w)
	}
	wg.Wait()
	concRec, err := repo.GetOutboxEventByEventID(ctx, concEv.EventID)
	if err != nil || concRec.Status != "processed" {
		t.Fatalf("expected processed after concurrent dispatch, got %+v err=%v", concRec, err)
	}
	concSummary, err := restartedSvc.GetMyAccountSummary(ctx, identityUserForTest(studentConc), 10)
	if err != nil || concSummary.Account.XPBalance != 20 {
		t.Fatalf("expected exact 20 XP under concurrency, got %+v err=%v", concSummary.Account, err)
	}

	// Simulate crash after grant succeeded while outbox row remained 'processing' with expired lease
	crashEv := rewards.EducationalEventInput{
		UserID: studentConc, EventType: "SkillMasteryChanged", EventID: "skill:crash:" + suffix,
		PreviousStatus: "developing", NewStatus: "mastered",
	}
	if err := repo.EnqueueEducationalEvent(ctx, crashEv); err != nil {
		t.Fatal(err)
	}
	if _, err := restartedSvc.ProcessVerifiedEducationalEvent(ctx, crashEv); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `
UPDATE reward_event_outbox
SET status = 'processing', lease_token = 'crashed-worker', locked_until = now() - interval '5 seconds'
WHERE event_id = $1
`, crashEv.EventID); err != nil {
		t.Fatal(err)
	}
	// A committed grant remains processed even if governance pauses new grants
	// between the crash and replay. Deduplication must precede the kill switch.
	if _, err := restartedSvc.SetNewGrantsEnabled(ctx, false, adminID, "pause after committed grant"); err != nil {
		t.Fatal(err)
	}
	if _, err := restartedSvc.ProcessPendingOutbox(ctx, 50); err != nil {
		t.Fatal(err)
	}
	crashRec, err := repo.GetOutboxEventByEventID(ctx, crashEv.EventID)
	if err != nil || crashRec.Status != "processed" {
		t.Fatalf("expected crashed processing row to settle as processed, got %+v err=%v", crashRec, err)
	}
	crashSummary, err := restartedSvc.GetMyAccountSummary(ctx, identityUserForTest(studentConc), 10)
	if err != nil || crashSummary.Account.XPBalance != 120 {
		t.Fatalf("expected exact 120 XP (20+100) without duplicate grant, got %+v err=%v", crashSummary.Account, err)
	}
}

func TestRW1LegacyIdempotencyAndAdjustmentBinding(t *testing.T) {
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
		{&adminID, "rw1-leg-admin"},
		{&studentID, "rw1-leg-student"},
	} {
		if err := db.QueryRow(ctx, `
INSERT INTO users(email, name, password_hash)
VALUES($1, $2, 'not-a-login')
RETURNING id::text
`, item.name+"-"+suffix+"@example.invalid", item.name).Scan(item.dst); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := svc.SetNewGrantsEnabled(ctx, true, adminID, "legacy idempotency test"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = svc.SetNewGrantsEnabled(context.Background(), false, adminID, "cleanup")
	})

	adjKey := "leg-adj-" + suffix
	adj1, err := svc.RecordAdjustment(ctx, rewardsapp.AdjustmentInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID,
		Currency: rewards.CurrencyAP, SignedDelta: 60, FundingSource: rewards.FundingPlatform,
		IdempotencyKey: adjKey, Reason: "manual credit", ActorUserID: adminID,
	})
	if err != nil {
		t.Fatalf("RecordAdjustment: %v", err)
	}
	// Exact retry deduplicates; mismatched delta/reason or cross-op reserve fails
	adjRetry, err := svc.RecordAdjustment(ctx, rewardsapp.AdjustmentInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID,
		Currency: rewards.CurrencyAP, SignedDelta: 60, FundingSource: rewards.FundingPlatform,
		IdempotencyKey: adjKey, Reason: "manual credit", ActorUserID: adminID,
	})
	if err != nil || adjRetry.ID != adj1.ID {
		t.Fatalf("RecordAdjustment retry failed: %+v err=%v", adjRetry, err)
	}
	if _, err := svc.RecordAdjustment(ctx, rewardsapp.AdjustmentInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID,
		Currency: rewards.CurrencyAP, SignedDelta: 90, FundingSource: rewards.FundingPlatform,
		IdempotencyKey: adjKey, Reason: "manual credit", ActorUserID: adminID,
	}); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch on mismatched adjustment delta, got %v", err)
	}
	if _, err := svc.ReserveSpend(ctx, rewardsapp.ReserveSpendInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID, APAmount: 10,
		TargetKind: "order", TargetID: "ord-leg-" + suffix,
		IdempotencyKey: adjKey, Reason: "cross-op", ActorUserID: studentID,
	}); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch on cross-op reserve using adjustment key, got %v", err)
	}

	// Legacy adjustment identity includes actor and funding even without the original hash.
	if _, err := db.Exec(ctx, `UPDATE reward_idempotency_keys SET request_hash='legacy:adjustment:' || resource_id WHERE idempotency_key=$1`, adjKey); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.RecordAdjustment(ctx, rewardsapp.AdjustmentInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID,
		Currency: rewards.CurrencyAP, SignedDelta: 60, FundingSource: rewards.FundingEducation,
		IdempotencyKey: adjKey, Reason: "manual credit", ActorUserID: adminID,
	}); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected legacy funding mismatch, got %v", err)
	}
	if _, err := svc.RecordAdjustment(ctx, rewardsapp.AdjustmentInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID,
		Currency: rewards.CurrencyAP, SignedDelta: 60, FundingSource: rewards.FundingPlatform,
		IdempotencyKey: adjKey, Reason: "manual credit", ActorUserID: studentID,
	}); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected legacy actor mismatch, got %v", err)
	}

	// Simulate pre-000086 legacy reversal entry (legacy: prefix in registry)
	revKey := "leg-rev-" + suffix
	if _, err := svc.ReverseEntry(ctx, adj1.ID, revKey, "legacy reason", adminID); err != nil {
		t.Fatalf("ReverseEntry: %v", err)
	}
	if _, err := db.Exec(ctx, `UPDATE reward_idempotency_keys SET request_hash = 'legacy:reversal:' || resource_id WHERE idempotency_key = $1`, revKey); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.ReverseEntry(ctx, adj1.ID, revKey, "legacy reason", adminID); err != nil {
		t.Fatalf("expected matching legacy ReverseEntry retry to succeed, got %v", err)
	}
	if _, err := svc.ReverseEntry(ctx, adj1.ID, revKey, "tampered reason", adminID); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch on legacy reversal tampered reason, got %v", err)
	}
	if _, err := svc.ReserveSpend(ctx, rewardsapp.ReserveSpendInput{
		SubjectType: rewards.SubjectUser, SubjectID: studentID, APAmount: 10,
		TargetKind: "order", TargetID: "ord-leg2-" + suffix,
		IdempotencyKey: revKey, Reason: "cross-op", ActorUserID: studentID,
	}); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch on cross-op using legacy reversal key, got %v", err)
	}
}
