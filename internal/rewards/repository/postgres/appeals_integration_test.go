package postgres

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

type rejectedRewardAudit struct{ err error }

func (a rejectedRewardAudit) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error {
	return a.err
}

func TestAppealAuditRollbackAndOwnership(t *testing.T) {
	db := openRewardsTestDB(t)
	ctx := context.Background()
	suffix := fmt.Sprint(time.Now().UnixNano())
	var owner, reviewer, entry string
	err := db.QueryRow(ctx, `
 WITH student AS (
 INSERT INTO users(email,name,password_hash) VALUES ($1,'Test student','no-login') RETURNING id
 ), staff AS (
 INSERT INTO users(email,name,password_hash) VALUES ($2,'Test reviewer','no-login') RETURNING id
 ), acct AS (
 INSERT INTO reward_accounts(subject_type,user_id,xp_balance)
 SELECT 'user',id,1 FROM student RETURNING id
 ), historical AS (
 INSERT INTO reward_ledger_entries(account_id,currency,entry_type,amount,signed_delta,source_event_type,source_event_id,idempotency_key)
 SELECT id,'xp','adjustment',1,1,'fixture',$3,$3 FROM acct RETURNING id
 )
 SELECT student.id::text,staff.id::text,historical.id::text FROM student,staff,historical`,
		"owner"+suffix+"@example.invalid", "staff"+suffix+"@example.invalid", "appeal-"+suffix).Scan(&owner, &reviewer, &entry)
	if err != nil {
		t.Fatal(err)
	}
	failed := errors.New("audit rejected")
	unavailable := New(db, rejectedRewardAudit{failed})
	repo := New(db, auditStub{})
	if err := unavailable.SubmitAppeal(ctx, owner, entry, "check"); !errors.Is(err, failed) {
		t.Fatalf("submit: %v", err)
	}
	if err := repo.SubmitAppeal(ctx, reviewer, entry, "other"); !errors.Is(err, rewards.ErrNotFound) {
		t.Fatalf("wrong owner: %v", err)
	}
	if err := repo.SubmitAppeal(ctx, owner, entry, "check"); err != nil {
		t.Fatal(err)
	}
	items, err := repo.ListAppeals(ctx, owner, "", false)
	if err != nil || len(items) != 1 {
		t.Fatalf("appeal not persisted: %v", err)
	}
	id := items[0].ID
	if err := repo.ReplyAppeal(ctx, owner, id, "self"); !errors.Is(err, rewards.ErrNotFound) {
		t.Fatalf("self-review: %v", err)
	}
	if err := unavailable.ReplyAppeal(ctx, reviewer, id, "check"); !errors.Is(err, failed) {
		t.Fatalf("reply: %v", err)
	}
	if err := repo.ReplyAppeal(ctx, reviewer, id, "reviewed"); err != nil {
		t.Fatal(err)
	}
	items, err = repo.ListAppeals(ctx, owner, id, false)
	if err != nil || len(items) != 0 {
		t.Fatalf("cursor repeated appeal: %v", err)
	}
}
