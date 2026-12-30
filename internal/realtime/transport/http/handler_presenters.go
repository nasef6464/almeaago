package realtimehttp

import (
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	realtimeapp "github.com/nasef6464/almeaago/internal/realtime/application"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func presentSession(item realtime.Session) map[string]any {
	return map[string]any{
		"id": item.ID, "schoolId": item.SchoolID, "classId": item.ClassID,
		"subjectId": item.SubjectID, "teacherId": item.TeacherID, "status": item.Status,
		"day": item.Day, "period": item.Period, "publishedMode": item.PublishedMode,
		"activeBatchId": item.ActiveBatchID, "activeQuestionOrdinal": item.ActiveQuestionOrdinal,
		"pinExpiresAt": item.PINExpiresAt, "revision": item.Revision,
		"startedAt": item.StartedAt, "endedAt": item.EndedAt,
		"createdAt": item.CreatedAt, "updatedAt": item.UpdatedAt, "totalQuestions": item.TotalQuestions,
	}
}

func presentBatch(item realtime.Batch) map[string]any {
	questions := make([]map[string]any, 0, len(item.Questions))
	for _, item := range item.Questions {
		questions = append(questions, presentPinned(item))
	}
	return map[string]any{
		"id": item.ID, "sessionId": item.SessionID, "batchNumber": item.BatchNumber,
		"label": item.Label, "startedAt": item.StartedAt, "endedAt": item.EndedAt,
		"competitionEnabled":       item.CompetitionEnabled,
		"challengeDurationSeconds": item.ChallengeDurationSeconds,
		"timerStartedAt":           item.TimerStartedAt, "timerEndsAt": item.TimerEndsAt,
		"createdAt": item.CreatedAt, "questions": questions,
	}
}

func presentPinned(item realtime.PinnedQuestion) map[string]any {
	return map[string]any{
		"ordinal": item.Ordinal, "batchId": item.BatchID, "questionId": item.QuestionID,
		"questionVersion": item.QuestionVersion, "publishedAt": item.PublishedAt, "revealedAt": item.RevealedAt,
		"challengeDurationSeconds": item.ChallengeDurationSeconds,
	}
}

func presentParticipant(item realtime.Participant) map[string]any {
	return map[string]any{
		"sessionId": item.SessionID, "studentId": item.StudentID, "joinedAt": item.JoinedAt,
		"joinedMethod": item.JoinedMethod, "attendanceStatus": item.AttendanceStatus,
		"attendanceOverriddenBy": item.AttendanceOverriddenBy,
		"attendanceOverriddenAt": item.AttendanceOverriddenAt,
	}
}

func presentAggregate(item realtime.Aggregate) map[string]any {
	questions := make([]map[string]any, 0, len(item.Questions))
	for _, item := range item.Questions {
		questions = append(questions, map[string]any{
			"ordinal": item.Ordinal, "questionId": item.QuestionID,
			"responseCount": item.ResponseCount, "correctCount": item.CorrectCount,
			"distribution": item.Distribution,
		})
	}
	return map[string]any{
		"sessionId": item.SessionID, "status": item.Status, "activeBatchId": item.ActiveBatchID,
		"activeQuestionOrdinal": item.ActiveQuestionOrdinal, "joinedCount": item.JoinedCount,
		"questions": questions,
	}
}

func presentStudentState(item realtime.StudentState) map[string]any {
	questions := make([]map[string]any, 0, len(item.Questions))
	for _, item := range item.Questions {
		options := make([]map[string]any, 0, len(item.Options))
		for _, option := range item.Options {
			options = append(options, map[string]any{
				"index": option.Index, "text": option.Text, "assetId": option.AssetID,
			})
		}
		row := map[string]any{
			"ordinal": item.Ordinal, "questionId": item.QuestionID,
			"questionVersion": item.QuestionVersion, "text": item.Text,
			"passage": item.Passage, "learnerPresentation": item.LearnerPresentation, "pathCode": item.PathCode,
			"imageAssetId": item.ImageAssetID, "imageAlt": item.ImageAlt,
			"optionsEmbeddedInImage": item.OptionsEmbeddedInImage,
			"options":                options, "difficulty": item.Difficulty, "revealed": item.Revealed,
			"selectedOptionIndex": item.SelectedOptionIndex,
			"challengeEndsAt":     item.ChallengeEndsAt,
		}
		if item.Revealed {
			row["correctOptionIndex"] = item.CorrectOptionIndex
			row["explanation"] = item.Explanation
		}
		questions = append(questions, row)
	}
	return map[string]any{
		"sessionId": item.SessionID, "status": item.Status, "publishedMode": item.PublishedMode,
		"activeBatchId": item.ActiveBatchID, "activeQuestionOrdinal": item.ActiveQuestionOrdinal,
		"questions": questions, "challenge": presentOptionalCompetitionState(item.Challenge),
		"serverNow": item.ServerNow,
	}
}

func presentPresentation(item realtime.Presentation) map[string]any {
	questions := make([]map[string]any, 0, len(item.Questions))
	for _, row := range item.Questions {
		options := make([]map[string]any, 0, len(row.Options))
		for _, option := range row.Options {
			options = append(options, map[string]any{
				"index": option.Index, "text": option.Text, "assetId": option.AssetID,
			})
		}
		questionRow := map[string]any{
			"ordinal": row.Ordinal, "questionId": row.QuestionID, "questionVersion": row.QuestionVersion,
			"text": row.Text, "imageAssetId": row.ImageAssetID, "imageAlt": row.ImageAlt,
			"passage": row.Passage, "learnerPresentation": row.LearnerPresentation, "pathCode": row.PathCode,
			"optionsEmbeddedInImage": row.OptionsEmbeddedInImage, "options": options,
			"difficulty": row.Difficulty, "revealed": row.Revealed,
			"selectedOptionIndex": row.SelectedOptionIndex,
			"challengeEndsAt":     row.ChallengeEndsAt,
		}
		if row.Revealed {
			questionRow["correctOptionIndex"] = row.CorrectOptionIndex
			questionRow["explanation"] = row.Explanation
		}
		questions = append(questions, questionRow)
	}
	return map[string]any{
		"sessionId":             item.SessionID,
		"status":                item.Status,
		"publishedMode":         item.PublishedMode,
		"activeBatchId":         item.ActiveBatchID,
		"activeQuestionOrdinal": item.ActiveQuestionOrdinal,
		"questions":             questions,
		"aggregate":             presentAggregate(item.Aggregate),
		"challenge":             presentOptionalCompetitionState(item.Challenge),
	}
}

func presentCompetitionState(item realtime.CompetitionState) map[string]any {
	return map[string]any{
		"sessionId":                item.SessionID,
		"activeBatchId":            item.ActiveBatchID,
		"competitionEnabled":       item.CompetitionEnabled,
		"challengeDurationSeconds": item.ChallengeDurationSeconds,
		"timerStartedAt":           item.TimerStartedAt,
		"timerEndsAt":              item.TimerEndsAt,
		"expired":                  item.Expired,
		"serverNow":                item.ServerNow,
	}
}

func presentOptionalCompetitionState(item *realtime.CompetitionState) any {
	if item == nil {
		return nil
	}
	return presentCompetitionState(*item)
}

func presentCompetition(item realtime.Competition) map[string]any {
	leaderboard := make([]map[string]any, 0, len(item.Leaderboard))
	for index, row := range item.Leaderboard {
		leaderboard = append(leaderboard, map[string]any{
			"rank":            index + 1,
			"studentId":       row.StudentID,
			"studentName":     row.StudentName,
			"answered":        row.Answered,
			"correct":         row.Correct,
			"accuracy":        row.Accuracy,
			"score":           row.Score,
			"lastSubmittedAt": row.LastSubmittedAt,
		})
	}
	return map[string]any{
		"state":            presentCompetitionState(item.State),
		"participantCount": item.ParticipantCount,
		"leaderboard":      leaderboard,
		"podium":           leaderboard[:minInt(3, len(leaderboard))],
		"scoring":          map[string]any{"correctAnswerPoints": 100, "speedBonus": false},
	}
}

func presentAttendance(item realtime.AttendanceSnapshot) map[string]any {
	rows := make([]map[string]any, 0, len(item.Rows))
	for _, row := range item.Rows {
		rowJSON := map[string]any{
			"studentId":              row.StudentID,
			"joinedAt":               row.JoinedAt,
			"joinedMethod":           row.JoinedMethod,
			"attendanceStatus":       row.AttendanceStatus,
			"attendanceOverriddenBy": row.AttendanceOverriddenBy,
			"attendanceOverriddenAt": row.AttendanceOverriddenAt,
		}
		if row.StudentName != "" {
			rowJSON["studentName"] = row.StudentName
		}
		rows = append(rows, rowJSON)
	}
	return map[string]any{
		"sessionId": item.SessionID,
		"expected":  item.Expected,
		"joined":    item.Joined,
		"present":   item.Present,
		"late":      item.Late,
		"absent":    item.Absent,
		"excused":   item.Excused,
		"rows":      rows,
	}
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func presentStaffState(item realtimeapp.StaffState) map[string]any {
	pinned := make([]map[string]any, 0, len(item.Pinned))
	for _, row := range item.Pinned {
		pinned = append(pinned, presentPinned(row))
	}
	questions := make([]map[string]any, 0, len(item.Questions))
	for _, row := range item.Questions {
		questions = append(questions, presentStaffQuestion(row))
	}
	return map[string]any{
		"session":   presentSession(item.Session),
		"pinned":    pinned,
		"questions": questions,
		"aggregate": presentAggregate(item.Aggregate),
	}
}

func presentStaffQuestion(item question.ClassroomQuestion) map[string]any {
	options := make([]map[string]any, 0, len(item.Options))
	for _, option := range item.Options {
		options = append(options, map[string]any{
			"index": option.Index, "text": option.Text, "assetId": option.AssetID,
		})
	}
	return map[string]any{
		"id": item.ID, "version": item.Version, "type": item.QuestionType, "text": item.TextContent,
		"pathCode": item.PathCode, "passage": item.Passage, "learnerPresentation": item.LearnerPresentation,
		"imageAssetId": item.ImageAssetID, "imageAlt": item.ImageAlt,
		"optionsEmbeddedInImage": item.OptionsEmbeddedInImage,
		"correctOptionIndex":     item.CorrectOptionIndex, "explanation": item.Explanation,
		"difficulty": item.Difficulty, "skillIds": item.SkillIDs, "options": options,
	}
}
