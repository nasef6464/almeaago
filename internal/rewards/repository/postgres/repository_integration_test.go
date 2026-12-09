package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewardsapp "github.com/nasef6464/almeaago/internal/rewards/application"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

type auditStub struct{}

func (auditStub) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error { return nil }

func identityUserForTest(id string) identity.User { return identity.User{ID: id} }

func openRewardsTestDB(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("REWARDS_TEST_DATABASE_URL")
	if url == "" {
		url = os.Getenv("DATABASE_URL")
	}
	if url == "" {
		t.Skip("REWARDS_TEST_DATABASE_URL / DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatalf("pgxpool.New: %v", err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func TestRewardsLedgerIdempotencyConcurrencyBudgetAndReversal(t *testing.T) {
	db := openRewardsTestDB(t)
	ctx := context.Background()
	repo := New(db, auditStub{})
	svc := rewardsapp.NewService(repo)
	if _, err := svc.SetNewGrantsEnabled(ctx, true, "", "integration test setup"); err != nil {
		t.Fatalf("enable grants for test: %v", err)
	}

	suffix := fmt.Sprint(time.Now().UnixNano())
	var adminID, studentID, otherStudentID string
	for _, item := range []struct {
		dst  *string
		name string
	}{
		{&adminID, "rw-admin"},
		{&studentID, "rw-student"},
		{&otherStudentID, "rw-other"},
	} {
		if err := db.QueryRow(ctx, `
INSERT INTO users(email, name, password_hash)
VALUES($1, $2, 'not-a-login')
RETURNING id::text
`, item.name+"-"+suffix+"@example.invalid", item.name).Scan(item.dst); err != nil {
			t.Fatalf("insert user %s: %v", item.name, err)
		}
	}

	// 1. Create active campaign with 100 AP budget cap + rule granting 20 XP & 40 AP
	camp, budget, err := svc.CreateCampaignWithBudget(ctx, rewardsapp.CreateCampaignInput{
		Code:          "RW-CAMP-" + suffix,
		Title:         "حملة اختبار RW1",
		ScopeType:     "platform",
		Status:        rewards.CampaignActive,
		FundingSource: rewards.FundingPlatform,
		APCap:         100,
		ActorUserID:   adminID,
	})
	if err != nil {
		t.Fatalf("CreateCampaignWithBudget: %v", err)
	}
	rule, err := svc.CreateRule(ctx, rewardsapp.CreateRuleInput{
		Code:        "rw-skill-mastery-" + suffix,
		Version:     1,
		CampaignID:  camp.ID,
		EventType:   "SkillMasteryChanged",
		XPAmount:    20,
		APAmount:    40,
		Status:      rewards.RuleActive,
		ActorUserID: adminID,
	})
	if err != nil {
		t.Fatalf("CreateRule: %v", err)
	}

	// 2. Same event twice grants exactly once (idempotency)
	g1, err := svc.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      studentID,
		RuleCode:       rule.Code,
		BudgetID:       budget.ID,
		SourceEvent:    "SkillMasteryChanged",
		SourceEventID:  "ev-1-" + suffix,
		IdempotencyKey: "idem-grant-1-" + suffix,
		Reason:         "إتقان مهارة",
	})
	if err != nil {
		t.Fatalf("RecordEventGrant #1: %v", err)
	}
	if g1.Deduplicated || g1.Account.XPBalance != 20 || g1.Account.APAvailable != 40 {
		t.Fatalf("unexpected grant #1 result: %+v", g1)
	}
	g1Dup, err := svc.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      studentID,
		RuleCode:       rule.Code,
		BudgetID:       budget.ID,
		SourceEvent:    "SkillMasteryChanged",
		SourceEventID:  "ev-1-" + suffix,
		IdempotencyKey: "idem-grant-1-" + suffix,
		Reason:         "إتقان مهارة",
	})
	if err != nil {
		t.Fatalf("RecordEventGrant duplicate: %v", err)
	}
	if !g1Dup.Deduplicated || g1Dup.Account.APAvailable != 40 {
		t.Fatalf("expected deduplicated grant with 40 AP, got %+v", g1Dup)
	}

	// 3. Grant second 40 AP (total 80 AP spent from 100 AP budget); 3rd 40 AP must hit ErrBudgetExhausted
	g2, err := svc.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      studentID,
		RuleCode:       rule.Code,
		BudgetID:       budget.ID,
		SourceEvent:    "SkillMasteryChanged",
		SourceEventID:  "ev-2-" + suffix,
		IdempotencyKey: "idem-grant-2-" + suffix,
	})
	if err != nil || g2.Account.APAvailable != 80 {
		t.Fatalf("RecordEventGrant #2 failed: err=%v res=%+v", err, g2)
	}
	if _, err := svc.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      otherStudentID,
		RuleCode:       rule.Code,
		BudgetID:       budget.ID,
		SourceEvent:    "SkillMasteryChanged",
		SourceEventID:  "ev-3-" + suffix,
		IdempotencyKey: "idem-grant-3-" + suffix,
	}); !errors.Is(err, rewards.ErrBudgetExhausted) {
		t.Fatalf("expected ErrBudgetExhausted on 3rd 40 AP grant against 100 cap, got %v", err)
	}

	// 4. Concurrent ReserveSpend: 8 goroutines each trying to reserve 30 AP from 80 AP balance -> max 2 succeed!
	var succeeded atomic.Int32
	var wg sync.WaitGroup
	var reservedIDs sync.Map
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			res, rErr := svc.ReserveSpend(ctx, rewardsapp.ReserveSpendInput{
				SubjectType:    rewards.SubjectUser,
				SubjectID:      studentID,
				APAmount:       30,
				TargetKind:     "course",
				TargetID:       fmt.Sprintf("course-%d", idx),
				IdempotencyKey: fmt.Sprintf("idem-spend-%s-%d", suffix, idx),
			})
			if rErr == nil {
				succeeded.Add(1)
				reservedIDs.Store(res.Redemption.ID, true)
			} else if !errors.Is(rErr, rewards.ErrInsufficientBalance) {
				t.Errorf("unexpected ReserveSpend error: %v", rErr)
			}
		}(i)
	}
	wg.Wait()
	if succeeded.Load() != 2 {
		t.Fatalf("expected exactly 2 concurrent 30 AP reservations to succeed out of 80 AP, got %d", succeeded.Load())
	}

	// 5. Confirm one redemption and release the other (simulating failed fulfillment returning AP)
	var ids []string
	reservedIDs.Range(func(k, _ any) bool {
		ids = append(ids, k.(string))
		return true
	})
	if _, err := svc.ConfirmRedemption(ctx, ids[0], "confirm-"+suffix, adminID); err != nil {
		t.Fatalf("ConfirmRedemption: %v", err)
	}
	if _, err := svc.ReleaseRedemption(ctx, ids[1], "release-"+suffix, "grant failed", adminID); err != nil {
		t.Fatalf("ReleaseRedemption: %v", err)
	}
	// Balance should now be 80 - 30 = 50 available, 0 reserved, 30 spent.

	// 6. Reverse the second AP grant (40 AP) -> leaves 10 AP available; double reversal must fail with ErrAlreadyReversed
	var apEntryID string
	for _, e := range g2.Entries {
		if e.Currency == rewards.CurrencyAP {
			apEntryID = e.ID
		}
	}
	if _, err := svc.ReverseEntry(ctx, apEntryID, "rev-1-"+suffix, "refund confirmed", adminID); err != nil {
		t.Fatalf("ReverseEntry #1: %v", err)
	}
	if _, err := svc.ReverseEntry(ctx, apEntryID, "rev-2-"+suffix, "duplicate refund", adminID); !errors.Is(err, rewards.ErrAlreadyReversed) {
		t.Fatalf("expected ErrAlreadyReversed on duplicate reversal, got %v", err)
	}

	// 7. Append-only immutability trigger must reject UPDATE/DELETE on reward_ledger_entries
	if _, err := db.Exec(ctx, `UPDATE reward_ledger_entries SET amount = 999 WHERE id = $1::uuid`, apEntryID); err == nil {
		t.Fatal("expected UPDATE on reward_ledger_entries to fail due to append-only trigger")
	}

	// 8. ReconcileAccount must report 100% consistency between cached account balances and append-only ledger sum
	rep, err := svc.ReconcileAccount(ctx, g1.Account.ID)
	if err != nil {
		t.Fatalf("ReconcileAccount: %v", err)
	}
	if !rep.Consistent || rep.AccountXPCached != 40 || rep.LedgerXPSum != 40 || rep.AccountAPNet != 10 || rep.LedgerAPSum != 10 {
		t.Fatalf("unexpected reconciliation report: %+v", rep)
	}
}

