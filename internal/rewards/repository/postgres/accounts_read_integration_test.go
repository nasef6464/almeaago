package postgres

import (
	"context"
	"fmt"
	"testing"
	"time"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

// Repeated summary/achievement reads must reuse the account created on first
// read without creating duplicates or mutating the row (read path is a plain
// SELECT; creation happens only when the account is missing).
func TestRewardsReadsReuseAccountWithoutDuplicates(t *testing.T) {
	db := openRewardsTestDB(t)
	ctx := context.Background()
	repo := New(db, auditStub{})

	suffix := fmt.Sprint(time.Now().UnixNano())
	var studentID string
	if err := db.QueryRow(ctx, `
INSERT INTO users(email, name, password_hash)
VALUES($1, 'rw-read', 'not-a-login')
RETURNING id::text
`, "rw-read-"+suffix+"@example.invalid").Scan(&studentID); err != nil {
		t.Fatalf("insert user: %v", err)
	}

	first, err := repo.GetAccountSummary(ctx, rewards.SubjectUser, studentID, 10)
	if err != nil {
		t.Fatalf("first GetAccountSummary: %v", err)
	}
	if first.Account.ID == "" {
		t.Fatal("first read must create the account")
	}
	second, err := repo.GetAccountSummary(ctx, rewards.SubjectUser, studentID, 10)
	if err != nil {
		t.Fatalf("second GetAccountSummary: %v", err)
	}
	if second.Account.ID != first.Account.ID || !second.Account.UpdatedAt.Equal(first.Account.UpdatedAt) {
		t.Fatalf("repeated read changed account: first=%+v second=%+v", first.Account, second.Account)
	}
	if _, err := repo.ListAchievements(ctx, studentID); err != nil {
		t.Fatalf("ListAchievements: %v", err)
	}
	var accounts int
	if err := db.QueryRow(ctx, `SELECT count(*) FROM reward_accounts WHERE user_id=$1::uuid`, studentID).Scan(&accounts); err != nil {
		t.Fatalf("count accounts: %v", err)
	}
	if accounts != 1 {
		t.Fatalf("expected exactly 1 account after repeated reads, got %d", accounts)
	}
}
