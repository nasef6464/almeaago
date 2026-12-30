package postgres

import (
	"context"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (r *Repository) StaffSessionHistory(ctx context.Context, f realtime.SessionHistoryFilter) (realtime.SessionHistoryPage, error) {
	const limit = 25
	out := realtime.SessionHistoryPage{Sessions: []realtime.Session{}, Page: f.Page}
	var scope string
	switch f.Role {
	case "admin":
		scope = "TRUE"
	case "teacher":
		scope = teacherRealtimeScopeSQL("classroom_sessions")
	case "supervisor":
		scope = supervisorRealtimeScopeSQL("classroom_sessions")
	case "school_admin":
		scope = directorRealtimeScopeSQL("classroom_sessions")
	default:
		return out, realtime.ErrInvalidInput
	}
	// The fixed actor placeholder is intentionally typed even for platform admin.
	rows, err := r.db.Query(ctx, sessionSelect+`
 WHERE $1::uuid IS NOT NULL AND `+scope+`
 AND school_id=$2::uuid AND status IN ('ended','archived') AND ended_at IS NOT NULL
 AND ($3='' OR class_id=NULLIF($3,'')::uuid)
 AND ($4='' OR subject_id=NULLIF($4,'')::uuid)
 AND ($5=0 OR (ended_at AT TIME ZONE 'Asia/Riyadh')::date >= (now() AT TIME ZONE 'Asia/Riyadh')::date-($5-1))
 AND (NOT $8::boolean OR EXISTS (SELECT 1 FROM classroom_report_snapshots snapshot WHERE snapshot.session_id=classroom_sessions.id))
 ORDER BY ended_at DESC,id DESC LIMIT $6 OFFSET $7`, f.ActorID, f.SchoolID, f.ClassID, f.SubjectID, f.Days, limit+1, (f.Page-1)*limit, f.EvidenceOnly)
	if err != nil {
		return out, err
	}
	items, err := scanSessions(rows, limit+1)
	if err != nil {
		return out, err
	}
	if len(items) > limit {
		out.HasMore = true
		items = items[:limit]
	}
	out.Sessions = items
	return out, nil
}
