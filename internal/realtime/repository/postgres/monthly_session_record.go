package postgres

import (
	"context"
	"math"
	"time"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// visibleMonthlySessions is the single authorization boundary for the
// monthly record: the student themself, an actively linked parent, a
// supervisor whose active scope covers the session school/class, or a
// school director with SCHOOL_SMART_CLASSROOM_VIEW on that school.
// Platform admin may read any record. Only ended/archived classroom
// sessions in the period are visible; assessment and independent-work
// tables are never read here.
const visibleMonthlySessions = `
WITH visible AS (
	SELECT s.id, s.school_id, s.class_id, s.subject_id, s.started_at, s.ended_at,
	       p.attendance_status, p.joined_at
	FROM classroom_sessions s
	JOIN classroom_participants p
	  ON p.session_id = s.id AND p.student_id = $2::uuid
	WHERE s.status IN ('ended','archived')
	  AND s.started_at >= $3 AND s.started_at < $4
	  AND (
	    $5::boolean
	    OR ($6::boolean AND $1::uuid = $2::uuid)
	    OR ($7::boolean AND EXISTS (
	      SELECT 1 FROM parent_student_relationships rel
	      WHERE rel.parent_user_id = $1::uuid
	        AND rel.student_user_id = $2::uuid
	        AND rel.status = 'active'
	        AND (rel.school_id IS NULL OR rel.school_id = s.school_id)
	    ))
	    OR ($8::boolean AND EXISTS (
	      SELECT 1 FROM school_supervisor_scopes scope
	      WHERE scope.supervisor_user_id = $1::uuid
	        AND scope.school_id = s.school_id
	        AND scope.status = 'active'
	        AND (scope.scope_type = 'school'
	             OR (scope.scope_type = 'class' AND scope.class_id = s.class_id))
	    ))
	    OR ($9::boolean AND EXISTS (
	      SELECT 1 FROM school_memberships sm
	      WHERE sm.user_id = $1::uuid
	        AND sm.school_id = s.school_id
	        AND sm.role = 'school_admin'
	        AND sm.status = 'active'
	        AND EXISTS (
	          SELECT 1 FROM school_membership_permissions perm
	          WHERE perm.membership_id = sm.id
	            AND perm.permission = 'SCHOOL_SMART_CLASSROOM_VIEW'
	        )
	    ))
	  )
)
`

func monthlyAccuracy(answered, correct int) *float64 {
	if answered <= 0 {
		return nil
	}
	value := math.Round(float64(correct)/float64(answered)*1000) / 10
	return &value
}

func (r *Repository) MonthlySessionRecord(
	ctx context.Context,
	actorID string,
	actorRoles []string,
	studentID string,
	from, to time.Time,
) (realtime.MonthlySessionRecord, error) {
	roles := map[string]bool{}
	for _, role := range actorRoles {
		roles[role] = true
	}
	args := []any{
		actorID, studentID, from, to,
		roles["admin"], roles["student"], roles["parent"],
		roles["supervisor"], roles["school_admin"],
	}

	// Authorization independent of whether the month has sessions, so an
	// authorized empty month is an empty record and everyone else is 404.
	var authorized bool
	err := r.db.QueryRow(ctx, `
		SELECT
		  $3::boolean
		  OR ($4::boolean AND $1::uuid = $2::uuid)
		  OR ($5::boolean AND EXISTS (
		    SELECT 1 FROM parent_student_relationships rel
		    WHERE rel.parent_user_id = $1::uuid AND rel.student_user_id = $2::uuid
		      AND rel.status = 'active'
		  ))
		  OR ($6::boolean AND EXISTS (
		    SELECT 1 FROM school_supervisor_scopes scope
		    JOIN school_memberships learner
		      ON learner.school_id = scope.school_id
		     AND learner.user_id = $2::uuid
		     AND learner.role = 'student' AND learner.status = 'active'
		    WHERE scope.supervisor_user_id = $1::uuid AND scope.status = 'active'
		      AND (scope.scope_type = 'school' OR EXISTS (
		        SELECT 1 FROM class_memberships cm
		        WHERE cm.class_id = scope.class_id AND cm.user_id = $2::uuid
		          AND cm.status = 'active'
		      ))
		  ))
		  OR ($7::boolean AND EXISTS (
		    SELECT 1 FROM school_memberships sm
		    JOIN school_memberships learner
		      ON learner.school_id = sm.school_id
		     AND learner.user_id = $2::uuid
		     AND learner.role = 'student' AND learner.status = 'active'
		    WHERE sm.user_id = $1::uuid AND sm.role = 'school_admin'
		      AND sm.status = 'active'
		      AND EXISTS (
		        SELECT 1 FROM school_membership_permissions perm
		        WHERE perm.membership_id = sm.id
		          AND perm.permission = 'SCHOOL_SMART_CLASSROOM_VIEW'
		      )
		  ))
	`, actorID, studentID, roles["admin"], roles["student"], roles["parent"],
		roles["supervisor"], roles["school_admin"]).Scan(&authorized)
	if err != nil {
		return realtime.MonthlySessionRecord{}, mapError(err)
	}
	if !authorized {
		return realtime.MonthlySessionRecord{}, realtime.ErrNotFound
	}

	out := realtime.MonthlySessionRecord{
		StudentID: studentID, PeriodStart: from, PeriodEnd: to,
		Sessions:   []realtime.MonthlySessionEntry{},
		Skills:     []realtime.MonthlySessionSkill{},
		DailyTrend: []realtime.MonthlySessionDay{},
	}

	err = r.db.QueryRow(ctx, visibleMonthlySessions+`
		SELECT
		  count(*) FILTER (WHERE joined_at IS NOT NULL)::int,
		  count(*) FILTER (WHERE attendance_status = 'present')::int,
		  count(*) FILTER (WHERE attendance_status = 'late')::int,
		  count(*) FILTER (WHERE attendance_status = 'absent')::int,
		  count(*) FILTER (WHERE attendance_status = 'excused')::int,
		  COALESCE((SELECT count(*) FROM classroom_responses resp
		            JOIN visible v ON v.id = resp.session_id
		            WHERE resp.student_id = $2::uuid), 0)::int,
		  COALESCE((SELECT count(*) FROM classroom_responses resp
		            JOIN visible v ON v.id = resp.session_id
		            WHERE resp.student_id = $2::uuid AND resp.is_correct), 0)::int
		FROM visible
	`, args...).Scan(
		&out.SessionsAttended, &out.PresentCount, &out.LateCount,
		&out.AbsentCount, &out.ExcusedCount,
		&out.QuestionsAnswered, &out.CorrectAnswers,
	)
	if err != nil {
		return realtime.MonthlySessionRecord{}, mapError(err)
	}
	out.Accuracy = monthlyAccuracy(out.QuestionsAnswered, out.CorrectAnswers)

	sessionRows, err := r.db.Query(ctx, visibleMonthlySessions+`
		SELECT v.id::text, v.started_at, v.ended_at,
		       COALESCE(sub.name, ''), COALESCE(cls.name, ''), v.attendance_status,
		       count(resp.student_id)::int,
		       count(resp.student_id) FILTER (WHERE resp.is_correct)::int
		FROM visible v
		LEFT JOIN subjects sub ON sub.id = v.subject_id
		LEFT JOIN classes cls ON cls.id = v.class_id
		LEFT JOIN classroom_responses resp
		  ON resp.session_id = v.id AND resp.student_id = $2::uuid
		GROUP BY v.id, v.started_at, v.ended_at, sub.name, cls.name, v.attendance_status
		ORDER BY v.started_at DESC, v.id DESC
		LIMIT 100
	`, args...)
	if err != nil {
		return realtime.MonthlySessionRecord{}, mapError(err)
	}
	for sessionRows.Next() {
		var entry realtime.MonthlySessionEntry
		if err = sessionRows.Scan(
			&entry.SessionID, &entry.StartedAt, &entry.EndedAt,
			&entry.SubjectName, &entry.ClassName, &entry.AttendanceStatus,
			&entry.Answered, &entry.Correct,
		); err != nil {
			sessionRows.Close()
			return realtime.MonthlySessionRecord{}, err
		}
		entry.Accuracy = monthlyAccuracy(entry.Answered, entry.Correct)
		out.Sessions = append(out.Sessions, entry)
	}
	if err = sessionRows.Err(); err != nil {
		sessionRows.Close()
		return realtime.MonthlySessionRecord{}, err
	}
	sessionRows.Close()

	// Main skill links only, so one answered question is not counted once
	// per secondary link. No question text, options, or keys are selected.
	skillRows, err := r.db.Query(ctx, visibleMonthlySessions+`
		SELECT sk.id::text, sk.name,
		       count(*)::int,
		       count(*) FILTER (WHERE resp.is_correct)::int,
		       count(DISTINCT resp.session_id)::int,
		       max(v.started_at)
		FROM visible v
		JOIN classroom_responses resp
		  ON resp.session_id = v.id AND resp.student_id = $2::uuid
		JOIN classroom_questions cq
		  ON cq.session_id = resp.session_id AND cq.ordinal = resp.question_ordinal
		JOIN question_skill_links link
		  ON link.question_id = cq.question_id AND link.relation_type = 'main'
		JOIN skills sk ON sk.id = link.skill_id
		GROUP BY sk.id, sk.name
		ORDER BY count(*) DESC, sk.name
		LIMIT 50
	`, args...)
	if err != nil {
		return realtime.MonthlySessionRecord{}, mapError(err)
	}
	for skillRows.Next() {
		var skill realtime.MonthlySessionSkill
		if err = skillRows.Scan(
			&skill.SkillID, &skill.SkillName, &skill.Answered,
			&skill.Correct, &skill.Sessions, &skill.LastSeen,
		); err != nil {
			skillRows.Close()
			return realtime.MonthlySessionRecord{}, err
		}
		skill.Accuracy = monthlyAccuracy(skill.Answered, skill.Correct)
		out.Skills = append(out.Skills, skill)
	}
	if err = skillRows.Err(); err != nil {
		skillRows.Close()
		return realtime.MonthlySessionRecord{}, err
	}
	skillRows.Close()

	trendRows, err := r.db.Query(ctx, visibleMonthlySessions+`
		SELECT to_char(v.started_at AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM-DD'),
		       count(DISTINCT v.id)::int,
		       count(resp.student_id)::int,
		       count(resp.student_id) FILTER (WHERE resp.is_correct)::int
		FROM visible v
		LEFT JOIN classroom_responses resp
		  ON resp.session_id = v.id AND resp.student_id = $2::uuid
		WHERE v.joined_at IS NOT NULL
		GROUP BY 1
		ORDER BY 1
		LIMIT 31
	`, args...)
	if err != nil {
		return realtime.MonthlySessionRecord{}, mapError(err)
	}
	for trendRows.Next() {
		var day realtime.MonthlySessionDay
		if err = trendRows.Scan(&day.Date, &day.Sessions, &day.Answered, &day.Correct); err != nil {
			trendRows.Close()
			return realtime.MonthlySessionRecord{}, err
		}
		day.Accuracy = monthlyAccuracy(day.Answered, day.Correct)
		out.DailyTrend = append(out.DailyTrend, day)
	}
	if err = trendRows.Err(); err != nil {
		trendRows.Close()
		return realtime.MonthlySessionRecord{}, err
	}
	trendRows.Close()
	return out, nil
}
