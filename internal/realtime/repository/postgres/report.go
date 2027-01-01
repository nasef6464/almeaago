package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"time"

	"github.com/jackc/pgx/v5"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

type reportQuestion struct {
	Ordinal         int
	QuestionID      string
	QuestionVersion int
	Answered        int
	Correct         int
	Wrong           int
	Unanswered      int
	Distribution    map[string]int
	SkillIDs        []string
	BatchID         string
	PublishedAt     *time.Time
}

func (r *Repository) FinalizeSession(
	ctx context.Context,
	sessionID, actorID string,
	rosterIDs []string,
) (realtime.ReportSnapshot, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return realtime.ReportSnapshot{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	session, err := scanSession(tx.QueryRow(ctx, sessionSelect+` WHERE id=$1::uuid FOR UPDATE`, sessionID))
	if err != nil {
		return realtime.ReportSnapshot{}, mapError(err)
	}
	if session.Status == realtime.SessionEnded || session.Status == realtime.SessionArchived {
		report, reportErr := getReportTx(ctx, tx, sessionID)
		if reportErr != nil {
			return realtime.ReportSnapshot{}, reportErr
		}
		if err = tx.Commit(ctx); err != nil {
			return realtime.ReportSnapshot{}, err
		}
		return report, nil
	}
	if session.Status != realtime.SessionLive {
		return realtime.ReportSnapshot{}, realtime.ErrConflict
	}

	now := time.Now().UTC()
	if err = r.finalizeLiveTx(ctx, tx, session, actorID, rosterIDs, "realtime.classroom.end", now); err != nil {
		return realtime.ReportSnapshot{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return realtime.ReportSnapshot{}, err
	}
	return r.GetReport(ctx, sessionID)
}

// finalizeLiveTx ends one live session inside an open transaction: closes
// batches/polls, freezes the report snapshot and audits. Shared by the
// teacher end action and stale-session auto-close on start.
func (r *Repository) finalizeLiveTx(
	ctx context.Context,
	tx pgx.Tx,
	session realtime.Session,
	actorID string,
	rosterIDs []string,
	action string,
	now time.Time,
) error {
	var err error
	if _, err = tx.Exec(ctx, `
		UPDATE classroom_batches
		SET ended_at=COALESCE(ended_at,$2)
		WHERE session_id=$1::uuid AND started_at IS NOT NULL
	`, session.ID, now); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `
		UPDATE classroom_polls
		SET status='closed',closed_at=COALESCE(closed_at,$2)
		WHERE session_id=$1::uuid AND status='active'
	`, session.ID, now); err != nil {
		return mapError(err)
	}
	if _, err = tx.Exec(ctx, `
		UPDATE classroom_sessions
		SET status='ended',active_batch_id=NULL,active_question_ordinal=NULL,
		    ended_at=$2,revision=revision+1,updated_at=$2
		WHERE id=$1::uuid
	`, session.ID, now); err != nil {
		return mapError(err)
	}
	session.Status = realtime.SessionEnded
	session.EndedAt = &now
	session.ActiveBatchID = ""
	session.ActiveQuestionOrdinal = nil

	payload, err := buildReportTx(ctx, tx, session, rosterIDs)
	if err != nil {
		return err
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `
		INSERT INTO classroom_report_snapshots(session_id,snapshot,finalized_at)
		VALUES($1::uuid,$2::jsonb,$3)
		ON CONFLICT(session_id) DO NOTHING
	`, session.ID, raw, now); err != nil {
		return mapError(err)
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorID,
		Action:       action,
		ResourceType: "classroom_session",
		ResourceID:   session.ID,
		Metadata: map[string]any{
			"expectedRoster": len(uniqueStrings(rosterIDs)),
		},
	}); err != nil {
		return err
	}
	return nil
}

func (r *Repository) GetReport(
	ctx context.Context,
	sessionID string,
) (realtime.ReportSnapshot, error) {
	var out realtime.ReportSnapshot
	var raw []byte
	err := r.db.QueryRow(ctx, `
		SELECT session_id::text,snapshot,finalized_at
		FROM classroom_report_snapshots
		WHERE session_id=$1::uuid
	`, sessionID).Scan(&out.SessionID, &raw, &out.FinalizedAt)
	if err != nil {
		return realtime.ReportSnapshot{}, mapError(err)
	}
	out.Snapshot = json.RawMessage(raw)
	return out, nil
}