func TestEducationalEventsAndAchievementsUnlock(t *testing.T) {
	db := openRewardsTestDB(t)
	ctx := context.Background()
	repo := New(db, auditStub{})
	svc := rewardsapp.NewService(repo)
	if _, err := svc.SetNewGrantsEnabled(ctx, true, "", "rw2 integration test setup"); err != nil {
		t.Fatalf("enable grants for test: %v", err)
	}

	suffix := fmt.Sprint(time.Now().UnixNano())
	var studentID string
	if err := db.QueryRow(ctx, `
INSERT INTO users(email, name, password_hash)
VALUES($1, 'rw2-student', 'not-a-login')
RETURNING id::text
`, "rw2-"+suffix+"@example.invalid").Scan(&studentID); err != nil {
		t.Fatalf("insert student: %v", err)
	}

	// 1. Sub-90% attempt finalized grants nothing (separation of grade vs XP)
	lowPct := 75
	resLow, err := svc.ProcessVerifiedEducationalEvent(ctx, rewards.EducationalEventInput{
		UserID:      studentID,
		EventType:   "AttemptFinalized",
		EventID:     "att-low-" + suffix,
		AccuracyPct: &lowPct,
	})
	if err != nil {
		t.Fatalf("ProcessVerifiedEducationalEvent low: %v", err)
	}
	if len(resLow.Entries) != 0 {
		t.Fatalf("expected 0 entries for <90%% attempt, got %d", len(resLow.Entries))
	}

	// 2. LessonQualified grants 20 XP (0 AP) and unlocks first_milestone badge
	resLesson, err := svc.ProcessVerifiedEducationalEvent(ctx, rewards.EducationalEventInput{
		UserID:    studentID,
		EventType: "LessonQualified",
		EventID:   "lesson-1-" + suffix,
	})
	if err != nil {
		t.Fatalf("ProcessVerifiedEducationalEvent lesson: %v", err)
	}
	if resLesson.Account.XPBalance != 20 || resLesson.Account.APAvailable != 0 {
		t.Fatalf("expected 20 XP and 0 AP, got %+v", resLesson.Account)
	}

	// 3. Duplicate LessonQualified event is deduplicated
	resDup, err := svc.ProcessVerifiedEducationalEvent(ctx, rewards.EducationalEventInput{
		UserID:    studentID,
		EventType: "LessonQualified",
		EventID:   "lesson-1-" + suffix,
	})
	if err != nil || !resDup.Deduplicated || resDup.Account.XPBalance != 20 {
		t.Fatalf("expected deduplicated lesson event at 20 XP, err=%v res=%+v", err, resDup)
	}

	// 4. SkillMasteryChanged grants 100 XP (total 120 XP) and unlocks skill_mastery_badge
	resSkill, err := svc.ProcessVerifiedEducationalEvent(ctx, rewards.EducationalEventInput{
		UserID:         studentID,
		EventType:      "SkillMasteryChanged",
		EventID:        "skill-1-" + suffix,
		PreviousStatus: "developing",
		NewStatus:      "mastered",
	})
	if err != nil || resSkill.Account.XPBalance != 120 || resSkill.Account.APAvailable != 0 {
		t.Fatalf("expected 120 XP / 0 AP after skill mastery, err=%v res=%+v", err, resSkill)
	}

	// 5. Verify achievements list shows first_milestone & skill_mastery_badge unlocked, xp_silver locked
	items, err := repo.ListAchievements(ctx, studentID)
	if err != nil {
		t.Fatalf("ListAchievements: %v", err)
	}
	unlocked := map[string]bool{}
	for _, it := range items {
		unlocked[it.Code] = it.Unlocked
	}
	if !unlocked["first_milestone"] || !unlocked["skill_mastery_badge"] || unlocked["xp_silver"] {
		t.Fatalf("unexpected unlocked achievement map: %+v", unlocked)
	}

	// 6. Atomic transaction proof: if achievement insert fails inside tx, XP grant rolls back cleanly (no partial commit)
	if _, err := db.Exec(ctx, `
INSERT INTO reward_achievement_definitions (code, title, description, badge_icon, rule_code, min_xp, sort_order, status)
VALUES ($1, 'اختبار تراجع ذري', '', '🧪', 'attempt_finalized_90', 0, 99, 'active')
ON CONFLICT (code) DO NOTHING;
`, "test-attempt-90-"+suffix); err != nil {
		t.Fatalf("insert test achievement def: %v", err)
	}
	if _, err := db.Exec(ctx, `
CREATE OR REPLACE FUNCTION test_fail_student_achievement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.source_event_id = 'fail-ach-' || '' THEN
    RAISE EXCEPTION 'simulated achievement persistence failure';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_test_fail_student_achievement ON reward_student_achievements;
CREATE TRIGGER trg_test_fail_student_achievement
  BEFORE INSERT ON reward_student_achievements
  FOR EACH ROW EXECUTE FUNCTION test_fail_student_achievement();
`); err != nil {
		t.Fatalf("create failure trigger: %v", err)
	}
	t.Cleanup(func() {
		_, _ = db.Exec(context.Background(), `DROP TRIGGER IF EXISTS trg_test_fail_student_achievement ON reward_student_achievements; DROP FUNCTION IF EXISTS test_fail_student_achievement(); DELETE FROM reward_achievement_definitions WHERE code = $1;`, "test-attempt-90-"+suffix)
	})

	pct95 := 95
	if _, err := svc.ProcessVerifiedEducationalEvent(ctx, rewards.EducationalEventInput{
		UserID:      studentID,
		EventType:   "AttemptFinalized",
		EventID:     "fail-ach-",
		AccuracyPct: &pct95,
	}); err == nil {
		t.Fatal("expected error when achievement unlock fails inside grant transaction")
	}
	sumAfterRollback, err := svc.GetMyAccountSummary(ctx, identityUserForTest(studentID), 20)
	if err != nil {
		t.Fatalf("GetMyAccountSummary after rollback: %v", err)
	}
	if sumAfterRollback.Account.XPBalance != 120 {
		t.Fatalf("expected XPBalance to remain 120 after atomic rollback, got %d", sumAfterRollback.Account.XPBalance)
	}
}

