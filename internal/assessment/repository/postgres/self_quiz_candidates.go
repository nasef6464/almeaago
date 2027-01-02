package postgres

import (
	"context"
	"strings"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// Visible path ancestry and subject/level checks match the snapshot boundary.
const selfQuizVisibleScope = `WITH RECURSIVE visible_paths AS (
 SELECT id FROM paths WHERE parent_path_id IS NULL AND status='active' AND COALESCE(presentation->>'isVisible','true') <> 'false'
 UNION ALL SELECT p.id FROM paths p JOIN visible_paths vp ON p.parent_path_id=vp.id WHERE p.status='active' AND COALESCE(p.presentation->>'isVisible','true') <> 'false'
), visible_subjects AS (
 SELECT s.id,s.path_id FROM subjects s JOIN visible_paths p ON p.id=s.path_id
 LEFT JOIN levels l ON l.id=s.level_id AND l.path_id=s.path_id
 WHERE s.status='active' AND COALESCE(s.presentation->>'isVisible','true') <> 'false'
 AND (s.level_id IS NULL OR (l.status='active' AND COALESCE(l.presentation->>'isVisible','true') <> 'false'))
) `

// ResolveSelfQuizSkills rejects unknown, inactive and hidden scopes rather
// than silently widening a targeted attempt.
func (r *Repository) ResolveSelfQuizSkills(ctx context.Context, ids []string) ([]assessment.SelfQuizSkillScope, error) {
	if len(ids) == 0 {
		return []assessment.SelfQuizSkillScope{}, nil
	}
	rows, err := r.db.Query(ctx, selfQuizVisibleScope+`SELECT s.id::text,vs.path_id::text,vs.id::text,COALESCE(sec.id::text,'') FROM skills s JOIN visible_subjects vs ON vs.id=s.subject_id LEFT JOIN skills parent ON parent.id=s.parent_skill_id AND parent.subject_id=s.subject_id AND parent.status='active' LEFT JOIN taxonomy_skill_sections sec ON sec.id=COALESCE(s.section_id,parent.section_id) AND sec.subject_id=s.subject_id AND sec.status='active' WHERE s.status='active' AND (s.parent_skill_id IS NULL OR parent.id IS NOT NULL) AND s.id=ANY($1::uuid[]) ORDER BY s.id`, ids)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := make([]assessment.SelfQuizSkillScope, 0, len(ids))
	for rows.Next() {
		var scope assessment.SelfQuizSkillScope
		if err := rows.Scan(&scope.ID, &scope.PathID, &scope.SubjectID, &scope.SectionID); err != nil {
			return nil, err
		}
		scope.Active = true
		out = append(out, scope)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	wanted := make(map[string]struct{}, len(ids))
	for _, id := range ids {
		wanted[strings.ToLower(strings.TrimSpace(id))] = struct{}{}
	}
	if len(out) != len(wanted) {
		return nil, assessment.ErrSelfQuizScopeMismatch
	}
	return out, nil
}

func (r *Repository) ValidateSelfQuizSection(ctx context.Context, input assessment.SelfQuizInput) error {
	var valid bool
	err := r.db.QueryRow(ctx, selfQuizVisibleScope+`SELECT EXISTS(SELECT 1 FROM taxonomy_skill_sections sec JOIN visible_subjects vs ON vs.id=sec.subject_id WHERE sec.id=$1::uuid AND sec.status='active' AND ($2='' OR vs.path_id=NULLIF($2,'')::uuid) AND ($3='' OR vs.id=NULLIF($3,'')::uuid))`, input.SectionID, input.PathID, input.SubjectID).Scan(&valid)
	if err != nil {
		return err
	}
	if !valid {
		return assessment.ErrSelfQuizScopeMismatch
	}
	return nil
}

// selfQuizEligibleCTE is the canonical published/scorable learner pin set:
// $1 path, $2 subject, $3 question type, $4 section (empty means any).
// A question with no explicit subject inherits it only from an unambiguous
// set of skill links, and any link into another subject disqualifies it, so
// snapshot verification can never reject a sampled candidate for its skills.
// Skill arrays are deliberately not aggregated here; callers compute them
// only for the bounded rows they actually return.
const selfQuizEligibleCTE = selfQuizVisibleScope + `, null_subject_questions AS MATERIALIZED (
 SELECT * FROM published_question_revisions WHERE subject_id IS NULL
), eligible AS (
 SELECT q.id,q.version,vs.path_id,vs.id AS subject_id,q.path_id AS explicit_path_id,
   q.subject_id AS explicit_subject_id,q.is_current,q.section_id,v.question_type,
   COALESCE(v.difficulty,'') AS difficulty,v.correct_option_index,v.source_meta
 FROM published_question_revisions q
 JOIN question_versions v ON v.question_id=q.id AND v.version=q.version
 JOIN visible_subjects vs ON vs.id=q.subject_id
 WHERE q.owner_type='platform'
 AND (q.path_id IS NULL OR q.path_id=vs.path_id)
 AND NOT EXISTS(SELECT 1 FROM published_question_skills l JOIN skills s ON s.id=l.skill_id
   WHERE l.question_id=q.id AND s.subject_id<>vs.id)
 AND v.question_type IN ('mcq','true_false')
 AND EXISTS(SELECT 1 FROM question_options o WHERE o.question_id=q.id AND o.version=q.version AND o.option_index=v.correct_option_index)
 AND ($1='' OR vs.path_id=NULLIF($1,'')::uuid) AND ($2='' OR vs.id=NULLIF($2,'')::uuid)
 AND ($3='all' OR v.question_type=$3)
 AND ($4='' OR q.section_id=NULLIF($4,'')::uuid)
 UNION ALL
 SELECT q.id,q.version,vs.path_id,vs.id,q.path_id,
   q.subject_id,q.is_current,q.section_id,v.question_type,
   COALESCE(v.difficulty,''),v.correct_option_index,v.source_meta
 FROM null_subject_questions q
 JOIN question_versions v ON v.question_id=q.id AND v.version=q.version
 CROSS JOIN LATERAL (
   SELECT count(DISTINCT s.subject_id)::int AS subjects,
     (array_agg(DISTINCT s.subject_id) FILTER (WHERE s.subject_id IS NOT NULL))[1] AS linked_subject
   FROM published_question_skills l JOIN skills s ON s.id=l.skill_id WHERE l.question_id=q.id
 ) links
 JOIN visible_subjects vs ON vs.id=CASE WHEN links.subjects=1 THEN links.linked_subject END
 WHERE q.subject_id IS NULL AND q.owner_type='platform'
 AND (q.path_id IS NULL OR q.path_id=vs.path_id)
 AND v.question_type IN ('mcq','true_false')
 AND EXISTS(SELECT 1 FROM question_options o WHERE o.question_id=q.id AND o.version=q.version AND o.option_index=v.correct_option_index)
 AND ($1='' OR vs.path_id=NULLIF($1,'')::uuid) AND ($2='' OR vs.id=NULLIF($2,'')::uuid)
 AND ($3='all' OR v.question_type=$3)
 AND ($4='' OR q.section_id=NULLIF($4,'')::uuid)
) `

// selfQuizCandidateSelect projects a bounded `sampled` CTE into the pin shape
// readEligibleQuestionPins scans, aggregating active skills per returned row.
const selfQuizCandidateSelect = `
 SELECT e.id::text,e.version,e.path_id::text,e.subject_id::text,e.question_type,e.difficulty,
   COALESCE((SELECT array_agg(s.id::text ORDER BY s.id) FILTER (WHERE s.status='active')
     FROM published_question_skills l JOIN skills s ON s.id=l.skill_id WHERE l.question_id=e.id),ARRAY[]::text[]),
   COALESCE(e.section_id::text,'')
 FROM sampled e`

// ListSelfQuizCandidates returns at most QuestionCount candidates, sampled
// uniformly inside the selector's priority tiers, instead of streaming the
// whole eligible bank to Go on every start. Section is already filtered by
// the eligible CTE, so the reachable tiers are skill+difficulty (0), skill
// only (2) and, for assessment evidence, non-skill fallback (5); non-
// assessment evidence requires a skill match exactly as the selector does.
// The domain selector remains authoritative over the returned pins.
// Platform question membership in a paid assessment does not itself lock the
// standalone self quiz; legacy access applied package rules to content items.
func (r *Repository) ListSelfQuizCandidates(ctx context.Context, input assessment.SelfQuizInput, scopes []assessment.SelfQuizSkillScope) ([]assessment.EligibleSelfQuizQuestion, error) {
	in, err := assessment.NormalizeSelfQuizInput(input)
	if err != nil {
		return nil, err
	}
	if err = assessment.ValidateSelfQuizSkills(in, scopes); err != nil {
		return nil, err
	}
	// Mirror the selector's scope inference so sampling never spends the
	// limit on candidates the selector would filter out.
	path, subject := in.PathID, in.SubjectID
	if len(scopes) > 0 {
		paths, subjects := map[string]struct{}{}, map[string]struct{}{}
		for _, scope := range scopes {
			paths[strings.ToLower(strings.TrimSpace(scope.PathID))] = struct{}{}
			subjects[strings.ToLower(strings.TrimSpace(scope.SubjectID))] = struct{}{}
		}
		if path == "" && len(paths) == 1 {
			for p := range paths {
				path = p
			}
		}
		if subject == "" && len(subjects) == 1 {
			for s := range subjects {
				subject = s
			}
		}
	}
	skillIDs := in.SkillIDs
	if skillIDs == nil {
		skillIDs = []string{}
	}
	query := selfQuizEligibleCTE + `, ranked AS (
   SELECT e.*,CASE WHEN cardinality($7::uuid[])=0 THEN true ELSE EXISTS(
     SELECT 1 FROM published_question_skills l JOIN skills s ON s.id=l.skill_id AND s.status='active'
     WHERE l.question_id=e.id AND l.skill_id=ANY($7::uuid[])) END AS matches_skill
   FROM eligible e
   WHERE CASE WHEN $5='' THEN true ELSE EXISTS (SELECT 1 FROM published_question_collection_members m JOIN question_collections c ON c.id=m.collection_id
     WHERE m.question_id=e.id AND c.id=NULLIF($5,'')::uuid AND c.path_id=e.path_id AND c.subject_id=e.subject_id AND NOT c.is_archived
       AND CASE $6 WHEN 'skills' THEN c.show_skills ELSE c.show_practice END) END
 ), sampled AS (
   SELECT * FROM ranked
   WHERE NOT $9 OR matches_skill
   ORDER BY CASE
     WHEN matches_skill AND ($8='' OR lower(difficulty)=$8) THEN 0
     WHEN matches_skill THEN 2
     ELSE 5 END, random()
   LIMIT $10
 )` + selfQuizCandidateSelect
	return r.readEligibleQuestionPins(ctx, query,
		path, subject, in.QuestionType, in.SectionID,
		in.CollectionID, in.CollectionSurface, skillIDs, in.Difficulty,
		in.EvidenceType != "assessment", in.QuestionCount)
}

func (r *Repository) readEligibleQuestionPins(ctx context.Context, query string, args ...any) ([]assessment.EligibleSelfQuizQuestion, error) {
	rows, err := r.db.Query(ctx, query, args...)
	if err != nil {
		return nil, mapError(err)
	}
	defer rows.Close()
	out := []assessment.EligibleSelfQuizQuestion{}
	for rows.Next() {
		var q assessment.EligibleSelfQuizQuestion
		if err = rows.Scan(&q.ID, &q.Version, &q.PathID, &q.SubjectID, &q.Type, &q.Difficulty, &q.SkillIDs, &q.SectionID); err != nil {
			return nil, err
		}
		out = append(out, q)
	}
	return out, rows.Err()
}
