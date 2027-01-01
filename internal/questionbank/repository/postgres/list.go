package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

var questionSearchUUID = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)

// Questions may use an asset or one of the legacy image encodings shown by the admin page.
const listHasQuestionImage = `(qv.image_asset_id IS NOT NULL OR
  regexp_replace(COALESCE(qv.text_content, ''), '^[[:space:]]+|[[:space:]]+$', '', 'g') ~*
  $image$(^image:[[:space:]]*[^[:space:]]|^https?://.+[.](png|jpg|jpeg|gif|webp|svg)([?].*)?$|<img[[:space:]]+[^>]*src=["'][^"']+["']|!\[.*?\]\(https?://[^[:space:])]+\))$image$)`

func (r *Repository) List(ctx context.Context, query question.ListQuery) (question.QuestionPage, error) {
	clauses, args := buildListFilters(query)
	optionSQL := "NULL::jsonb"
	if query.IncludeOptions {
		optionSQL = `COALESCE((SELECT jsonb_agg(jsonb_build_object('Index',o.option_index,'Text',o.option_text,'AssetID',COALESCE(o.asset_id::text,'')) ORDER BY o.option_index) FROM question_options o WHERE (o.question_id,o.version)=(q.id,q.current_version)),'[]'::jsonb)`
		if query.OptionViewerTeacherID != "" {
			args = append(args, query.OptionViewerTeacherID, query.OptionViewerMayReview)
			i, j := len(args)-1, len(args)
			optionSQL = fmt.Sprintf("CASE WHEN q.assigned_teacher_id=$%d::uuid OR (q.owner_type='teacher' AND q.owner_id=$%d::uuid) OR (q.assigned_reviewer_id=$%d::uuid AND $%d::boolean) THEN %s ELSE NULL END", i, i, i, j, optionSQL)
		}
	}
	limitPlaceholder := len(args) + 1
	offsetPlaceholder := len(args) + 2
	args = append(args, query.Limit+1, (query.Page-1)*query.Limit)

	sql := `
		SELECT
			q.id::text,
			q.question_code,
			q.current_version,
			q.workflow_status,
			q.owner_type,
			COALESCE(q.owner_id::text,''),
			q.path_id::text,
			q.subject_id::text,
			COALESCE(q.assigned_teacher_id::text,''),
			COALESCE(q.assigned_reviewer_id::text,''),
			qv.question_type,
			COALESCE(qv.difficulty,''),
			COALESCE(qv.exam_type,''),
			COALESCE(qv.source,''),
			qv.source_year,
			` + listHasQuestionImage + `,
			NULLIF(btrim(COALESCE(qv.video_url,'')),'') IS NOT NULL,
			btrim(qv.explanation) <> '',
			COALESCE((
				SELECT qsl.skill_id::text
				FROM question_skill_links qsl
				WHERE qsl.question_id=q.id AND qsl.relation_type='main'
				ORDER BY qsl.skill_id
				LIMIT 1
			),''),
			ARRAY(
				SELECT qsl.skill_id::text
				FROM question_skill_links qsl
				WHERE qsl.question_id=q.id
				ORDER BY CASE qsl.relation_type WHEN 'main' THEN 0 WHEN 'sub' THEN 1 ELSE 2 END, qsl.skill_id
			),
			q.updated_at,
			COALESCE(qv.text_content, ''),
			COALESCE(a.public_url, ''),
			COALESCE(qv.image_asset_id::text, ''),
			COALESCE(qv.options_embedded_in_image, false),
			COALESCE(jsonb_build_object('learnerPresentation', qv.source_meta->'learnerPresentation'), '{}'::jsonb),
			` + optionSQL + `
		FROM questions q
		JOIN question_versions qv
		  ON qv.question_id=q.id AND qv.version=q.current_version
		LEFT JOIN assets a
		  ON a.id=qv.image_asset_id
		WHERE ` + strings.Join(clauses, " AND ") + fmt.Sprintf(`
		ORDER BY q.updated_at DESC, q.id DESC
		LIMIT $%d OFFSET $%d
	`, limitPlaceholder, offsetPlaceholder)

	rows, err := r.db.Query(ctx, sql, args...)
	if err != nil {
		return question.QuestionPage{}, mapError(err)
	}
	defer rows.Close()

	items := make([]question.QuestionSummary, 0, query.Limit+1)
	for rows.Next() {
		var row question.QuestionSummary
		var learnerPresentationJSON, optionsJSON []byte
		if err := rows.Scan(
			&row.ID,
			&row.QuestionCode,
			&row.CurrentVersion,
			&row.WorkflowStatus,
			&row.OwnerType,
			&row.OwnerID,
			&row.PathID,
			&row.SubjectID,
			&row.AssignedTeacherID,
			&row.AssignedReviewerID,
			&row.QuestionType,
			&row.Difficulty,
			&row.ExamType,
			&row.Source,
			&row.SourceYear,
			&row.HasImage,
			&row.HasVideo,
			&row.HasExplanation,
			&row.MainSkillID,
			&row.SkillIDs,
			&row.UpdatedAt,
			&row.Text,
			&row.ImageURL,
			&row.ImageAssetID,
			&row.OptionsEmbeddedInImage,
			&learnerPresentationJSON,
			&optionsJSON,
		); err != nil {
			return question.QuestionPage{}, err
		}
		row.LearnerPresentation, _ = question.ParseLearnerPresentation(learnerPresentationJSON)
		if optionsJSON != nil {
			if err := json.Unmarshal(optionsJSON, &row.Options); err != nil {
				return question.QuestionPage{}, err
			}
		}
		items = append(items, row)
	}
	if err := rows.Err(); err != nil {
		return question.QuestionPage{}, err
	}

	hasMore := len(items) > query.Limit
	if hasMore {
		items = items[:query.Limit]
	}
	return question.QuestionPage{
		Items:   items,
		Page:    query.Page,
		Limit:   query.Limit,
		HasMore: hasMore,
	}, nil
}

