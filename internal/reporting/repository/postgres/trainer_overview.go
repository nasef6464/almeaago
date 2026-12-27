package postgres

import (
	"context"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

func (r *ReportRepository) TrainerOverview(
	ctx context.Context,
	actor identity.User,
) (reporting.TrainerOverview, error) {
	out := reporting.TrainerOverview{
		Skills: []reporting.TrainerSkillMastery{},
		Revenue: reporting.TrainerRevenueSummary{
			Available: false,
			Reason:    "لا تتوفر مستحقات مالية معتمدة مسجلة في دفتر العوائد حالياً.",
		},
	}

	if err := r.db.QueryRow(ctx, `
		SELECT
			count(*)::int,
			count(*) FILTER (WHERE workflow_status = 'draft')::int,
			count(*) FILTER (WHERE workflow_status = 'pending_review')::int,
			count(*) FILTER (WHERE workflow_status = 'approved')::int,
			count(*) FILTER (WHERE workflow_status = 'rejected')::int
		FROM courses
		WHERE owner_user_id = $1::uuid OR assigned_teacher_id = $1::uuid
	`, actor.ID).Scan(
		&out.Courses.Total,
		&out.Courses.Draft,
		&out.Courses.PendingReview,
		&out.Courses.Approved,
		&out.Courses.Rejected,
	); err != nil {
		return reporting.TrainerOverview{}, err
	}

	if err := r.db.QueryRow(ctx, `
		SELECT count(DISTINCT ce.user_id)::int
		FROM commerce_entitlements ce
		JOIN commerce_products cp ON cp.id = ce.product_id
		LEFT JOIN commerce_packages pkg ON pkg.product_id = cp.id
		LEFT JOIN commerce_package_items cpi ON cpi.package_id = pkg.id AND cpi.scope_type = 'course'
		JOIN courses c ON c.id = COALESCE(cp.course_id, cpi.course_id)
		WHERE ce.status = 'active'
		  AND ce.subject_type = 'user'
		  AND ce.user_id IS NOT NULL
		  AND (ce.expires_at IS NULL OR ce.expires_at > now())
		  AND (c.owner_user_id = $1::uuid OR c.assigned_teacher_id = $1::uuid)
	`, actor.ID).Scan(&out.EnrolledStudents); err != nil {
		return reporting.TrainerOverview{}, err
	}

	var totalProgress, completedProgress int
	if err := r.db.QueryRow(ctx, `
		SELECT
			count(*)::int,
			count(*) FILTER (WHERE lp.status = 'completed')::int
		FROM lesson_progress lp
		JOIN courses c ON c.id = lp.course_id
		WHERE lp.context_type = 'course'
		  AND (c.owner_user_id = $1::uuid OR c.assigned_teacher_id = $1::uuid)
	`, actor.ID).Scan(&totalProgress, &completedProgress); err != nil {
		return reporting.TrainerOverview{}, err
	}
	if totalProgress > 0 {
		rate := float64(completedProgress) / float64(totalProgress) * 100
		out.CompletionRate = &rate
	}
	out.CompletedLessons = completedProgress

	var resultCount int
	var avgScore *float64
	if err := r.db.QueryRow(ctx, `
		SELECT
			count(a.id)::int,
			count(r.attempt_id) FILTER (WHERE r.passed)::int,
			count(r.attempt_id)::int,
			avg(r.score)::float8
		FROM assessment_attempts a
		JOIN assessments asm ON asm.id = a.assessment_id
		LEFT JOIN assessment_results r ON r.attempt_id = a.id
		WHERE asm.owner_user_id = $1::uuid OR asm.assigned_teacher_id = $1::uuid
	`, actor.ID).Scan(&out.QuizAttempts, &out.PassedAttempts, &resultCount, &avgScore); err != nil {
		return reporting.TrainerOverview{}, err
	}
	if resultCount > 0 && avgScore != nil {
		out.AverageQuizScore = avgScore
	}

	if err := r.db.QueryRow(ctx, `
		SELECT
			(SELECT count(*)::int FROM lessons WHERE (owner_user_id = $1::uuid OR assigned_teacher_id = $1::uuid) AND lesson_type IN ('live_youtube','zoom','google_meet','teams')),
			(SELECT count(*)::int FROM assessments WHERE owner_user_id = $1::uuid OR assigned_teacher_id = $1::uuid),
			(SELECT count(*)::int FROM questions WHERE (owner_type = 'teacher' AND owner_id = $1::uuid) OR assigned_teacher_id = $1::uuid)
	`, actor.ID).Scan(&out.LiveSessionsCount, &out.QuizzesCount, &out.QuestionsCount); err != nil {
		return reporting.TrainerOverview{}, err
	}

	rows, err := r.db.Query(ctx, `
		SELECT
			s.id::text,
			s.name,
			count(me.id)::int AS evidence_count,
			COALESCE(avg(CASE WHEN me.is_correct THEN 100.0 ELSE 0.0 END), 0)::float8 AS mastery
		FROM mastery_evidence me
		JOIN mastery_evidence_skills mes ON mes.evidence_id = me.id
		JOIN skills s ON s.id = mes.skill_id
		JOIN subjects sub ON sub.id = s.subject_id
		WHERE me.answered AND (EXISTS (
			SELECT 1 FROM content_trainer_path_scopes ps
			WHERE ps.user_id = $1::uuid AND ps.path_id = sub.path_id
		) OR EXISTS (
			SELECT 1 FROM content_trainer_subject_scopes ss
			WHERE ss.user_id = $1::uuid AND ss.subject_id = sub.id
		))
		GROUP BY s.id, s.name
		ORDER BY count(me.id) DESC, mastery ASC, s.id
		LIMIT 12
	`, actor.ID)
	if err != nil {
		return reporting.TrainerOverview{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var item reporting.TrainerSkillMastery
		if err = rows.Scan(&item.SkillID, &item.SkillName, &item.EvidenceCount, &item.Mastery); err != nil {
			return reporting.TrainerOverview{}, err
		}
		item.Status = reporting.ClassifySkillEvidence(item.EvidenceCount, item.Mastery)
		out.Skills = append(out.Skills, item)
	}
	if err = rows.Err(); err != nil {
		return reporting.TrainerOverview{}, err
	}

	var revenueCount int
	var totalShareMinor *int64
	if err := r.db.QueryRow(ctx, `
		SELECT
			count(*)::int,
			sum(trainer_share_minor)::bigint
		FROM commerce_revenue_entries
		WHERE trainer_user_id = $1::uuid
		  AND allocation_status = 'allocated'
		  AND trainer_share_minor IS NOT NULL
	`, actor.ID).Scan(&revenueCount, &totalShareMinor); err != nil {
		return reporting.TrainerOverview{}, err
	}
	if revenueCount > 0 && totalShareMinor != nil {
		out.Revenue = reporting.TrainerRevenueSummary{
			Available:   true,
			AmountMinor: totalShareMinor,
			Currency:    "SAR",
			Reason:      "محتسبة من سجل توزيع العوائد المعتمد.",
		}
	}

	return out, nil
}