func getReportTx(
	ctx context.Context,
	tx pgx.Tx,
	sessionID string,
) (realtime.ReportSnapshot, error) {
	var out realtime.ReportSnapshot
	var raw []byte
	err := tx.QueryRow(ctx, `
		SELECT session_id::text,snapshot,finalized_at
		FROM classroom_report_snapshots
		WHERE session_id=$1::uuid
	`, sessionID).Scan(&out.SessionID, &raw, &out.FinalizedAt)
	if err != nil {
		return realtime.ReportSnapshot{}, mapError(err)
	}
	out.Snapshot = json.RawMessage(raw)
	return out, nil
}

func buildReportTx(
	ctx context.Context,
	tx pgx.Tx,
	session realtime.Session,
	rosterIDs []string,
) (map[string]any, error) {
	rosterIDs = uniqueStrings(rosterIDs)

	participants, err := loadReportParticipants(ctx, tx, session.ID)
	if err != nil {
		return nil, err
	}
	// The roster at closure may omit a learner who participated before
	// transferring/leaving. Recorded attendance remains session history; never
	// discard an actual answer or count it without an individual evidence row.
	seen := make(map[string]struct{}, len(rosterIDs))
	for _, id := range rosterIDs {
		seen[id] = struct{}{}
	}
	historical := make([]string, 0)
	for id := range participants {
		if _, exists := seen[id]; !exists {
			historical = append(historical, id)
		}
	}
	sort.Strings(historical)
	rosterIDs = append(rosterIDs, historical...)
	studentNames, err := loadReportStudentNames(ctx, tx, rosterIDs)
	if err != nil {
		return nil, err
	}
	attendance, counts := buildReportAttendance(rosterIDs, participants, studentNames)

	questions, index, err := loadReportQuestions(ctx, tx, session.ID)
	if err != nil {
		return nil, err
	}
	if err = loadReportDistributions(ctx, tx, session.ID, questions, index); err != nil {
		return nil, err
	}
	batches, err := loadReportBatches(ctx, tx, session.ID, questions)
	if err != nil {
		return nil, err
	}
	questionPayload, totalResponses, totalCorrect := buildReportQuestionPayload(questions)
	responses, err := loadStudentReportResponses(ctx, tx, session.ID)
	if err != nil {
		return nil, err
	}

	expected := len(rosterIDs)
	return map[string]any{
		"sessionId":       session.ID,
		"schoolId":        session.SchoolID,
		"classId":         session.ClassID,
		"subjectId":       session.SubjectID,
		"teacherId":       session.TeacherID,
		"status":          realtime.SessionEnded,
		"startedAt":       session.StartedAt,
		"endedAt":         session.EndedAt,
		"durationMinutes": reportDurationMinutes(session),
		"roster": map[string]any{
			"expected":          expected,
			"joined":            counts.joined,
			"absentFromSession": maxInt(0, expected-counts.joined),
			"present":           counts.present,
			"late":              counts.late,
			"absent":            counts.absent,
			"excused":           counts.excused,
		},
		"attendance":       attendance,
		"studentResponses": responses,
		"batches":          batches,
		"questions":        questionPayload,
		"totals": map[string]any{
			"responses": totalResponses,
			"correct":   totalCorrect,
		},
	}, nil
}

type reportRosterCounts struct {
	joined  int
	present int
	late    int
	absent  int
	excused int
}

func loadReportParticipants(
	ctx context.Context,
	tx pgx.Tx,
	sessionID string,
) (map[string]realtime.Participant, error) {
	participantRows, err := tx.Query(ctx, `
		SELECT
			student_id::text,joined_at,COALESCE(joined_method,''),attendance_status,
			COALESCE(attendance_overridden_by::text,''),attendance_overridden_at
		FROM classroom_participants
		WHERE session_id=$1::uuid
		ORDER BY student_id
	`, sessionID)
	if err != nil {
		return nil, err
	}
	participants := map[string]realtime.Participant{}
	for participantRows.Next() {
		var item realtime.Participant
		if err = participantRows.Scan(
			&item.StudentID,
			&item.JoinedAt,
			&item.JoinedMethod,
			&item.AttendanceStatus,
			&item.AttendanceOverriddenBy,
			&item.AttendanceOverriddenAt,
		); err != nil {
			participantRows.Close()
			return nil, err
		}
		participants[item.StudentID] = item
	}
	if err = participantRows.Err(); err != nil {
		participantRows.Close()
		return nil, err
	}
	participantRows.Close()
	return participants, nil
}