func (r *Repository) Coverage(ctx context.Context, query question.CoverageQuery) (question.Coverage, error) {
	scopeQuery := query.ListQuery
	scopeQuery.WorkflowStatus = ""
	clauses, args := buildListFilters(scopeQuery)
	scoped := `
		SELECT q.id, q.workflow_status
		FROM questions q
		JOIN question_versions qv
		  ON qv.question_id=q.id AND qv.version=q.current_version
		WHERE ` + strings.Join(clauses, " AND ")

	// The review queue badge ignores only the status dropdown, not the
	// search, actor, path, subject, bank or other scope filters. Existing
	// aggregate and skill coverage still reflect the exact filtered rows.
	filter := "SELECT * FROM scoped"
	if query.WorkflowStatus != "" {
		args = append(args, string(query.WorkflowStatus))
		filter += fmt.Sprintf(" WHERE workflow_status=$%d", len(args))
	}
	prefix := `WITH scoped AS NOT MATERIALIZED (` + scoped + `), filtered AS (` + filter + `) `
	pendingInScope := "count(*) FILTER (WHERE workflow_status='pending_review')::int"
	if query.WorkflowStatus != "" && query.WorkflowStatus != question.WorkflowPendingReview {
		pendingInScope = "(SELECT count(*)::int FROM scoped WHERE workflow_status='pending_review')"
	}
	var result question.Coverage
	aggregateSQL := prefix + `
        SELECT
			count(*)::int,
			count(*) FILTER (WHERE workflow_status='approved')::int,
			count(*) FILTER (WHERE workflow_status='pending_review')::int,
            ` + pendingInScope + `,
			count(*) FILTER (
				WHERE
					NOT EXISTS (
						SELECT 1 FROM question_skill_links qsl
						WHERE qsl.question_id=filtered.id
					)
					OR (
						EXISTS (
							SELECT 1
							FROM question_skill_links main_link
							JOIN skills child
							  ON child.parent_skill_id=main_link.skill_id
							 AND child.kind='sub'
							 AND child.status='active'
							WHERE main_link.question_id=filtered.id
							  AND main_link.relation_type='main'
						)
						AND NOT EXISTS (
							SELECT 1 FROM question_skill_links sub_link
							WHERE sub_link.question_id=filtered.id
							  AND sub_link.relation_type='sub'
						)
					)
			)::int,
			(
				SELECT count(DISTINCT qsl.skill_id)::int
				FROM question_skill_links qsl
				JOIN filtered f ON f.id=qsl.question_id
				WHERE qsl.relation_type='main'
			),
			(
				SELECT count(DISTINCT qsl.skill_id)::int
				FROM question_skill_links qsl
				JOIN filtered f ON f.id=qsl.question_id
				WHERE qsl.relation_type='sub'
			)
		FROM filtered
	`
	if err := r.db.QueryRow(ctx, aggregateSQL, args...).Scan(
		&result.QuestionsTotal,
		&result.Approved,
		&result.PendingReview,
		&result.PendingReviewInScope,
		&result.Unlinked,
		&result.MainSkillCoverage,
		&result.SubSkillCoverage,
	); err != nil {
		return question.Coverage{}, err
	}

	skillArgs := append([]any(nil), args...)
	limitPlaceholder := len(skillArgs) + 1
	offsetPlaceholder := len(skillArgs) + 2
	skillArgs = append(skillArgs, query.SkillLimit+1, (query.SkillPage-1)*query.SkillLimit)
	skillSQL := prefix + `
		SELECT
			qsl.skill_id::text,
			qsl.relation_type,
			count(DISTINCT qsl.question_id)::int AS question_count
		FROM question_skill_links qsl
		JOIN filtered f ON f.id=qsl.question_id
		GROUP BY qsl.skill_id, qsl.relation_type
		ORDER BY question_count DESC, qsl.skill_id
	` + fmt.Sprintf(" LIMIT $%d OFFSET $%d", limitPlaceholder, offsetPlaceholder)

	rows, err := r.db.Query(ctx, skillSQL, skillArgs...)
	if err != nil {
		return question.Coverage{}, err
	}
	defer rows.Close()

	skills := make([]question.SkillCoverage, 0, query.SkillLimit+1)
	for rows.Next() {
		var item question.SkillCoverage
		if err := rows.Scan(&item.SkillID, &item.RelationType, &item.QuestionCount); err != nil {
			return question.Coverage{}, err
		}
		skills = append(skills, item)
	}
	if err := rows.Err(); err != nil {
		return question.Coverage{}, err
	}

	result.SkillPage = query.SkillPage
	result.SkillLimit = query.SkillLimit
	result.SkillsHasMore = len(skills) > query.SkillLimit
	if result.SkillsHasMore {
		skills = skills[:query.SkillLimit]
	}
	result.Skills = skills
	return result, nil
}

