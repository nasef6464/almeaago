package postgres

import (
	"context"
	"strconv"
	"strings"

	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

func resultScopeClause(scope reporting.ResolvedScope, query reporting.Query, start int) (string, []any) {
	args := []any{}
	add := func(value any) string {
		args = append(args, value)
		return "$" + strconv.Itoa(start+len(args)-1)
	}
	clauses := []string{}

	switch scope.Kind {
	case reporting.ScopeStudent:
		clauses = append(clauses, "a.student_id="+add(scope.ActorUserID)+"::uuid")
	case reporting.ScopePlatform:
		// Platform admin can report across all canonical result rows.
	case reporting.ScopeSchool, reporting.ScopeSupervisor, reporting.ScopeTeacher:
		school := add(scope.SchoolID)
		contextClause := `(
			(a.assignment_id IS NOT NULL AND EXISTS(
				SELECT 1 FROM assessment_assignments aa
				WHERE aa.id=a.assignment_id AND aa.school_id=` + school + `::uuid
			))
			OR
			(a.session_id IS NOT NULL AND EXISTS(
				SELECT 1 FROM assessment_sessions ase
				WHERE ase.id=a.session_id AND ase.school_id=` + school + `::uuid
			))
		)`
		clauses = append(clauses, contextClause)
		clauses = append(clauses, `EXISTS(
			SELECT 1
			FROM school_memberships report_sm
			WHERE report_sm.school_id=`+school+`::uuid
			  AND report_sm.user_id=a.student_id
			  AND report_sm.role='student'
			  AND report_sm.status='active'
		)`)
		scopedClassIDs := scope.AllowedClassIDs
		restrictToClasses := scope.RestrictToClasses || scope.ClassID != "" || len(scopedClassIDs) > 0
		if scope.ClassID != "" {
			scopedClassIDs = []string{scope.ClassID}
		}
		if restrictToClasses {
			if len(scopedClassIDs) == 0 {
				clauses = append(clauses, "FALSE")
			} else {
				classParam := add(scopedClassIDs)
				clauses = append(clauses, `EXISTS(
					SELECT 1 FROM class_memberships report_cm
					JOIN classes report_c
					  ON report_c.id=report_cm.class_id
					 AND report_c.school_id=`+school+`::uuid
					 AND report_c.status='active'
					WHERE report_cm.user_id=a.student_id
					  AND report_cm.class_id=ANY(`+classParam+`::uuid[])
					  AND report_cm.status='active'
				)`)
				clauses = append(clauses, `(
					(a.assignment_id IS NOT NULL AND EXISTS(
						SELECT 1 FROM assessment_assignment_classes aac
						JOIN classes report_target_c
						  ON report_target_c.id=aac.class_id
						 AND report_target_c.school_id=`+school+`::uuid
						 AND report_target_c.status='active'
						WHERE aac.assignment_id=a.assignment_id
						  AND aac.class_id=ANY(`+classParam+`::uuid[])
					))
					OR
					(a.session_id IS NOT NULL AND EXISTS(
						SELECT 1 FROM assessment_sessions ase
						JOIN classes report_session_c
						  ON report_session_c.id=ase.class_id
						 AND report_session_c.school_id=`+school+`::uuid
						 AND report_session_c.status='active'
						WHERE ase.id=a.session_id
						  AND ase.school_id=`+school+`::uuid
						  AND ase.class_id=ANY(`+classParam+`::uuid[])
					))
				)`)
			}
		}
		if scope.Kind == reporting.ScopeTeacher {
			actor := add(scope.ActorUserID)
			clauses = append(clauses, `EXISTS(
				SELECT 1
				FROM teaching_assignments ta
				WHERE ta.teacher_id=`+actor+`::uuid
				  AND ta.school_id=`+school+`::uuid
				  AND ta.status='active'
				  AND (ta.subject_id IS NULL OR ta.subject_id=v.subject_id)
				  AND (
					(a.assignment_id IS NOT NULL AND EXISTS(
						SELECT 1 FROM assessment_assignment_classes aac
						WHERE aac.assignment_id=a.assignment_id AND aac.class_id=ta.class_id
					))
					OR
					(a.session_id IS NOT NULL AND EXISTS(
						SELECT 1 FROM assessment_sessions ase
						WHERE ase.id=a.session_id AND ase.class_id=ta.class_id
					))
				  )
			)`)
		}
	}
	if query.AssessmentID != "" {
		clauses = append(clauses, "a.assessment_id="+add(query.AssessmentID)+"::uuid")
	}
	if query.StudentID != "" {
		clauses = append(clauses, "a.student_id="+add(query.StudentID)+"::uuid")
	}
	if query.PathID != "" {
		clauses = append(clauses, "v.path_id="+add(query.PathID)+"::uuid")
	}
	if query.SubjectID != "" {
		clauses = append(clauses, "v.subject_id="+add(query.SubjectID)+"::uuid")
	}
	if query.FromAt != nil {
		clauses = append(clauses, "COALESCE(r.finalized_at,a.started_at)>="+add(query.FromAt.UTC()))
	}
	if query.ToAt != nil {
		clauses = append(clauses, "COALESCE(r.finalized_at,a.started_at)<"+add(query.ToAt.UTC()))
	}
	if len(clauses) == 0 {
		return "", args
	}
	return " AND " + strings.Join(clauses, " AND "), args
}

func reportAttemptVersionJoin(scope reporting.ResolvedScope) string {
	if scope.Kind != reporting.ScopeStudent {
		return "JOIN assessment_versions v ON v.assessment_id=a.assessment_id AND v.version=a.assessment_version"
	}
	return `JOIN LATERAL (
		SELECT source.path_id, source.subject_id, source.title
		FROM assessment_versions source
		WHERE source.assessment_id=a.assessment_id AND source.version=a.assessment_version
		UNION ALL
		SELECT self.path_id, self.subject_id, 'اختبار ذاتي'::text
		FROM self_quiz_settings self
		WHERE self.attempt_id=a.id AND a.attempt_kind='self'
	) v ON true`
}

func (r *ReportRepository) Overview(
	ctx context.Context,
	scope reporting.ResolvedScope,
	query reporting.Query,
) (reporting.Overview, error) {
	out := reporting.Overview{
		Scope: reporting.ScopeSummary{
			Kind: scope.Kind, SchoolID: scope.SchoolID, ClassID: scope.ClassID,
			StudentCount: scope.StudentCount, SampledStudentCount: len(scope.StudentIDs),
			IsTruncated: scope.StudentCount > len(scope.StudentIDs),
			Limits: reporting.AppliedLimits{
				Students: query.StudentLimit, Results: query.ResultLimit, Attempts: query.AttemptLimit,
			},
			CanDetail: scope.CanDetail, CanExport: scope.CanExport,
		},
		WeakestSkills: []reporting.SkillAggregate{},
	}
	if len(scope.StudentIDs) == 0 {
		return out, nil
	}

	baseArgs := []any{scope.StudentIDs}
	scopeClause, scopeArgs := resultScopeClause(scope, query, 2)
	baseArgs = append(baseArgs, scopeArgs...)

	resultLimitParam := len(baseArgs) + 1
	resultArgs := append(append([]any{}, baseArgs...), query.ResultLimit)
	var sampledResults, passed, fullCount int
	var average float64
	err := r.db.QueryRow(ctx, `
		WITH sampled AS (
			SELECT r.score, r.passed, count(*) OVER() AS full_count
			FROM assessment_results r
			JOIN assessment_attempts a ON a.id=r.attempt_id
			`+reportAttemptVersionJoin(scope)+`
			WHERE r.student_id=ANY($1::uuid[])
	`+scopeClause+`
			ORDER BY r.finalized_at DESC, r.attempt_id DESC
			LIMIT $`+strconv.Itoa(resultLimitParam)+`
		)
		SELECT count(*)::int,
		       COALESCE(avg(score),0)::float8,
		       count(*) FILTER(WHERE passed)::int,
		       COALESCE(max(full_count),0)::int
		FROM sampled
	`, resultArgs...).Scan(&sampledResults, &average, &passed, &fullCount)
	if err != nil {
		return reporting.Overview{}, err
	}
	out.Assessment.ResultCount = fullCount
	out.Assessment.SampledResultCount = sampledResults
	out.Assessment.ResultsTruncated = fullCount > sampledResults
	out.Assessment.AverageScore = average
	out.Assessment.Passed = passed
	out.Assessment.Failed = sampledResults - passed
	if sampledResults > 0 {
		out.Assessment.PassRate = float64(passed) / float64(sampledResults) * 100
	}

	attemptCountSQL := `
		SELECT count(*)::int
		FROM assessment_attempts a
		` + reportAttemptVersionJoin(scope) + `
		LEFT JOIN assessment_results r ON r.attempt_id=a.id
		WHERE a.student_id=ANY($1::uuid[])
	` + scopeClause
	var totalAttempts int
	if err = r.db.QueryRow(ctx, attemptCountSQL, baseArgs...).Scan(&totalAttempts); err != nil {
		return reporting.Overview{}, err
	}
	out.Assessment.AttemptCount = totalAttempts
	if totalAttempts > query.AttemptLimit {
		out.Assessment.SampledAttemptCount = query.AttemptLimit
		out.Assessment.AttemptsTruncated = true
	} else {
		out.Assessment.SampledAttemptCount = totalAttempts
	}

	skillLimitParam := len(baseArgs) + 1
	skillArgs := append(append([]any{}, baseArgs...), query.AttemptLimit)
	skillFilterClause := ""
	if query.SkillID != "" {
		skillArgs = append(skillArgs, query.SkillID)
		skillFilterClause = " WHERE mes.skill_id=$" + strconv.Itoa(len(skillArgs)) + "::uuid"
	}
	skillRows, err := r.db.Query(ctx, `
		WITH sampled_evidence AS (
			SELECT me.id,me.student_id,me.is_correct
			FROM mastery_evidence me
			JOIN assessment_attempts a ON a.id=me.source_attempt_id
			`+reportAttemptVersionJoin(scope)+`
			LEFT JOIN assessment_results r ON r.attempt_id=a.id
			WHERE me.student_id=ANY($1::uuid[]) AND me.answered AND me.occurred_at <= now()
	`+scopeClause+`
			ORDER BY me.occurred_at DESC,me.id DESC
			LIMIT $`+strconv.Itoa(skillLimitParam)+`
		)
		SELECT
			mes.skill_id::text,
			s.name,
			count(*)::int,
			count(DISTINCT se.student_id)::int,
			(avg(CASE WHEN se.is_correct THEN 100.0 ELSE 0.0 END))::float8
		FROM sampled_evidence se
		JOIN mastery_evidence_skills mes ON mes.evidence_id=se.id
		JOIN skills s ON s.id=mes.skill_id
		`+skillFilterClause+`
		GROUP BY mes.skill_id,s.name
		HAVING count(*) >= 3
		   AND avg(CASE WHEN se.is_correct THEN 100.0 ELSE 0.0 END) < 50
		ORDER BY avg(CASE WHEN se.is_correct THEN 100.0 ELSE 0.0 END) ASC,count(*) DESC,mes.skill_id
		LIMIT 10
	`, skillArgs...)
	if err != nil {
		return reporting.Overview{}, err
	}
	defer skillRows.Close()
	for skillRows.Next() {
		var item reporting.SkillAggregate
		if err = skillRows.Scan(
			&item.SkillID, &item.SkillName, &item.EvidenceCount, &item.AffectedStudents, &item.Mastery,
		); err != nil {
			return reporting.Overview{}, err
		}
		item.EvidenceStatus = reporting.ClassifySkillEvidence(item.EvidenceCount, item.Mastery)
		out.WeakestSkills = append(out.WeakestSkills, item)
	}
	if err = skillRows.Err(); err != nil {
		return reporting.Overview{}, err
	}
	return out, nil
}

func (r *ReportRepository) Results(
	ctx context.Context,
	scope reporting.ResolvedScope,
	query reporting.Query,
	page, limit int,
) (reporting.ResultPage, error) {
	return r.resultPage(ctx, scope, query, page, limit)
}

func (r *ReportRepository) resultPage(
	ctx context.Context,
	scope reporting.ResolvedScope,
	query reporting.Query,
	page, limit int,
) (reporting.ResultPage, error) {
	scopeClause, args := resultScopeClause(scope, query, 1)
	base := `
		FROM assessment_results r
		JOIN assessment_attempts a ON a.id=r.attempt_id
		` + reportAttemptVersionJoin(scope) + `
		JOIN users u ON u.id=r.student_id
		WHERE 1=1
	` + scopeClause
	var total int
	if err := r.db.QueryRow(ctx, "SELECT count(*)::int "+base, args...).Scan(&total); err != nil {
		return reporting.ResultPage{}, err
	}
	limitParam := len(args) + 1
	offsetParam := len(args) + 2
	listArgs := append(append([]any{}, args...), limit, (page-1)*limit)
	rows, err := r.db.Query(ctx, `
		SELECT r.attempt_id::text,r.student_id::text,u.name,COALESCE(r.assessment_id::text,''),COALESCE(r.assessment_version,0),
		       v.title,COALESCE(v.path_id::text,''),COALESCE(v.subject_id::text,''),r.score::float8,r.passed,
		       r.correct_answers,r.wrong_answers,r.unanswered,r.time_spent_seconds,r.finalized_at
	`+base+`
		ORDER BY r.finalized_at DESC,r.attempt_id DESC
		LIMIT $`+strconv.Itoa(limitParam)+` OFFSET $`+strconv.Itoa(offsetParam), listArgs...)
	if err != nil {
		return reporting.ResultPage{}, err
	}
	defer rows.Close()
	out := reporting.ResultPage{Items: []reporting.ResultItem{}, Page: page, Limit: limit, Total: total}
	for rows.Next() {
		var item reporting.ResultItem
		if err = rows.Scan(
			&item.AttemptID, &item.StudentID, &item.StudentName, &item.AssessmentID, &item.AssessmentVersion,
			&item.Title, &item.PathID, &item.SubjectID, &item.Score, &item.Passed,
			&item.CorrectAnswers, &item.WrongAnswers, &item.Unanswered, &item.TimeSpentSeconds, &item.FinalizedAt,
		); err != nil {
			return out, err
		}
		out.Items = append(out.Items, item)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	out.HasMore = (page-1)*limit+len(out.Items) < total
	return out, nil
}

func (r *ReportRepository) ExportResults(
	ctx context.Context,
	scope reporting.ResolvedScope,
	query reporting.Query,
	limit int,
) ([]reporting.ResultItem, int, error) {
	page, err := r.resultPage(ctx, scope, query, 1, limit)
	if err != nil {
		return nil, 0, err
	}
	return page.Items, page.Total, nil
}
