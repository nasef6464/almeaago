package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (r *Repository) ChangeMatchingCollectionMembers(ctx context.Context, actor, collectionID string, q question.ListQuery, add bool, token *string) (_ question.CollectionFilterResult, err error) {
	// The fingerprint is an optimistic stale-preview check, not a credential.
	// Admin authentication, CSRF and scope checks also run on every write.
	out := question.CollectionFilterResult{Limit: question.CollectionFilterLimit}
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	defer func() {
		var e *pgconn.PgError
		if errors.As(err, &e) && (e.Code == "40001" || e.Code == "40P01" || e.Code == "55P03") {
			err = question.ErrCollectionPreviewChanged
		}
	}()
	if _, err = tx.Exec(ctx, `SET TRANSACTION ISOLATION LEVEL REPEATABLE READ`); err != nil {
		return out, err
	}
	if _, err = tx.Exec(ctx, `SET LOCAL lock_timeout = '2s'`); err != nil {
		return out, err
	}
	var bankRevision time.Time
	var ruleEnabled bool
	err = tx.QueryRow(ctx, `SELECT updated_at,rule_source<>'' OR rule_year IS NOT NULL FROM question_collections
		WHERE id=$1::uuid AND path_id=$2::uuid AND subject_id=$3::uuid AND NOT is_archived FOR SHARE`, collectionID, q.PathID, q.SubjectID).Scan(&bankRevision, &ruleEnabled)
	if err != nil {
		return out, mapError(err)
	}
	clauses, args := buildListFilters(q)
	lock := ""
	if token != nil {
		lock = " FOR UPDATE OF q"
	}
	rows, err := tx.Query(ctx, `SELECT q.id::text,q.current_version FROM questions q
		JOIN question_versions qv ON (qv.question_id,qv.version)=(q.id,q.current_version)
		WHERE `+strings.Join(clauses, " AND ")+fmt.Sprintf(" ORDER BY q.id LIMIT %d", out.Limit+1)+lock, args...)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	ids := make([]string, 0)
	digest := sha256.New()
	fmt.Fprintf(digest, "%s/%s/%t/%d\n", actor, collectionID, add, bankRevision.UnixMicro())
	for rows.Next() {
		var id string
		var version int
		if err = rows.Scan(&id, &version); err != nil {
			return out, err
		}
		ids = append(ids, id)
		fmt.Fprintf(digest, "%s:%d\n", id, version)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return out, err
	}
	out.Matched = len(ids)
	valid := out.Matched > 0 && out.Matched <= out.Limit
	check := hex.EncodeToString(digest.Sum(nil))
	if token == nil {
		if valid {
			out.Token = check
		}
		return out, nil
	}
	if !valid || *token != check {
		return out, question.ErrCollectionPreviewChanged
	}
	out.Changed, err = r.changeCollectionMembersTx(ctx, tx, actor, collectionID, q.PathID, q.SubjectID, ids, add, ruleEnabled, true)
	if err != nil {
		return out, err
	}
	return out, tx.Commit(ctx)
}