func buildListFilters(query question.ListQuery) ([]string, []any) {
	clauses := []string{"TRUE"}
	args := []any{}
	add := func(format string, value any) {
		args = append(args, value)
		clauses = append(clauses, fmt.Sprintf(format, len(args)))
	}

	if query.OwnerSchoolID != "" {
		args = append(args, query.OwnerSchoolID)
		index := len(args)
		scope := fmt.Sprintf(
			"((q.owner_type='school' AND q.owner_id=$%d::uuid) OR (q.workflow_status='approved' AND q.owner_type = 'platform')",
			index,
		)
		if query.AssessmentPickerVisibleOnly && query.TeacherPickerUserID != "" {
			args = append(args, query.TeacherPickerUserID)
			scope += fmt.Sprintf(" OR (q.owner_type='teacher' AND q.owner_id=$%d::uuid)", len(args))
		}
		clauses = append(clauses, scope+")")
	}
	if query.TeacherPickerUserID != "" {
		// Approved picker universe for a teacher: platform questions, the
		// teacher own approved questions, and approved questions of a school
		// where the teacher holds an active teaching assignment for this exact
		// subject/path. Another school or another teacher never qualifies.
		args = append(args, query.TeacherPickerUserID)
		index := len(args)
		clauses = append(clauses, fmt.Sprintf(`(
			q.workflow_status='approved' AND (
				q.owner_type='platform'
				OR (q.owner_type='teacher' AND q.owner_id=$%d::uuid)
				OR (q.owner_type='school' AND EXISTS(
					SELECT 1 FROM teaching_assignments ta
					JOIN users u ON u.id=ta.teacher_id AND u.status='active'
					JOIN user_roles ur ON ur.user_id=u.id AND ur.role='teacher'
					JOIN school_memberships sm ON sm.school_id=ta.school_id AND sm.user_id=ta.teacher_id AND sm.role='teacher' AND sm.status='active'
					JOIN schools school ON school.id=ta.school_id AND school.status='active'
					JOIN classes class ON class.id=ta.class_id AND class.school_id=ta.school_id AND class.status='active'
					JOIN subjects subject ON subject.id=ta.subject_id AND subject.path_id=q.path_id AND subject.status='active'
					WHERE ta.teacher_id=$%d::uuid AND ta.school_id=q.owner_id
					  AND ta.subject_id=q.subject_id AND ta.status='active'
				))
			)
		)`, index, index))
	}
	if query.TeacherScopeUserID != "" {
		args = append(args, query.TeacherScopeUserID)
		index := len(args)
		clauses = append(clauses, fmt.Sprintf(
			"(q.assigned_teacher_id=$%d::uuid OR q.assigned_reviewer_id=$%d::uuid OR (q.owner_type='teacher' AND q.owner_id=$%d::uuid))",
			index,
			index,
			index,
		))
		if !query.TeacherScopePrevalidated {
			clauses = append(clauses, fmt.Sprintf(`(
				EXISTS(
					SELECT 1 FROM content_trainer_path_scopes ps
					JOIN paths p ON p.id=ps.path_id
					WHERE ps.user_id=$%d::uuid AND ps.path_id=q.path_id AND p.status='active'
				)
				OR EXISTS(
					SELECT 1 FROM content_trainer_subject_scopes ss
					JOIN subjects s ON s.id=ss.subject_id
					WHERE ss.user_id=$%d::uuid AND ss.subject_id=q.subject_id
					  AND s.path_id=q.path_id AND s.status='active'
				)
			)`, index, index))

		}
	}
	if query.Search != "" {
		pattern := literalLikePattern(query.Search)
		args = append(args, pattern)
		index := len(args)
		// Candidate-id UNION instead of an OR across the questions/versions
		// join: each branch can use its trigram index, while the joined OR
		// forced sequential scans of both tables as the bank grows. The
		// explanation branch repeats the partial index predicate
		// (explanation <> '') so the planner can use that index. A full UUID
		// search still matches by id exactly; partial-id substring search is
		// not part of the advertised code/text search.
		branches := []string{
			fmt.Sprintf("SELECT sq.id FROM questions sq WHERE sq.question_code ILIKE $%d ESCAPE '\\'", index),
			fmt.Sprintf("SELECT sv.question_id FROM question_versions sv JOIN questions sq ON sq.id=sv.question_id AND sq.current_version=sv.version WHERE sv.text_content ILIKE $%d ESCAPE '\\'", index),
		}
		if query.TeacherPickerUserID == "" && !query.AssessmentPickerVisibleOnly {
			// Picker summaries carry no explanation or key; search must not
			// become an oracle into either.
			branches = append(branches, fmt.Sprintf(
				"SELECT sv.question_id FROM question_versions sv JOIN questions sq ON sq.id=sv.question_id AND sq.current_version=sv.version WHERE sv.explanation <> '' AND sv.explanation ILIKE $%d ESCAPE '\\'", index))
		}
		clause := "q.id IN (" + strings.Join(branches, " UNION ") + ")"
		if questionSearchUUID.MatchString(strings.TrimSpace(query.Search)) {
			args = append(args, strings.TrimSpace(query.Search))
			clause = fmt.Sprintf("(%s OR q.id=$%d::uuid)", clause, len(args))
		}
		clauses = append(clauses, clause)
	}
	if query.PathID != "" {
		add("q.path_id=$%d::uuid", query.PathID)
	}
	if query.CollectionID != "" {
		if query.AssessmentPickerVisibleOnly {
			// Filter before pagination. Same flags/taxonomy as the public catalog,
			// current approved items only, independent from editorial collections.
			args = append(args, query.CollectionID, query.AssessmentPickerSurface)
			idParam, surfaceParam := fmt.Sprintf("$%d::uuid", len(args)-1), fmt.Sprintf("$%d", len(args))
			clauses = append(clauses, `q.id IN (
			 WITH RECURSIVE `+activeCollectionPathsCTE+`
			 SELECT bcm.question_id FROM published_question_collection_members bcm
			 JOIN question_collections c ON (c.id,c.path_id,c.subject_id)=(bcm.collection_id,bcm.path_id,bcm.subject_id)
			 JOIN active_paths p ON p.id=c.path_id
			 JOIN subjects s ON s.id=c.subject_id AND s.path_id=c.path_id
			 LEFT JOIN levels l ON l.id=s.level_id
			 WHERE c.id=`+idParam+` AND NOT c.is_archived
			 AND `+visibleCollectionSubjectSQL+` AND `+visibleCollectionSurfaceSQL(surfaceParam)+`
			)`)
		} else {
			add("EXISTS (SELECT 1 FROM effective_question_collection_members bcm WHERE bcm.question_id=q.id AND bcm.collection_id=$%d::uuid)", query.CollectionID)
		}
	}
	if query.SubjectID != "" {
		add("q.subject_id=$%d::uuid", query.SubjectID)
	}
	if query.MainSkillID != "" {
		add("EXISTS (SELECT 1 FROM question_skill_links qsl WHERE qsl.question_id=q.id AND qsl.skill_id=$%d::uuid AND qsl.relation_type='main')", query.MainSkillID)
	}
	if len(query.SkillIDs) > 0 {
		parts := make([]string, 0, len(query.SkillIDs))
		for _, skillID := range query.SkillIDs {
			args = append(args, skillID)
			parts = append(parts, fmt.Sprintf("$%d::uuid", len(args)))
		}
		clauses = append(clauses, "EXISTS (SELECT 1 FROM question_skill_links qsl WHERE qsl.question_id=q.id AND qsl.skill_id IN ("+strings.Join(parts, ",")+"))")
	}
	if query.Linked != nil {
		if *query.Linked {
			clauses = append(clauses, "EXISTS (SELECT 1 FROM question_skill_links qsl WHERE qsl.question_id=q.id)")
		} else {
			clauses = append(clauses, "NOT EXISTS (SELECT 1 FROM question_skill_links qsl WHERE qsl.question_id=q.id)")
		}
	}
	if query.Difficulty != "" {
		add("lower(qv.difficulty)=lower($%d)", query.Difficulty)
	}
	if query.QuestionType != "" {
		add("qv.question_type=$%d", string(query.QuestionType))
	}
	if query.ExamType != "" {
		add("qv.exam_type=$%d", query.ExamType)
	}
	if query.Source != "" {
		add("qv.source=$%d", query.Source)
	}
	if query.Year != nil {
		add("qv.source_year=$%d", *query.Year)
	}
	if query.WorkflowStatus != "" {
		add("q.workflow_status=$%d", string(query.WorkflowStatus))
	}
	if query.WithImage != nil {
		if *query.WithImage {
			clauses = append(clauses, listHasQuestionImage)
		} else {
			clauses = append(clauses, "NOT "+listHasQuestionImage)
		}
	}
	if query.WithVideo != nil {
		if *query.WithVideo {
			clauses = append(clauses, "NULLIF(btrim(COALESCE(qv.video_url,'')),'') IS NOT NULL")
		} else {
			clauses = append(clauses, "NULLIF(btrim(COALESCE(qv.video_url,'')),'') IS NULL")
		}
	}
	if query.WithExplanation != nil {
		if *query.WithExplanation {
			clauses = append(clauses, "btrim(qv.explanation) <> ''")
		} else {
			clauses = append(clauses, "btrim(qv.explanation) = ''")
		}
	}
	return clauses, args
}

func literalLikePattern(value string) string {
	replacer := strings.NewReplacer("\\", "\\\\", "%", "\\%", "_", "\\_")
	return "%" + replacer.Replace(value) + "%"
}
