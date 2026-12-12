package postgres

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// Regression: page structs built without initializing Items serialized an
// empty page as "items":null, which crashed frontend list rendering (e.g.
// the sessions/barcode view for an assessment with zero sessions). Every
// list page in this package must serialize an empty result as [].
//
// Read-only: all queries filter on random UUIDs and return zero rows.
func TestEmptyAssessmentPagesSerializeItemsAsArrayPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_ATTEMPT_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("ASSESSMENT_ATTEMPT_TEST_DATABASE_URL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	repo := New(db, nil)

	const missing = "00000000-0000-4000-8000-00000000dead"
	admin := []identity.Role{identity.RoleAdmin}

	pages := map[string]func() (any, error){
		"sessions": func() (any, error) {
			return repo.ListSessions(ctx, missing, missing, admin, 1, 20)
		},
		"assignments": func() (any, error) {
			return repo.ListAssignments(ctx, missing, admin, missing, 1, 20)
		},
		"placements": func() (any, error) {
			return repo.ListPlacements(ctx, missing, 1, 20)
		},
		"staffPlacements": func() (any, error) {
			return repo.ListStaffTopicPlacements(ctx, assessment.StaffPlacementQuery{
				Slot: assessment.PlacementTests, TopicID: missing, IsAdmin: true, Page: 1, Limit: 20,
			})
		},
		"learnerPlacements": func() (any, error) {
			return repo.ListLearnerPlacements(ctx, missing, assessment.LearnerPlacementQuery{
				Slot: assessment.PlacementTests, PathID: missing, SubjectID: missing, Page: 1, Limit: 20,
			})
		},
		"results": func() (any, error) {
			return repo.ListResults(ctx, missing, 1, 20)
		},
		"parentResults": func() (any, error) {
			return repo.ParentStudentResults(ctx, missing, 1, 20)
		},
	}
	for name, fetch := range pages {
		page, err := fetch()
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		raw, err := json.Marshal(page)
		if err != nil {
			t.Fatalf("%s: marshal: %v", name, err)
		}
		if !strings.Contains(string(raw), `"items":[]`) {
			t.Errorf("%s: empty page JSON = %s, want \"items\":[]", name, raw)
		}
	}
}
