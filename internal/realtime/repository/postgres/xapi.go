package postgres

import (
	"context"
	"fmt"
	"sort"
	"time"

	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// SynthesizeXAPIStatements builds the xAPI statement stream for a classroom
// session from its persisted joins, answers, hand raises and completion.
func (r *Repository) SynthesizeXAPIStatements(
	ctx context.Context,
	sessionID string,
) ([]realtime.XAPIStatement, error) {
	session, err := r.GetSession(ctx, sessionID)
	if err != nil {
		return nil, err
	}

	statements := []realtime.XAPIStatement{}

	joinStatements, err := r.joinXAPIStatements(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	statements = append(statements, joinStatements...)

	answerStatements, totalResponses, totalCorrect, err := r.answerXAPIStatements(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	statements = append(statements, answerStatements...)

	handStatements, err := r.handRaiseXAPIStatements(ctx, sessionID)
	if err != nil {
		return nil, err
	}
	statements = append(statements, handStatements...)

	if (session.Status == realtime.SessionEnded || session.Status == realtime.SessionArchived) && session.EndedAt != nil {
		statements = append(statements, r.completionXAPIStatement(ctx, sessionID, session, totalResponses, totalCorrect))
	}

	sort.SliceStable(statements, func(i, j int) bool {
		return statements[i].Timestamp.After(statements[j].Timestamp)
	})
	return statements, nil
}

// joinXAPIStatements synthesizes one launched statement per participant join.
func (r *Repository) joinXAPIStatements(
	ctx context.Context,
	sessionID string,
) ([]realtime.XAPIStatement, error) {
	statements := []realtime.XAPIStatement{}
	completed := true
	joinRows, err := r.db.Query(ctx, `
		SELECT p.student_id::text,COALESCE(u.name,''),p.joined_at,COALESCE(p.joined_method,'')
		FROM classroom_participants p
		LEFT JOIN users u ON u.id=p.student_id
		WHERE p.session_id=$1::uuid AND p.joined_at IS NOT NULL
		ORDER BY p.joined_at ASC
	`, sessionID)
	if err != nil {
		return nil, mapError(err)
	}
	for joinRows.Next() {
		var studentID, studentName, method string
		var joinedAt time.Time
		if scanErr := joinRows.Scan(&studentID, &studentName, &joinedAt, &method); scanErr != nil {
			joinRows.Close()
			return nil, scanErr
		}
		if studentName == "" {
			studentName = studentID
		}
		statements = append(statements, realtime.XAPIStatement{
			ID:        fmt.Sprintf("pg-join-%s-%s", sessionID, studentID),
			Timestamp: joinedAt,
			Actor: realtime.XAPIActor{
				Name:    studentName,
				Account: realtime.XAPIAccount{HomePage: "https://almeaa.com/users", Name: studentID},
			},
			Verb: realtime.XAPIVerb{
				ID:      "http://adlnet.gov/expapi/verbs/launched",
				Display: map[string]string{"ar-SA": "انضم للحصة الذكية", "en-US": "launched"},
			},
			Object: realtime.XAPIObject{
				ID: fmt.Sprintf("https://almeaa.com/classroom/sessions/%s", sessionID),
				Definition: &realtime.XAPIObjectDefinition{
					Name: map[string]string{"ar-SA": fmt.Sprintf("حصة تفاعلية #%s", sessionID)},
					Type: "http://adlnet.gov/expapi/activities/course",
				},
			},
			Result: &realtime.XAPIResult{
				Completion: &completed,
				Response:   method,
			},
		})
	}
	if err = joinRows.Err(); err != nil {
		joinRows.Close()
		return nil, err
	}
	joinRows.Close()
	return statements, nil
}

// answerXAPIStatements synthesizes one answered statement per classroom response
// and counts total responses and correct answers for the completion statement.
func (r *Repository) answerXAPIStatements(
	ctx context.Context,
	sessionID string,
) ([]realtime.XAPIStatement, int, int, error) {
	statements := []realtime.XAPIStatement{}
	completed := true
	respRows, err := r.db.Query(ctx, `
		SELECT r.student_id::text,COALESCE(u.name,''),r.question_ordinal,r.selected_option_index,r.is_correct,r.updated_at
		FROM classroom_responses r
		LEFT JOIN users u ON u.id=r.student_id
		WHERE r.session_id=$1::uuid
		ORDER BY r.updated_at ASC
	`, sessionID)
	if err != nil {
		return nil, 0, 0, mapError(err)
	}
	var totalResponses, totalCorrect int
	for respRows.Next() {
		var studentID, studentName string
		var ordinal, selected int
		var isCorrect bool
		var updatedAt time.Time
		if scanErr := respRows.Scan(&studentID, &studentName, &ordinal, &selected, &isCorrect, &updatedAt); scanErr != nil {
			respRows.Close()
			return nil, 0, 0, scanErr
		}
		if studentName == "" {
			studentName = studentID
		}
		totalResponses++
		if isCorrect {
			totalCorrect++
		}
		correctCopy := isCorrect
		statements = append(statements, realtime.XAPIStatement{
			ID:        fmt.Sprintf("pg-answer-%s-%d-%s", sessionID, ordinal, studentID),
			Timestamp: updatedAt,
			Actor: realtime.XAPIActor{
				Name:    studentName,
				Account: realtime.XAPIAccount{HomePage: "https://almeaa.com/users", Name: studentID},
			},
			Verb: realtime.XAPIVerb{
				ID:      "http://adlnet.gov/expapi/verbs/answered",
				Display: map[string]string{"ar-SA": "أجاب على السؤال", "en-US": "answered"},
			},
			Object: realtime.XAPIObject{
				ID: fmt.Sprintf("https://almeaa.com/classroom/sessions/%s/questions/%d", sessionID, ordinal),
				Definition: &realtime.XAPIObjectDefinition{
					Name: map[string]string{"ar-SA": fmt.Sprintf("سؤال #%d", ordinal+1)},
					Type: "http://adlnet.gov/expapi/activities/cmi.interaction",
				},
			},
			Result: &realtime.XAPIResult{
				Response:   fmt.Sprint(selected),
				Success:    &correctCopy,
				Completion: &completed,
			},
		})
	}
	if err = respRows.Err(); err != nil {
		respRows.Close()
		return nil, 0, 0, err
	}
	respRows.Close()
	return statements, totalResponses, totalCorrect, nil
}

// handRaiseXAPIStatements synthesizes one requested statement per hand raise.
func (r *Repository) handRaiseXAPIStatements(
	ctx context.Context,
	sessionID string,
) ([]realtime.XAPIStatement, error) {
	statements := []realtime.XAPIStatement{}
	handRows, err := r.db.Query(ctx, `
		SELECT h.student_id::text,COALESCE(u.name,''),h.raised_at
		FROM classroom_hand_raises h
		LEFT JOIN users u ON u.id=h.student_id
		WHERE h.session_id=$1::uuid
		ORDER BY h.raised_at ASC
	`, sessionID)
	if err != nil {
		return nil, mapError(err)
	}
	for handRows.Next() {
		var studentID, studentName string
		var raisedAt time.Time
		if scanErr := handRows.Scan(&studentID, &studentName, &raisedAt); scanErr != nil {
			handRows.Close()
			return nil, scanErr
		}
		if studentName == "" {
			studentName = studentID
		}
		statements = append(statements, realtime.XAPIStatement{
			ID:        fmt.Sprintf("pg-hand-%s-%s", sessionID, studentID),
			Timestamp: raisedAt,
			Actor: realtime.XAPIActor{
				Name:    studentName,
				Account: realtime.XAPIAccount{HomePage: "https://almeaa.com/users", Name: studentID},
			},
			Verb: realtime.XAPIVerb{
				ID:      "http://adlnet.gov/expapi/verbs/requested",
				Display: map[string]string{"ar-SA": "رفع اليد للمشاركة", "en-US": "requested"},
			},
			Object: realtime.XAPIObject{
				ID: fmt.Sprintf("https://almeaa.com/classroom/sessions/%s/hand-raise", sessionID),
				Definition: &realtime.XAPIObjectDefinition{
					Name: map[string]string{"ar-SA": "طلب المشاركة الصوتية"},
					Type: "http://adlnet.gov/expapi/activities/interaction",
				},
			},
		})
	}
	if err = handRows.Err(); err != nil {
		handRows.Close()
		return nil, err
	}
	handRows.Close()
	return statements, nil
}

// completionXAPIStatement synthesizes the teacher completion statement for an
// ended or archived session.
func (r *Repository) completionXAPIStatement(
	ctx context.Context,
	sessionID string,
	session realtime.Session,
	totalResponses, totalCorrect int,
) realtime.XAPIStatement {
	completed := true
	var teacherName string
	_ = r.db.QueryRow(ctx, `SELECT COALESCE(name,'') FROM users WHERE id=$1::uuid`, session.TeacherID).Scan(&teacherName)
	if teacherName == "" {
		teacherName = session.TeacherID
	}
	var rawScore float64
	if totalResponses > 0 {
		rawScore = float64(int(float64(totalCorrect)/float64(totalResponses)*100 + 0.5))
	}
	minScore := 0.0
	maxScore := 100.0
	scaled := rawScore / 100.0
	return realtime.XAPIStatement{
		ID:        fmt.Sprintf("pg-complete-%s", sessionID),
		Timestamp: *session.EndedAt,
		Actor: realtime.XAPIActor{
			Name:    teacherName,
			Account: realtime.XAPIAccount{HomePage: "https://almeaa.com/users", Name: session.TeacherID},
		},
		Verb: realtime.XAPIVerb{
			ID:      "http://adlnet.gov/expapi/verbs/completed",
			Display: map[string]string{"ar-SA": "أنهى الحصة التفاعلية", "en-US": "completed"},
		},
		Object: realtime.XAPIObject{
			ID: fmt.Sprintf("https://almeaa.com/classroom/sessions/%s", sessionID),
			Definition: &realtime.XAPIObjectDefinition{
				Name: map[string]string{"ar-SA": "الحصة الذكية المكتملة"},
				Type: "http://adlnet.gov/expapi/activities/assessment",
			},
		},
		Result: &realtime.XAPIResult{
			Completion: &completed,
			Score: &realtime.XAPIScore{
				Raw:    &rawScore,
				Min:    &minScore,
				Max:    &maxScore,
				Scaled: &scaled,
			},
			Response: fmt.Sprintf("%d إجابات مسجلة", totalResponses),
		},
	}
}