func loadReportStudentNames(
	ctx context.Context,
	tx pgx.Tx,
	rosterIDs []string,
) (map[string]string, error) {
	studentNames := map[string]string{}
	if len(rosterIDs) == 0 {
		return studentNames, nil
	}
	// Roster ids come from SmartClassroomRoster (u.id::text), so valid ids are
	// canonical UUID text. Values that could not match the old id::text
	// predicate are ignored instead of turning into a uuid cast error.
	matchableIDs := make([]string, 0, len(rosterIDs))
	for _, id := range rosterIDs {
		if isCanonicalUUID(id) {
			matchableIDs = append(matchableIDs, id)
		}
	}
	if len(matchableIDs) == 0 {
		return studentNames, nil
	}
	nameRows, err := tx.Query(ctx, `
			SELECT id::text, name
			FROM users
			WHERE id = ANY($1::uuid[])
		`, matchableIDs)
	if err != nil {
		return nil, err
	}
	for nameRows.Next() {
		var uid, uname string
		if scanErr := nameRows.Scan(&uid, &uname); scanErr != nil {
			nameRows.Close()
			return nil, scanErr
		}
		studentNames[uid] = uname
	}
	if err = nameRows.Err(); err != nil {
		nameRows.Close()
		return nil, err
	}
	nameRows.Close()
	return studentNames, nil
}

func buildReportAttendance(
	rosterIDs []string,
	participants map[string]realtime.Participant,
	studentNames map[string]string,
) ([]map[string]any, reportRosterCounts) {
	var counts reportRosterCounts
	attendance := make([]map[string]any, 0, len(rosterIDs))
	for _, studentID := range rosterIDs {
		item, exists := participants[studentID]
		status := realtime.AttendanceAbsent
		var joinedAt *time.Time
		joinedMethod := ""
		overrideBy := ""
		var overrideAt *time.Time
		if exists {
			status = item.AttendanceStatus
			joinedAt = item.JoinedAt
			joinedMethod = item.JoinedMethod
			overrideBy = item.AttendanceOverriddenBy
			overrideAt = item.AttendanceOverriddenAt
			if item.JoinedAt != nil {
				counts.joined++
			}
		}
		switch status {
		case realtime.AttendancePresent:
			counts.present++
		case realtime.AttendanceLate:
			counts.late++
		case realtime.AttendanceExcused:
			counts.excused++
		default:
			counts.absent++
		}
		attendance = append(attendance, map[string]any{
			"studentId":              studentID,
			"studentName":            studentNames[studentID],
			"status":                 status,
			"joinedAt":               joinedAt,
			"joinedMethod":           joinedMethod,
			"attendanceOverriddenBy": overrideBy,
			"attendanceOverriddenAt": overrideAt,
		})
	}
	return attendance, counts
}

func loadReportQuestions(
	ctx context.Context,
	tx pgx.Tx,
	sessionID string,

) ([]reportQuestion, map[int]int, error) {
	rows, err := tx.Query(ctx, `
		SELECT
			q.ordinal,q.question_id::text,q.question_version,q.batch_id::text,q.published_at,
			count(r.student_id)::int,
			count(r.student_id) FILTER (WHERE r.is_correct)::int,
			(
				SELECT count(*)::int
				FROM classroom_participants p
				WHERE p.session_id=q.session_id AND p.joined_at<=q.published_at
				AND NOT EXISTS (
					SELECT 1 FROM classroom_responses individual
					WHERE individual.session_id=p.session_id
					  AND individual.student_id=p.student_id
					  AND individual.question_ordinal=q.ordinal
				)
			),
			ARRAY(
				SELECT links.skill_id::text FROM (
					SELECT skill_id FROM question_version_taxonomy_skills
					WHERE question_id=q.question_id AND question_version=q.question_version
					UNION ALL
					SELECT skill_id FROM question_skill_links
					WHERE question_id=q.question_id AND q.question_version=current_question.current_version
					AND NOT EXISTS (SELECT 1 FROM question_version_taxonomy saved
					  WHERE saved.question_id=q.question_id AND saved.question_version=q.question_version)
				) links ORDER BY links.skill_id
			)::text[]
		FROM classroom_questions q
		JOIN questions current_question ON current_question.id=q.question_id
		LEFT JOIN classroom_responses r
		  ON r.session_id=q.session_id AND r.question_ordinal=q.ordinal
		WHERE q.session_id=$1::uuid AND q.published_at IS NOT NULL
		GROUP BY q.session_id,q.ordinal,q.question_id,q.question_version,q.batch_id,q.published_at,current_question.current_version
		ORDER BY q.ordinal
	`, sessionID)
	if err != nil {
		return nil, nil, err
	}
	defer rows.Close()

	questions := []reportQuestion{}
	index := map[int]int{}
	for rows.Next() {
		var q reportQuestion
		if err = rows.Scan(
			&q.Ordinal, &q.QuestionID, &q.QuestionVersion, &q.BatchID, &q.PublishedAt, &q.Answered, &q.Correct, &q.Unanswered, &q.SkillIDs,
		); err != nil {
			return nil, nil, err
		}
		if q.SkillIDs == nil {
			q.SkillIDs = []string{}
		}
		q.Wrong = q.Answered - q.Correct
		q.Distribution = map[string]int{}
		index[q.Ordinal] = len(questions)
		questions = append(questions, q)
	}
	if err = rows.Err(); err != nil {
		return nil, nil, err
	}
	return questions, index, nil
}

