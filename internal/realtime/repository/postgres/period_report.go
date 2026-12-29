package postgres

import (
	"context"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// Use immutable session snapshots, one scoped aggregate query per requested
// page (not one request per student or class). Old snapshots do not supply
// fabricated individual accuracy. A class/subject/teacher row remains separate.
func (r *Repository) PeriodReport(ctx context.Context, f realtime.PeriodReportFilter) (realtime.PeriodReport, error) {
	result := realtime.PeriodReport{Rows: []realtime.PeriodReportRow{}, Page: f.Page, Days: f.Days}
	if (f.Days != 30 && f.Days != 60) || f.Page < 1 || f.Page > 1000 || f.SchoolID == "" {
		return result, realtime.ErrInvalidInput
	}
	scope := ""
	switch f.Role {
	case "teacher":
		scope = teacherRealtimeScopeSQL("cs")
	case "supervisor":
		scope = supervisorRealtimeScopeSQL("cs")
	case "school_admin":
		scope = directorRealtimeScopeSQL("cs") + ` AND EXISTS(
	SELECT 1 FROM school_memberships detailed
	JOIN school_membership_permissions p ON p.membership_id=detailed.id
	WHERE detailed.school_id=cs.school_id AND detailed.user_id=$1::uuid
	  AND detailed.role='school_admin' AND detailed.status='active'
	  AND p.permission='SCHOOL_REPORTS_DETAILED_VIEW'
	)`
	case "admin":
		scope = "$1::uuid IS NOT NULL"
	default:
		return result, realtime.ErrInvalidInput
	}
	const pageSize = 50
	rows, err := r.db.Query(ctx, `
        WITH scoped AS MATERIALIZED (
          SELECT cs.id,cs.class_id,cs.subject_id,cs.teacher_id,sn.snapshot
          FROM classroom_sessions cs JOIN classroom_report_snapshots sn ON sn.session_id=cs.id
          WHERE cs.school_id=$2::uuid AND cs.status IN ('ended','archived')
            AND sn.finalized_at>=now()-make_interval(days=>$5)
            AND ($3='' OR cs.class_id=NULLIF($3,'')::uuid)
            AND ($4='' OR cs.subject_id=NULLIF($4,'')::uuid)
            AND ($8='' OR (sn.snapshot->'attendance') @> jsonb_build_array(jsonb_build_object('studentId',$8::text)))
            AND `+scope+`
        ), attendance AS (
          SELECT s.id,s.class_id,s.subject_id,s.teacher_id,
                 a."studentId" AS student_id,a."studentName" AS student_name,a."joinedAt" AS joined_at,(s.snapshot ? 'studentResponses') AS evidence
          FROM scoped s CROSS JOIN LATERAL jsonb_to_recordset(COALESCE(s.snapshot->'attendance','[]'::jsonb))
             AS a("studentId" text,"studentName" text,"joinedAt" timestamptz)
          WHERE ($8='' OR a."studentId"=$8)
        ), questions AS (
          SELECT s.id,q.ordinal,q."publishedAt" AS published_at
          FROM scoped s CROSS JOIN LATERAL jsonb_to_recordset(COALESCE(s.snapshot->'questions','[]'::jsonb))
              AS q(ordinal int,"publishedAt" timestamptz)
          WHERE s.snapshot ? 'studentResponses'
        ), responses AS (
          SELECT s.id,x."studentId" AS student_id,x.ordinal,x.correct
          FROM scoped s CROSS JOIN LATERAL jsonb_to_recordset(COALESCE(s.snapshot->'studentResponses','[]'::jsonb))
             AS x("studentId" text,ordinal int,correct boolean)
          WHERE ($8='' OR x."studentId"=$8)
        ), per_session AS (
          SELECT a.id,a.class_id,a.subject_id,a.teacher_id,a.student_id,a.student_name,a.joined_at,a.evidence,
            count(r.ordinal)::int AS answered,count(r.ordinal) FILTER(WHERE r.correct)::int AS correct,
            count(q.ordinal) FILTER(WHERE r.ordinal IS NULL AND q.published_at>=a.joined_at)::int AS unanswered
          FROM attendance a
          LEFT JOIN questions q ON q.id=a.id
          LEFT JOIN responses r ON r.id=a.id AND r.student_id=a.student_id AND r.ordinal=q.ordinal
          GROUP BY a.id,a.class_id,a.subject_id,a.teacher_id,a.student_id,a.student_name,a.joined_at,a.evidence
        ), grouped AS (
          SELECT student_id,max(student_name) AS student_name,class_id,subject_id,teacher_id,
            count(*)::int AS sessions,count(joined_at)::int AS joined,
            count(*) FILTER(WHERE evidence)::int AS evidence_sessions,
            sum(answered)::int AS answered,sum(correct)::int AS correct,sum(unanswered)::int AS unanswered
          FROM per_session GROUP BY student_id,class_id,subject_id,teacher_id
        )
        SELECT g.student_id,COALESCE(g.student_name,''),g.class_id::text,c.name,
          g.subject_id::text,sub.name,g.teacher_id::text,u.name,
          g.sessions,g.joined,g.evidence_sessions,g.answered,g.correct,g.unanswered
        FROM grouped g JOIN classes c ON c.id=g.class_id
        JOIN subjects sub ON sub.id=g.subject_id JOIN users u ON u.id=g.teacher_id
        ORDER BY g.student_name,g.student_id,g.class_id,g.subject_id,g.teacher_id
        LIMIT $6 OFFSET $7
    `, f.ActorID, f.SchoolID, f.ClassID, f.SubjectID, f.Days, pageSize+1, (f.Page-1)*pageSize, f.StudentID)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var row realtime.PeriodReportRow
		if err = rows.Scan(&row.StudentID, &row.StudentName, &row.ClassID, &row.ClassName, &row.SubjectID, &row.SubjectName, &row.TeacherID, &row.TeacherName, &row.Sessions, &row.Joined, &row.EvidenceSessions, &row.Answered, &row.Correct, &row.Unanswered); err != nil {
			return result, err
		}
		if len(result.Rows) == pageSize {
			result.HasMore = true
			break
		}
		result.Rows = append(result.Rows, row)
	}
	return result, rows.Err()
}
