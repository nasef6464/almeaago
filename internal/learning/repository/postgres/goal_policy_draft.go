package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

func (r *Repository) CreateGoalPolicyDraft(ctx context.Context, actorID string, in learningapp.GoalPolicyDraftInput) (learningapp.GoalPolicyDraft, error) {
	if r.audit == nil {
		return learningapp.GoalPolicyDraft{}, errors.New("goal draft audit unavailable")
	}
	tx, err := r.db.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return learningapp.GoalPolicyDraft{}, err
	}
	defer tx.Rollback(ctx)
	out, err := createGoalPolicyDraftTx(ctx, tx, actorID, in, r.audit)
	if err != nil {
		return learningapp.GoalPolicyDraft{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return learningapp.GoalPolicyDraft{}, err
	}
	return out, nil
}
func createGoalPolicyDraftTx(ctx context.Context, tx pgx.Tx, actorID string, in learningapp.GoalPolicyDraftInput, audit AuditWriter) (learningapp.GoalPolicyDraft, error) {
	var actor string
	err := tx.QueryRow(ctx, `SELECT u.id::text FROM users u JOIN user_roles ur ON ur.user_id=u.id WHERE u.id=$1::uuid AND u.status='active' AND ur.role='admin' FOR SHARE OF u,ur`, actorID).Scan(&actor)
	if errors.Is(err, pgx.ErrNoRows) {
		return learningapp.GoalPolicyDraft{}, learningapp.ErrForbidden
	}
	if err != nil {
		return learningapp.GoalPolicyDraft{}, err
	}
	var path string
	err = tx.QueryRow(ctx, `SELECT id::text FROM paths WHERE id=$1::uuid AND status='active' FOR SHARE`, in.PathID).Scan(&path)
	if errors.Is(err, pgx.ErrNoRows) {
		return learningapp.GoalPolicyDraft{}, learningapp.ErrInvalidInput
	}
	if err != nil {
		return learningapp.GoalPolicyDraft{}, err
	}
	ids := make([]string, 0, len(in.Skills))
	weights := map[string]int{}
	for _, s := range in.Skills {
		ids = append(ids, s.SkillID)
		weights[s.SkillID] = s.Weight
	}
	rows, err := tx.Query(ctx, `SELECT s.id::text,s.subject_id::text,coalesce(s.parent_skill_id::text,'')
 FROM skills s JOIN subjects sub ON sub.id=s.subject_id
 WHERE s.id::text=ANY($1::text[]) AND sub.path_id=$2::uuid AND sub.status='active' AND s.status='active'
 ORDER BY s.id FOR SHARE OF s,sub`, ids, path)
	if err != nil {
		return learningapp.GoalPolicyDraft{}, err
	}
	skills := []learning.GoalSkill{}
	for rows.Next() {
		var g learning.GoalSkill
		if err = rows.Scan(&g.SkillID, &g.SubjectID, &g.ParentSkillID); err != nil {
			rows.Close()
			return learningapp.GoalPolicyDraft{}, err
		}
		g.Weight = weights[g.SkillID]
		skills = append(skills, g)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return learningapp.GoalPolicyDraft{}, err
	}
	if len(skills) != len(ids) {
		return learningapp.GoalPolicyDraft{}, learningapp.ErrInvalidInput
	}
	for _, g := range skills {
		if _, ok := weights[g.ParentSkillID]; ok {
			return learningapp.GoalPolicyDraft{}, learningapp.ErrInvalidInput
		}
	}
	out := learningapp.GoalPolicyDraft{Version: "v1", Status: "draft", PolicyVersion: learningapp.DraftGoalPolicyVersion, PathID: path, MinimumEvidence: in.MinimumEvidence, MaxEvidenceAgeDays: in.MaxEvidenceAgeDays, Skills: skills}
	err = tx.QueryRow(ctx, `INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days,require_reviewed_families) VALUES(uuidv7(),$1,$2::uuid,$3,$4,$5,true) RETURNING goal_id::text`, out.Version, path, out.PolicyVersion, out.MinimumEvidence, out.MaxEvidenceAgeDays).Scan(&out.GoalID)
	if err != nil {
		return learningapp.GoalPolicyDraft{}, err
	}
	// Set-based insert: taxonomy trigger independently enforces exact path.
	_, err = tx.Exec(ctx, `INSERT INTO readiness_goal_skills(goal_id,version,skill_id,subject_id,weight)
 SELECT $1::uuid,$2,s.id,s.subject_id,chosen.weight
 FROM unnest($3::text[],$4::int[]) AS chosen(id,weight) JOIN skills s ON s.id=chosen.id::uuid`, out.GoalID, out.Version, ids, func() []int {
		a := make([]int, 0, len(ids))
		for _, id := range ids {
			a = append(a, weights[id])
		}
		return a
	}())
	if err != nil {
		return learningapp.GoalPolicyDraft{}, err
	}
	if audit == nil {
		return learningapp.GoalPolicyDraft{}, errors.New("goal draft audit unavailable")
	}
	err = audit.WriteTx(ctx, tx, operations.AuditEvent{ActorUserID: actorID, Action: "learning.goal_policy.draft.create", ResourceType: "readiness_goal", ResourceID: out.GoalID, Status: "success", Metadata: map[string]any{"version": out.Version, "pathId": path, "policyVersion": out.PolicyVersion, "skillCount": len(skills)}})
	if err != nil {
		return learningapp.GoalPolicyDraft{}, err
	}
	return out, nil
}