func loadReportDistributions(
	ctx context.Context,
	tx pgx.Tx,
	sessionID string,
	questions []reportQuestion,
	index map[int]int,
) error {
	distRows, err := tx.Query(ctx, `
		SELECT question_ordinal,selected_option_index,count(*)::int
		FROM classroom_responses
		WHERE session_id=$1::uuid
		GROUP BY question_ordinal,selected_option_index
		ORDER BY question_ordinal,selected_option_index
	`, sessionID)
	if err != nil {
		return err
	}
	defer distRows.Close()
	for distRows.Next() {
		var ordinal, option, count int
		if err = distRows.Scan(&ordinal, &option, &count); err != nil {
			return err
		}
		if i, ok := index[ordinal]; ok {
			questions[i].Distribution[fmt.Sprint(option)] = count
		}
	}
	if err = distRows.Err(); err != nil {
		return err
	}
	return nil
}

func loadReportBatches(
	ctx context.Context,
	tx pgx.Tx,
	sessionID string,
	questions []reportQuestion,
) ([]map[string]any, error) {
	batchRows, err := tx.Query(ctx, `
		SELECT id::text,batch_number,label,started_at,ended_at
		FROM classroom_batches
		WHERE session_id=$1::uuid
		ORDER BY batch_number
	`, sessionID)
	if err != nil {
		return nil, err
	}
	defer batchRows.Close()
	batches := []map[string]any{}
	for batchRows.Next() {
		var id, label string
		var number int
		var startedAt, endedAt *time.Time
		if err = batchRows.Scan(&id, &number, &label, &startedAt, &endedAt); err != nil {
			return nil, err
		}
		ordinals := []int{}
		answered, correct, wrong, unanswered := 0, 0, 0, 0
		for _, q := range questions {
			if q.BatchID != id {
				continue
			}
			ordinals = append(ordinals, q.Ordinal)
			answered += q.Answered
			correct += q.Correct
			wrong += q.Wrong
			unanswered += q.Unanswered
		}
		var accuracy any
		if answered > 0 {
			accuracy = int(float64(correct)/float64(answered)*100 + 0.5)
		}
		batches = append(batches, map[string]any{
			"batchId":          id,
			"number":           number,
			"label":            label,
			"questionOrdinals": ordinals,
			"startedAt":        startedAt,
			"endedAt":          endedAt,
			"totals": map[string]any{
				"answered":   answered,
				"correct":    correct,
				"wrong":      wrong,
				"unanswered": unanswered,
				"accuracy":   accuracy,
			},
		})
	}
	if err = batchRows.Err(); err != nil {
		return nil, err
	}
	return batches, nil
}

func buildReportQuestionPayload(questions []reportQuestion) ([]map[string]any, int, int) {
	questionPayload := make([]map[string]any, 0, len(questions))
	totalResponses, totalCorrect := 0, 0
	for _, q := range questions {
		totalResponses += q.Answered
		totalCorrect += q.Correct
		skills := q.SkillIDs
		if skills == nil {
			skills = []string{}
		}
		questionPayload = append(questionPayload, map[string]any{
			"ordinal":         q.Ordinal,
			"questionId":      q.QuestionID,
			"questionVersion": q.QuestionVersion,
			"publishedAt":     q.PublishedAt,
			"answered":        q.Answered,
			"correct":         q.Correct,
			"wrong":           q.Wrong,
			"unanswered":      q.Unanswered,
			"distribution":    q.Distribution,
			"skillIds":        skills,
		})
	}
	return questionPayload, totalResponses, totalCorrect
}

func reportDurationMinutes(session realtime.Session) any {
	durationMinutes := any(nil)
	if session.StartedAt != nil && session.EndedAt != nil {
		durationMinutes = int(session.EndedAt.Sub(*session.StartedAt).Minutes() + 0.5)
		if durationMinutes.(int) < 0 {
			durationMinutes = 0
		}
	}
	return durationMinutes
}

func uniqueStrings(values []string) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(values))
	for _, value := range values {
		if value == "" {
			continue
		}
		if _, exists := seen[value]; exists {
			continue
		}
		seen[value] = struct{}{}
		out = append(out, value)
	}
	return out
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
