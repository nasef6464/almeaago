package postgres

import (
	"context"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	communication "github.com/nasef6464/almeaago/internal/communication/domain"
)

func TestNotificationQueueConcurrencyAndMonotonicStatePostgres(t *testing.T) {
	dsn := os.Getenv("RELIABILITY_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("RELIABILITY_TEST_DATABASE_URL not set")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" && cfg.ConnConfig.Host != "::1" {
		t.Fatal("loopback database required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	suffix := fmt.Sprint(time.Now().UnixNano())
	var campaignID string
	if err := db.QueryRow(ctx, `
		INSERT INTO notification_campaigns(title,body,channels)
		VALUES($1,'body',ARRAY['email'])
		RETURNING id::text
	`, "rel-queue-"+suffix).Scan(&campaignID); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cleanCancel()
		_, _ = db.Exec(cleanCtx, `DELETE FROM notification_deliveries WHERE campaign_id=$1::uuid`, campaignID)
		_, _ = db.Exec(cleanCtx, `DELETE FROM notification_campaigns WHERE id=$1::uuid`, campaignID)
	})

	const total = 12
	ids := make([]string, 0, total)
	for i := 0; i < total; i++ {
		var id string
		if err := db.QueryRow(ctx, `
			INSERT INTO notification_deliveries(
				campaign_id,template_key,channel,status,title,subject,body,recipient_email,next_attempt_at
			) VALUES($1::uuid,'test','email','pending','title','subj','body',$2,now())
			RETURNING id::text
		`, campaignID, fmt.Sprintf("user-%d-%s@example.invalid", i, suffix)).Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}

	repo := New(db)

	// 1. Concurrent ClaimPending must never hand out the same delivery twice.
	const workers = 4
	claimedCh := make(chan []communication.Delivery, workers)
	errCh := make(chan error, workers)
	var wg sync.WaitGroup
	start := make(chan struct{})
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			items, claimErr := repo.ClaimPending(ctx, 5, 5*time.Minute)
			if claimErr != nil {
				errCh <- claimErr
				return
			}
			claimedCh <- items
		}()
	}
	close(start)
	wg.Wait()
	close(claimedCh)
	close(errCh)
	for claimErr := range errCh {
		t.Fatalf("concurrent ClaimPending error: %v", claimErr)
	}
	seen := map[string]int{}
	for batch := range claimedCh {
		for _, item := range batch {
			if item.CampaignID != campaignID {
				continue
			}
			seen[item.ID]++
		}
	}
	if len(seen) != total {
		t.Fatalf("expected all %d deliveries claimed across workers, got %d", total, len(seen))
	}
	for id, count := range seen {
		if count != 1 {
			t.Fatalf("delivery %s claimed %d times concurrently (want 1)", id, count)
		}
	}

	// 2. Sent delivery must never regress to retrying/failed on a late stale callback.
	now := time.Now().UTC()
	sentID := ids[0]
	if err := repo.CompleteAttempt(ctx, sentID, true, communication.DeliveryAttemptResult{Provider: "stub", ProviderMessageID: "m-1"}, now); err != nil {
		t.Fatalf("CompleteAttempt(sent): %v", err)
	}
	if err := repo.CompleteAttempt(ctx, sentID, false, communication.DeliveryAttemptResult{Provider: "stub", FailureReason: "late timeout"}, now.Add(time.Second)); err != nil {
		t.Fatalf("CompleteAttempt(late failure on sent): %v", err)
	}
	var status string
	var retryCount int
	if err := db.QueryRow(ctx, `SELECT status, retry_count FROM notification_deliveries WHERE id=$1::uuid`, sentID).Scan(&status, &retryCount); err != nil {
		t.Fatal(err)
	}
	if status != "sent" || retryCount != 0 {
		t.Fatalf("sent delivery regressed: status=%s retry_count=%d (want sent/0)", status, retryCount)
	}

	// 3. ReleaseClaims must immediately make unstarted items claimable again without touching sent rows.
	releaseID := ids[1]
	if err := repo.ReleaseClaims(ctx, []string{sentID, releaseID}); err != nil {
		t.Fatalf("ReleaseClaims: %v", err)
	}
	if err := db.QueryRow(ctx, `SELECT status FROM notification_deliveries WHERE id=$1::uuid`, sentID).Scan(&status); err != nil {
		t.Fatal(err)
	}
	if status != "sent" {
		t.Fatalf("ReleaseClaims modified sent delivery status=%s", status)
	}
	reclaimed, err := repo.ClaimPending(ctx, 20, 5*time.Minute)
	if err != nil {
		t.Fatalf("reclaim after release: %v", err)
	}
	foundReleased := false
	for _, item := range reclaimed {
		if item.ID == releaseID {
			foundReleased = true
		}
		if item.ID == sentID {
			t.Fatal("sent delivery must never be re-claimed")
		}
	}
	if !foundReleased {
		t.Fatalf("released delivery %s was not immediately claimable", releaseID)
	}
}