func TestRewardsKillSwitchRestartIdempotencyBindingSchoolIsolation(t *testing.T) {
	db := openRewardsTestDB(t)
	ctx := context.Background()
	svcInstanceA := rewardsapp.NewService(New(db, auditStub{}))
	svcInstanceB := rewardsapp.NewService(New(db, auditStub{}))
	if _, err := svcInstanceA.SetNewGrantsEnabled(ctx, true, "", "rw1 hardening test setup"); err != nil {
		t.Fatalf("enable grants for test: %v", err)
	}

	suffix := fmt.Sprint(time.Now().UnixNano())
	var adminID, studentA, studentB, schoolA, schoolB string
	for _, item := range []struct {
		dst  *string
		name string
	}{
		{&adminID, "rw1-h-admin"},
		{&studentA, "rw1-h-sta"},
		{&studentB, "rw1-h-stb"},
	} {
		if err := db.QueryRow(ctx, `
INSERT INTO users(email, name, password_hash)
VALUES($1, $2, 'not-a-login')
RETURNING id::text
`, item.name+"-"+suffix+"@example.invalid", item.name).Scan(item.dst); err != nil {
			t.Fatalf("insert user %s: %v", item.name, err)
		}
	}
	if err := db.QueryRow(ctx, `INSERT INTO schools(code, name) VALUES($1, 'School A') RETURNING id::text`, "SA-"+suffix).Scan(&schoolA); err != nil {
		t.Fatalf("insert schoolA: %v", err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO schools(code, name) VALUES($1, 'School B') RETURNING id::text`, "SB-"+suffix).Scan(&schoolB); err != nil {
		t.Fatalf("insert schoolB: %v", err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO school_memberships(school_id, user_id, role, status) VALUES($1::uuid, $2::uuid, 'student', 'active'), ($3::uuid, $4::uuid, 'student', 'active')`, schoolA, studentA, schoolB, studentB); err != nil {
		t.Fatalf("insert memberships: %v", err)
	}

	campA, budgetA, err := svcInstanceA.CreateCampaignWithBudget(ctx, rewardsapp.CreateCampaignInput{
		Code:          "RW1-SA-" + suffix,
		Title:         "حملة مدرسة أ",
		ScopeType:     "school",
		SchoolID:      schoolA,
		Status:        rewards.CampaignActive,
		FundingSource: rewards.FundingSchool,
		APCap:         200,
		ActorUserID:   adminID,
	})
	if err != nil {
		t.Fatalf("CreateCampaignWithBudget schoolA: %v", err)
	}
	ruleA, err := svcInstanceA.CreateRule(ctx, rewardsapp.CreateRuleInput{
		Code:        "rw1-school-a-" + suffix,
		Version:     1,
		CampaignID:  campA.ID,
		EventType:   "LessonQualified",
		XPAmount:    25,
		APAmount:    50,
		Status:      rewards.RuleActive,
		ActorUserID: adminID,
	})
	if err != nil {
		t.Fatalf("CreateRule schoolA: %v", err)
	}

	// 1. Cross-school isolation: studentB (in schoolB) must NOT be able to draw from schoolA campaign/budget
	if _, err := svcInstanceA.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      studentB,
		RuleCode:       ruleA.Code,
		BudgetID:       budgetA.ID,
		SourceEvent:    "LessonQualified",
		SourceEventID:  "ev-cross-" + suffix,
		IdempotencyKey: "idem-cross-" + suffix,
	}); !errors.Is(err, rewards.ErrConflict) {
		t.Fatalf("expected ErrConflict for cross-school grant, got %v", err)
	}

	// 2. Concurrent same-key grant race (8 goroutines with identical key for studentA -> 0 errors, 1 grant, 7 deduplicated)
	var wg sync.WaitGroup
	var errCount atomic.Int32
	var freshCount atomic.Int32
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			res, gErr := svcInstanceA.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
				SubjectType:    rewards.SubjectUser,
				SubjectID:      studentA,
				RuleCode:       ruleA.Code,
				BudgetID:       budgetA.ID,
				SourceEvent:    "LessonQualified",
				SourceEventID:  "ev-race-" + suffix,
				IdempotencyKey: "idem-same-key-" + suffix,
			})
			if gErr != nil {
				errCount.Add(1)
				return
			}
			if !res.Deduplicated {
				freshCount.Add(1)
			}
		}()
	}
	wg.Wait()
	if errCount.Load() != 0 || freshCount.Load() != 1 {
		t.Fatalf("concurrent same-key race failed: errors=%d fresh=%d", errCount.Load(), freshCount.Load())
	}

	// 3. Reusing the same idempotency_key for another account or different event must return ErrIdempotencyMismatch
	if _, err := svcInstanceA.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      studentB,
		RuleCode:       ruleA.Code,
		BudgetID:       budgetA.ID,
		SourceEvent:    "LessonQualified",
		SourceEventID:  "ev-race-" + suffix,
		IdempotencyKey: "idem-same-key-" + suffix,
	}); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch on cross-account key reuse, got %v", err)
	}
	if _, err := svcInstanceA.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      studentA,
		RuleCode:       ruleA.Code,
		BudgetID:       budgetA.ID,
		SourceEvent:    "LessonQualified",
		SourceEventID:  "ev-tampered-" + suffix,
		IdempotencyKey: "idem-same-key-" + suffix,
	}); !errors.Is(err, rewards.ErrIdempotencyMismatch) {
		t.Fatalf("expected ErrIdempotencyMismatch on payload tampering, got %v", err)
	}

	// 4. Persistent Kill Switch across separate Service instances (simulating restart/multi-replica)
	t.Cleanup(func() {
		_, _ = svcInstanceA.SetNewGrantsEnabled(context.Background(), true, adminID, "cleanup")
	})
	if _, err := svcInstanceA.SetNewGrantsEnabled(ctx, false, adminID, "emergency pause test"); err != nil {
		t.Fatalf("SetNewGrantsEnabled(false): %v", err)
	}
	if _, err := svcInstanceB.RecordEventGrant(ctx, rewardsapp.GrantEventInput{
		SubjectType:    rewards.SubjectUser,
		SubjectID:      studentA,
		RuleCode:       ruleA.Code,
		BudgetID:       budgetA.ID,
		SourceEvent:    "LessonQualified",
		SourceEventID:  "ev-after-ks-" + suffix,
		IdempotencyKey: "idem-after-ks-" + suffix,
	}); !errors.Is(err, rewards.ErrKillSwitchActive) {
		t.Fatalf("expected instance B to reject grant with ErrKillSwitchActive, got %v", err)
	}
	if _, err := svcInstanceB.GetMyAccountSummary(ctx, identityUserForTest(studentA), 10); err != nil {
		t.Fatalf("expected instance B reads to continue working during kill switch, got %v", err)
	}
	if _, err := svcInstanceA.SetNewGrantsEnabled(ctx, true, adminID, "resume test"); err != nil {
		t.Fatalf("SetNewGrantsEnabled(true): %v", err)
	}

	// 5. Full Budget & Account Reconciliation
	budgetRep, err := svcInstanceB.ReconcileBudget(ctx, budgetA.ID)
	if err != nil {
		t.Fatalf("ReconcileBudget: %v", err)
	}
	if !budgetRep.Consistent || !budgetRep.WithinCap || budgetRep.BudgetAPSpent != 50 || budgetRep.LedgerGrantedAP != 50 {
		t.Fatalf("unexpected budget reconciliation: %+v", budgetRep)
	}
}
