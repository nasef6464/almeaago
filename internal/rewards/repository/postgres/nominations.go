package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

// Use the same active membership, exact teaching assignment and scope tables
// as the organizations teacher workspace and supervisor rosters. Locks protect
// the scope from transfer or revocation while a nomination mutation commits.
const nominationTeacherJoins = `
JOIN schools s ON s.id=n.school_id AND s.status='active'
JOIN classes c ON c.id=n.class_id AND c.school_id=s.id AND c.status='active'
JOIN subjects sb ON sb.id=n.subject_id AND sb.status='active'
JOIN paths p ON p.id=sb.path_id AND p.status='active'
JOIN users st ON st.id=n.student_id AND st.status='active'
JOIN user_roles sr ON sr.user_id=st.id AND sr.role='student'
JOIN school_memberships sm ON sm.school_id=s.id AND sm.user_id=st.id AND sm.role='student' AND sm.status='active'
JOIN class_memberships cm ON cm.class_id=c.id AND cm.user_id=st.id AND cm.status='active'
JOIN users t ON t.id=n.teacher_id AND t.status='active'
JOIN user_roles tr ON tr.user_id=t.id AND tr.role='teacher'
JOIN school_memberships tm ON tm.school_id=s.id AND tm.user_id=t.id AND tm.role='teacher' AND tm.status='active'
JOIN teaching_assignments ta ON ta.school_id=s.id AND ta.class_id=c.id AND ta.subject_id=sb.id AND ta.teacher_id=t.id AND ta.status='active'`
const nominationSupervisorJoins = `
JOIN users v ON v.id=$1::uuid AND v.status='active'
JOIN user_roles vr ON vr.user_id=v.id AND vr.role='supervisor'
JOIN school_memberships vm ON vm.school_id=s.id AND vm.user_id=v.id AND vm.role='supervisor' AND vm.status='active'
JOIN school_supervisor_scopes vs ON vs.school_id=s.id AND vs.supervisor_user_id=v.id AND vs.status='active'
 AND (vs.scope_type='school' OR (vs.scope_type='class' AND vs.class_id=c.id))`
const nominationTeacherLocks = " FOR SHARE OF s,c,sb,p,st,sr,sm,cm,t,tr,tm,ta"
const nominationColumns = "n.id::text,n.school_id::text,n.class_id::text,n.subject_id::text,n.student_id::text,n.teacher_id::text,n.reason,n.status,n.created_at,n.finished_at"

func scanNomination(row pgx.Row) (out rewards.Nomination, err error) {
	err = row.Scan(&out.ID, &out.SchoolID, &out.ClassID, &out.SubjectID, &out.StudentID, &out.TeacherID, &out.Reason, &out.Status, &out.CreatedAt, &out.FinishedAt)
	return
}

func (r *Repository) SubmitNomination(ctx context.Context, actor string, in rewards.NominationInput) (rewards.Nomination, error) {
	var out rewards.Nomination
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return out, err
	}
	defer tx.Rollback(ctx)
	var ok bool
	err = tx.QueryRow(ctx, `SELECT true FROM (SELECT $1::uuid teacher_id,$2::uuid school_id,$3::uuid class_id,$4::uuid subject_id,$5::uuid student_id) n `+nominationTeacherJoins+nominationTeacherLocks, actor, in.SchoolID, in.ClassID, in.SubjectID, in.StudentID).Scan(&ok)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, rewards.ErrNominationForbidden
	}
	if err != nil {
		return out, err
	}
	// Request lock serializes retries before recording the immutable payload.
	if err = acquireIdempotencyLockTx(ctx, tx, "nomination:"+actor+":"+in.RequestID); err != nil {
		return out, err
	}
	out, err = scanNomination(tx.QueryRow(ctx, "SELECT "+nominationColumns+" FROM reward_school_nominations n WHERE n.teacher_id=$1::uuid AND n.request_id=$2::uuid", actor, in.RequestID))
	if err == nil {
		if out.SchoolID != in.SchoolID || out.ClassID != in.ClassID || out.SubjectID != in.SubjectID || out.StudentID != in.StudentID || out.Reason != in.Reason {
			return rewards.Nomination{}, rewards.ErrIdempotencyMismatch
		}
		return out, tx.Commit(ctx)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return out, err
	}
	out, err = scanNomination(tx.QueryRow(ctx, `INSERT INTO reward_school_nominations AS n(teacher_id,school_id,class_id,subject_id,student_id,request_id,reason)
VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::uuid,$7) RETURNING `+nominationColumns, actor, in.SchoolID, in.ClassID, in.SubjectID, in.StudentID, in.RequestID, in.Reason))
	if err != nil {
		return out, mapError(err)
	}
	if err = r.auditNomination(ctx, tx, actor, out.ID, "submit"); err != nil {
		return out, err
	}
	return out, tx.Commit(ctx)
}

func (r *Repository) ListNominations(ctx context.Context, actor string, supervisor bool, school, before string) ([]rewards.Nomination, error) {
	joins, filter := nominationTeacherJoins, "n.teacher_id=$1::uuid"
	if supervisor {
		joins += nominationSupervisorJoins
		filter = "n.teacher_id<>$1::uuid"
	}
	rows, err := r.db.Query(ctx, "SELECT DISTINCT "+nominationColumns+",st.name,c.name,sb.name FROM reward_school_nominations n "+joins+" WHERE "+filter+" AND n.school_id=$2::uuid AND ($3::uuid IS NULL OR n.id<$3::uuid) ORDER BY n.id::text DESC LIMIT 30", actor, school, nullUUID(before))
	if err != nil {
		return nil, err
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[rewards.Nomination])
	if items == nil {
		items = []rewards.Nomination{}
	}
	return items, err
}

func (r *Repository) FinishNomination(ctx context.Context, actor, id string, supervisor bool) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	joins, filter, locks, status, action := nominationTeacherJoins, "n.teacher_id=$1::uuid", nominationTeacherLocks, "withdrawn", "withdraw"
	if supervisor {
		joins += nominationSupervisorJoins
		filter = "n.teacher_id<>$1::uuid"
		locks += ",v,vr,vm,vs"
		status, action = "reviewed", "review"
	}
	var previous, finishedBy string
	err = tx.QueryRow(ctx, "SELECT n.status,COALESCE(n.finished_by::text,'') FROM reward_school_nominations n "+joins+" WHERE n.id=$2::uuid AND "+filter+locks+" FOR UPDATE OF n", actor, id).Scan(&previous, &finishedBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return rewards.ErrNotFound
	}
	if err != nil {
		return err
	}
	if previous == status && finishedBy == actor {
		return tx.Commit(ctx)
	}
	if previous != "submitted" {
		return rewards.ErrConflict
	}
	if _, err = tx.Exec(ctx, "UPDATE reward_school_nominations SET status=$3,finished_at=now(),finished_by=$1::uuid WHERE id=$2::uuid", actor, id, status); err != nil {
		return mapError(err)
	}
	if err = r.auditNomination(ctx, tx, actor, id, action); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
func (r *Repository) auditNomination(ctx context.Context, tx pgx.Tx, actor, id, action string) error {
	if r.audit == nil {
		return errors.New("school nomination audit unavailable")
	}
	return r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "rewards.nomination." + action, ResourceType: "reward_school_nomination", ResourceID: id, Status: "success", Metadata: map[string]any{}})
}
