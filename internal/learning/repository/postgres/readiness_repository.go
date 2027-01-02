package postgres

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// ReadinessSnapshot returns measured rows and the full current active skill
// universe in scope (including unmeasured skills) from one MVCC snapshot.
// Numerator rows and denominator use the same active taxonomy predicate, so
// progress on a since-deactivated skill cannot satisfy coverage for a
// different active skill. The historical progress row itself is preserved.
func (r *Repository) ReadinessSnapshot(ctx context.Context, student, pathID, subjectID string, limit int, asOf time.Time) (learning.SkillProgressPage, int, error) {
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly})
	if err != nil {
		return learning.SkillProgressPage{}, 0, err
	}
	defer tx.Rollback(ctx)
	page, err := listCurrentActiveSkillProgress(ctx, tx, student, pathID, subjectID, 1, limit)
	if err != nil {
		return learning.SkillProgressPage{}, 0, err
	}
	page.Items, err = skillProgressAsOf(ctx, tx, student, pathID, subjectID, page.Items, asOf)
	if err != nil {
		return learning.SkillProgressPage{}, 0, err
	}
	total, err := countSkillsInScope(ctx, tx, pathID, subjectID)
	if err != nil {
		return learning.SkillProgressPage{}, 0, err
	}
	return page, total, nil
}

// countSkillsInScope is the readiness denominator: every current active
// skill in the path (and subject, when given), measured or not. A skill is
// current only while its subject, path, level (when present), and parent
// main skill (when present) are also active — the same predicate used for
// readiness numerator rows in listCurrentActiveSkillProgress.
func countSkillsInScope(ctx context.Context, q coverageQueryer, pathID, subjectID string) (int, error) {
	args := []any{pathID}
	subjectFilter := ""
	if strings.TrimSpace(subjectID) != "" {
		args = append(args, subjectID)
		subjectFilter = fmt.Sprintf(" AND s.subject_id=$%d::uuid", len(args))
	}
	rows, err := q.Query(ctx, `
		SELECT count(*)::int
		FROM skills s
		JOIN subjects sub ON sub.id=s.subject_id AND sub.status='active'
		JOIN paths p ON p.id=sub.path_id AND p.status='active'
		LEFT JOIN levels l ON l.id=sub.level_id AND l.path_id=sub.path_id
		LEFT JOIN skills parent ON parent.id=s.parent_skill_id
		WHERE sub.path_id=$1::uuid AND s.status='active'
		  AND (sub.level_id IS NULL OR l.status='active')
		  AND (s.parent_skill_id IS NULL OR
		       (parent.status='active' AND parent.kind='main' AND parent.subject_id=s.subject_id))`+subjectFilter, args...)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	total := 0
	if rows.Next() {
		if err = rows.Scan(&total); err != nil {
			return 0, err
		}
	}
	return total, rows.Err()
}

// listCurrentActiveSkillProgress is the readiness numerator: only progress
// rows whose skill is in the same current active universe counted by
// countSkillsInScope. General progress history remains available through
// listSkillProgress; deactivation filters the current decision, not history.
// Readiness needs no skill/topic presentation fields, so this query avoids
// the foundation-topic lateral join used by the progress list.
func listCurrentActiveSkillProgress(ctx context.Context, q coverageQueryer, student, pathID, subjectID string, page, limit int) (learning.SkillProgressPage, error) {
	args := []any{student, pathID, limit + 1, (page - 1) * limit}
	subjectFilter := ""
	if strings.TrimSpace(subjectID) != "" {
		args = append(args, subjectID)
		subjectFilter = fmt.Sprintf(" AND sp.subject_id=$%d::uuid", len(args))
	}
	rows, err := q.Query(ctx, `
		SELECT sp.path_id::text,sp.subject_id::text,sp.skill_id::text,sp.mastery::float8,sp.status,
		       sp.attempts,sp.evidence_count,COALESCE(sp.last_evidence_at,sp.created_at),sp.recommended_action
		FROM skill_progress sp
		JOIN skills s ON s.id=sp.skill_id AND s.subject_id=sp.subject_id AND s.status='active'
		JOIN subjects sub ON sub.id=sp.subject_id AND sub.path_id=sp.path_id AND sub.status='active'
		JOIN paths p ON p.id=sp.path_id AND p.status='active'
		LEFT JOIN levels l ON l.id=sub.level_id AND l.path_id=sub.path_id
		LEFT JOIN skills parent ON parent.id=s.parent_skill_id
		WHERE sp.student_id=$1::uuid AND sp.path_id=$2::uuid`+subjectFilter+`
		  AND (sub.level_id IS NULL OR l.status='active')
		  AND (s.parent_skill_id IS NULL OR
		       (parent.status='active' AND parent.kind='main' AND parent.subject_id=s.subject_id))
		ORDER BY sp.mastery ASC,sp.last_evidence_at DESC NULLS LAST,sp.skill_id
		LIMIT $3 OFFSET $4
	`, args...)
	if err != nil {
		return learning.SkillProgressPage{}, err
	}
	defer rows.Close()
	out := learning.SkillProgressPage{Page: page, Limit: limit}
	for rows.Next() {
		var item learning.SkillProgress
		if err = rows.Scan(
			&item.PathID, &item.SubjectID, &item.SkillID, &item.Mastery, &item.Status,
			&item.Attempts, &item.EvidenceCount, &item.LastEvidenceAt, &item.RecommendedAction,
		); err != nil {
			return out, err
		}
		item.Status = learning.EffectiveSkillStatus(item.Status, item.EvidenceCount, item.LastEvidenceAt, time.Now().UTC())
		out.Items = append(out.Items, item)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	if len(out.Items) > limit {
		out.HasMore = true
		out.Items = out.Items[:limit]
	}
	return out, nil
}
