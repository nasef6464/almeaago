package postgres

import (
	"context"
	"strings"

	"github.com/jackc/pgx/v5"

	commerce "github.com/nasef6464/almeaago/internal/commerce/domain"
)

// Direct products/package items are admitted by the application catalog only
// for published courses. Recheck that contract under course locks, before any
// product/package lock. Canonical course-offer upsert intentionally supports
// drafts and already locks the course and verifies its optional revision.
func lockEligibleCourseTargetsTx(ctx context.Context, tx pgx.Tx, w commerce.ProductWrite) error {
	ids := make(map[string]struct{})
	if w.ProductType == commerce.ProductCourse {
		ids[strings.ToLower(w.CourseID)] = struct{}{}
	}
	if w.Package != nil {
		for _, item := range w.Package.Items {
			if item.ScopeType == commerce.ScopeCourse {
				ids[strings.ToLower(item.CourseID)] = struct{}{}
			}
		}
	}
	if len(ids) == 0 {
		return nil
	}
	courseIDs := make([]string, 0, len(ids))
	for id := range ids {
		courseIDs = append(courseIDs, id)
	}
	// A package may target several courses. The database orders locks on the
	// immutable UUID key so concurrent package edits agree on lock order.
	rows, err := tx.Query(ctx, `SELECT id::text,workflow_status='approved' AND is_published AND is_visible FROM courses WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE`, courseIDs)
	if err != nil {
		return mapError(err)
	}
	defer rows.Close()
	count := 0
	for rows.Next() {
		var id string
		var eligible bool
		if err := rows.Scan(&id, &eligible); err != nil {
			return mapError(err)
		}
		if !eligible {
			return commerce.ErrConflict
		}
		count++
	}
	if err := rows.Err(); err != nil {
		return mapError(err)
	}
	if count != len(ids) {
		return commerce.ErrConflict
	}
	return nil
}
