package application

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) Questions(
	ctx context.Context,
	actor identity.User,
	schoolID, classID, subjectID, search, skillID string,
	page, limit int,
) (question.ClassroomQuestionPage, error) {
	schoolID = strings.TrimSpace(schoolID)
	classID = strings.TrimSpace(classID)
	subjectID = strings.TrimSpace(subjectID)
	skillID = strings.TrimSpace(skillID)
	if schoolID == "" || classID == "" || subjectID == "" ||
		(skillID != "" && !sessionSchoolUUIDPattern.MatchString(skillID)) {
		return question.ClassroomQuestionPage{}, ErrInvalidInput
	}
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) {
		return question.ClassroomQuestionPage{}, ErrForbidden
	}
	if err := s.validateScope(ctx, schoolID, classID, subjectID); err != nil {
		return question.ClassroomQuestionPage{}, err
	}
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) {
		ok, err := s.org.CanTeacherControlSmartClassroom(ctx, actor.ID, schoolID, classID, subjectID)
		if err != nil {
			return question.ClassroomQuestionPage{}, err
		}
		if !ok {
			return question.ClassroomQuestionPage{}, ErrForbidden
		}
	}
	if s.questions == nil {
		return question.ClassroomQuestionPage{}, ErrUnavailable
	}
	return s.questions.List(ctx, subjectID, search, page, limit, question.ClassroomScope{SchoolID: schoolID, TeacherID: actor.ID, SkillID: skillID})
}

func (s *Service) Create(
	ctx context.Context,
	actor identity.User,
	input CreateInput,
) (CreateResult, error) {
	input.SchoolID = strings.TrimSpace(input.SchoolID)
	input.ClassID = strings.TrimSpace(input.ClassID)
	input.SubjectID = strings.TrimSpace(input.SubjectID)
	input.Day = strings.TrimSpace(input.Day)
	input.IdempotencyKey = strings.ToLower(strings.TrimSpace(input.IdempotencyKey))
	if input.IdempotencyKey != "" && !sessionSchoolUUIDPattern.MatchString(input.IdempotencyKey) {
		return CreateResult{}, ErrInvalidInput
	}
	if input.PublishedMode == "" {
		input.PublishedMode = realtime.PublishedSingle
	}
	if input.SchoolID == "" || input.ClassID == "" || input.SubjectID == "" ||
		len(input.QuestionIDs) > 30 ||
		len(input.Day) > 40 ||
		(input.PublishedMode != realtime.PublishedSingle && input.PublishedMode != realtime.PublishedBatch) ||
		(input.Period != nil && (*input.Period < 1 || *input.Period > 12)) {
		return CreateResult{}, ErrInvalidInput
	}
	if !actor.HasRole(identity.RoleAdmin) && !actor.HasRole(identity.RoleTeacher) {
		return CreateResult{}, ErrForbidden
	}
	if len(s.pinSecret) == 0 || s.questions == nil || s.org == nil {
		return CreateResult{}, ErrUnavailable
	}
	if err := s.validateScope(ctx, input.SchoolID, input.ClassID, input.SubjectID); err != nil {
		return CreateResult{}, err
	}
	if actor.HasRole(identity.RoleTeacher) && !actor.HasRole(identity.RoleAdmin) {
		ok, err := s.org.CanTeacherControlSmartClassroom(
			ctx, actor.ID, input.SchoolID, input.ClassID, input.SubjectID,
		)
		if err != nil {
			return CreateResult{}, err
		}
		if !ok {
			return CreateResult{}, ErrForbidden
		}
	}
	var rows []question.ClassroomQuestion
	if len(input.QuestionIDs) > 0 {
		var err error
		rows, err = s.questions.Resolve(ctx, input.QuestionIDs, input.SubjectID, question.ClassroomScope{SchoolID: input.SchoolID, TeacherID: actor.ID})
		if err != nil {
			return CreateResult{}, err
		}
	}
	if len(input.ChallengeQuestionIDs) > len(rows) ||
		(len(input.ChallengeQuestionIDs) == 0 && input.ChallengeDurationSeconds != nil) {
		return CreateResult{}, ErrInvalidInput
	}
	duration := 60
	if input.ChallengeDurationSeconds != nil {
		duration = *input.ChallengeDurationSeconds
	}
	if duration < 10 || duration > 600 {
		return CreateResult{}, ErrInvalidInput
	}
	challenges := make(map[string]bool, len(input.ChallengeQuestionIDs))
	for _, id := range input.ChallengeQuestionIDs {
		id = strings.TrimSpace(id)
		if id == "" || challenges[id] {
			return CreateResult{}, ErrInvalidInput
		}
		challenges[id] = true
	}
	refs := make([]realtime.QuestionRef, 0, len(rows))
	for _, row := range rows {
		ref := realtime.QuestionRef{ID: row.ID, Version: row.Version}
		if challenges[row.ID] {
			ref.ChallengeDurationSeconds = &duration
			delete(challenges, row.ID)
		}
		refs = append(refs, ref)
	}
	if len(challenges) != 0 {
		return CreateResult{}, ErrInvalidInput
	}
	fingerprint := createFingerprint(actor.ID, input, refs)
	// A generated PIN can collide with another draft/live session (unique
	// partial index). Regenerate instead of failing the teacher's create;
	// the same loop covers a PIN rotation on an idempotent replay.
	for attempt := 0; attempt < 8; attempt++ {
		pin, err := generatePIN()
		if err != nil {
			return CreateResult{}, err
		}
		session, err := s.repo.CreateSession(ctx, realtime.CreateRecord{
			ActorUserID:        actor.ID,
			IdempotencyKey:     input.IdempotencyKey,
			RequestFingerprint: fingerprint,
			SchoolID:           input.SchoolID,
			ClassID:            input.ClassID,
			SubjectID:          input.SubjectID,
			TeacherID:          actor.ID,
			Day:                input.Day,
			Period:             input.Period,
			PublishedMode:      input.PublishedMode,
			PINHash:            s.hashPIN(pin),
			PINExpiresAt:       s.now().UTC().Add(30 * time.Minute),
			Questions:          refs,
		})
		if errors.Is(err, realtime.ErrPINCollision) {
			continue
		}
		if err != nil {
			return CreateResult{}, err
		}
		if session.CreateReplayed && session.Status != realtime.SessionDraft &&
			session.Status != realtime.SessionScheduled {
			// Replay of an already-started session: its PIN was not rotated
			// (students may hold it), so never hand out the fresh unused PIN.
			return CreateResult{Session: session, PIN: ""}, nil
		}
		return CreateResult{Session: session, PIN: pin}, nil
	}
	return CreateResult{}, ErrConflict
}

func (s *Service) StaffState(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (StaffState, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return StaffState{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return StaffState{}, err
	}
	pinned, err := s.repo.SessionQuestions(ctx, session.ID)
	if err != nil {
		return StaffState{}, err
	}
	refs := make([]question.ReviewRef, 0, len(pinned))
	for _, item := range pinned {
		refs = append(refs, question.ReviewRef{QuestionID: item.QuestionID, Version: item.QuestionVersion})
	}
	resolved, err := s.questions.ResolveRefs(ctx, refs)
	if err != nil {
		return StaffState{}, err
	}
	aggregate, err := s.repo.Aggregate(ctx, session.ID)
	if err != nil {
		return StaffState{}, err
	}
	return StaffState{Session: session, Pinned: pinned, Questions: resolved, Aggregate: aggregate}, nil
}

func (s *Service) TeacherSessions(
	ctx context.Context,
	actor identity.User,
	schoolID string,
) ([]realtime.Session, error) {
	if !actor.HasRole(identity.RoleTeacher) &&
		!actor.HasRole(identity.RoleAdmin) &&
		!actor.HasRole(identity.RoleSupervisor) &&
		!actor.HasRole(identity.RoleSchoolAdmin) {
		return nil, ErrForbidden
	}

	schoolID = strings.TrimSpace(schoolID)
	if schoolID != "" && !sessionSchoolUUIDPattern.MatchString(schoolID) {
		return nil, ErrInvalidInput
	}

	const limit = 50
	switch {
	case actor.HasRole(identity.RoleAdmin):
		return s.repo.ListAllSessions(ctx, schoolID, limit)
	case actor.HasRole(identity.RoleSupervisor):
		if schoolID != "" {
			ok, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, schoolID, "")
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, ErrForbidden
			}
		}
		return s.repo.ListSupervisorSessions(ctx, actor.ID, schoolID, limit)
	case actor.HasRole(identity.RoleSchoolAdmin):
		if schoolID != "" {
			ok, err := s.org.CanStaffViewSmartClassroom(ctx, actor.ID, schoolID, "")
			if err != nil {
				return nil, err
			}
			if !ok {
				return nil, ErrForbidden
			}
		}
		return s.repo.ListSchoolAdminSessions(ctx, actor.ID, schoolID, limit)
	case actor.HasRole(identity.RoleTeacher):
		return s.repo.ListTeacherSessions(ctx, actor.ID, schoolID, limit)
	default:
		return nil, ErrForbidden
	}
}

func (s *Service) Start(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	expectedRevision int,
) (realtime.Session, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Session{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Session{}, err
	}
	out, err := s.repo.StartSession(ctx, session.ID, actor.ID, expectedRevision)
	if err == nil {
		s.emit(ctx, "session.started", session.ID, map[string]any{"status": out.Status})
	}
	return out, err
}

func (s *Service) StudentState(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.StudentState, error) {
	session, err := s.authorizedStudentSession(ctx, actor, sessionID)
	if err != nil {
		return realtime.StudentState{}, err
	}
	return s.studentStateForSession(ctx, actor, session)
}

func (s *Service) authorizedStudentSession(ctx context.Context, actor identity.User, sessionID string) (realtime.Session, error) {
	if !actor.HasRole(identity.RoleStudent) {
		return realtime.Session{}, ErrForbidden
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Session{}, err
	}
	if err := s.canStudentAccessSession(ctx, actor, session); err != nil {
		return realtime.Session{}, err
	}
	return session, nil
}

func (s *Service) studentStateForSession(ctx context.Context, actor identity.User, session realtime.Session) (realtime.StudentState, error) {
	if session.Status == realtime.SessionEnded || session.Status == realtime.SessionArchived {
		return realtime.StudentState{SessionID: session.ID, Status: session.Status, PublishedMode: session.PublishedMode, Questions: []realtime.StudentQuestion{}, ServerNow: s.now().UTC()}, nil
	}
	pinned, err := s.repo.SessionQuestions(ctx, session.ID)
	if err != nil {
		return realtime.StudentState{}, err
	}
	selected := selectPublishedQuestions(session, pinned)
	refs := make([]question.ReviewRef, 0, len(selected))
	for _, item := range selected {
		refs = append(refs, question.ReviewRef{QuestionID: item.QuestionID, Version: item.QuestionVersion})
	}
	resolved, err := s.questions.ResolveRefs(ctx, refs)
	if err != nil {
		return realtime.StudentState{}, err
	}
	byRef := map[string]question.ClassroomQuestion{}
	for _, row := range resolved {
		byRef[row.ID+":"+itoa(row.Version)] = row
	}
	responses, err := s.repo.StudentResponses(ctx, session.ID, actor.ID)
	if err != nil {
		return realtime.StudentState{}, err
	}
	out := realtime.StudentState{
		SessionID:             session.ID,
		Status:                session.Status,
		PublishedMode:         session.PublishedMode,
		ActiveBatchID:         session.ActiveBatchID,
		ActiveQuestionOrdinal: session.ActiveQuestionOrdinal,
		Questions:             []realtime.StudentQuestion{},
		ServerNow:             s.now().UTC(),
	}
	for _, item := range selected {
		row, ok := byRef[item.QuestionID+":"+itoa(item.QuestionVersion)]
		if !ok {
			continue
		}
		studentQuestion := realtime.StudentQuestion{
			Ordinal:                item.Ordinal,
			QuestionID:             item.QuestionID,
			QuestionVersion:        item.QuestionVersion,
			Text:                   row.TextContent,
			Passage:                row.Passage,
			LearnerPresentation:    row.LearnerPresentation,
			PathCode:               row.PathCode,
			ImageAssetID:           row.ImageAssetID,
			ImageAlt:               row.ImageAlt,
			OptionsEmbeddedInImage: row.OptionsEmbeddedInImage,
			Difficulty:             row.Difficulty,
			Revealed:               item.RevealedAt != nil,
			ChallengeEndsAt:        item.ChallengeEndsAt,
			Options:                make([]realtime.StudentOption, 0, len(row.Options)),
		}
		for _, option := range row.Options {
			studentQuestion.Options = append(studentQuestion.Options, realtime.StudentOption{
				Index: option.Index, Text: option.Text, AssetID: option.AssetID,
			})
		}
		if response, ok := responses[item.Ordinal]; ok {
			value := response.SelectedOptionIndex
			studentQuestion.SelectedOptionIndex = &value
		}
		if item.RevealedAt != nil {
			studentQuestion.CorrectOptionIndex = row.CorrectOptionIndex
			studentQuestion.Explanation = row.Explanation
		}
		out.Questions = append(out.Questions, studentQuestion)
	}
	challenge, err := s.repo.CompetitionState(ctx, session.ID)
	if err != nil {
		return realtime.StudentState{}, err
	}
	out.Challenge = challenge
	return out, nil
}

func (s *Service) Presentation(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.Presentation, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Presentation{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return realtime.Presentation{}, err
	}
	pinned, err := s.repo.SessionQuestions(ctx, session.ID)
	if err != nil {
		return realtime.Presentation{}, err
	}
	selected := selectPublishedQuestions(session, pinned)
	refs := make([]question.ReviewRef, 0, len(selected))
	for _, item := range selected {
		refs = append(refs, question.ReviewRef{QuestionID: item.QuestionID, Version: item.QuestionVersion})
	}
	resolved, err := s.questions.ResolveRefs(ctx, refs)
	if err != nil {
		return realtime.Presentation{}, err
	}
	byRef := map[string]question.ClassroomQuestion{}
	for _, row := range resolved {
		byRef[row.ID+":"+itoa(row.Version)] = row
	}
	questions := make([]realtime.StudentQuestion, 0, len(selected))
	for _, item := range selected {
		row, ok := byRef[item.QuestionID+":"+itoa(item.QuestionVersion)]
		if !ok {
			continue
		}
		presented := realtime.StudentQuestion{
			Ordinal:                item.Ordinal,
			QuestionID:             item.QuestionID,
			QuestionVersion:        item.QuestionVersion,
			Text:                   row.TextContent,
			Passage:                row.Passage,
			LearnerPresentation:    row.LearnerPresentation,
			PathCode:               row.PathCode,
			ImageAssetID:           row.ImageAssetID,
			ImageAlt:               row.ImageAlt,
			OptionsEmbeddedInImage: row.OptionsEmbeddedInImage,
			Difficulty:             row.Difficulty,
			Revealed:               item.RevealedAt != nil,
			ChallengeEndsAt:        item.ChallengeEndsAt,
			Options:                make([]realtime.StudentOption, 0, len(row.Options)),
		}
		for _, option := range row.Options {
			presented.Options = append(presented.Options, realtime.StudentOption{
				Index: option.Index, Text: option.Text, AssetID: option.AssetID,
			})
		}
		if item.RevealedAt != nil {
			presented.CorrectOptionIndex = row.CorrectOptionIndex
			presented.Explanation = row.Explanation
		}
		questions = append(questions, presented)
	}
	aggregate, err := s.repo.Aggregate(ctx, session.ID)
	if err != nil {
		return realtime.Presentation{}, err
	}
	challenge, err := s.repo.CompetitionState(ctx, session.ID)
	if err != nil {
		return realtime.Presentation{}, err
	}
	return realtime.Presentation{
		SessionID:             session.ID,
		Status:                session.Status,
		PublishedMode:         session.PublishedMode,
		ActiveBatchID:         session.ActiveBatchID,
		ActiveQuestionOrdinal: session.ActiveQuestionOrdinal,
		Questions:             questions,
		Aggregate:             aggregate,
		Challenge:             challenge,
	}, nil
}

func (s *Service) End(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.ReportSnapshot, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.ReportSnapshot{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.ReportSnapshot{}, err
	}
	if s.org == nil {
		return realtime.ReportSnapshot{}, ErrUnavailable
	}
	roster, err := s.org.SmartClassroomRoster(ctx, session.SchoolID, session.ClassID)
	if err != nil {
		return realtime.ReportSnapshot{}, err
	}
	report, err := s.repo.FinalizeSession(ctx, session.ID, actor.ID, roster)
	if err == nil {
		s.emit(ctx, "session.ended", session.ID, map[string]any{"status": realtime.SessionEnded})
	}
	return report, err
}

func (s *Service) Report(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.ReportSnapshot, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.ReportSnapshot{}, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return realtime.ReportSnapshot{}, err
	}
	return s.scopedReport(ctx, actor, session)
}

// AuthorizeStream re-checks current scope for an already-open stream, so a
// revoked assignment/membership stops further events instead of only being
// checked once at connect time.
func (s *Service) AuthorizeStream(ctx context.Context, actor identity.User, sessionID string) error {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return err
	}
	if actor.HasRole(identity.RoleStudent) {
		return s.canStudentAccessSession(ctx, actor, session)
	}
	return s.canView(ctx, actor, session)
}

func (s *Service) StreamSnapshot(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (any, error) {
	if actor.HasRole(identity.RoleStudent) {
		return s.StudentState(ctx, actor, sessionID)
	}
	return s.Presentation(ctx, actor, sessionID)
}

func (s *Service) canStudentAccessSession(
	ctx context.Context,
	actor identity.User,
	session realtime.Session,
) error {
	if !actor.HasRole(identity.RoleStudent) {
		return ErrForbidden
	}
	participant, err := s.repo.Participant(ctx, session.ID, actor.ID)
	if err != nil || participant.JoinedAt == nil {
		return ErrForbidden
	}
	enabled, err := s.moduleEnabled(ctx, session.SchoolID)
	if err != nil {
		return err
	}
	if session.Status == realtime.SessionLive {
		if !enabled || s.org == nil {
			return ErrForbidden
		}
		allowed, err := s.org.CanStudentJoinSmartClassroom(ctx, actor.ID, session.SchoolID, session.ClassID)
		if err != nil {
			return err
		}
		if !allowed {
			return ErrForbidden
		}
	}
	return nil
}

// ProjectorProgress uses exactly the same current staff scope as other live
// classroom views; learners cannot access the joined class roster.
func (s *Service) ProjectorProgress(ctx context.Context, actor identity.User, sessionID string) ([]realtime.ProjectorProgressRow, realtime.SessionStatus, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return nil, "", err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return nil, "", err
	}
	if session.Status != realtime.SessionLive {
		return []realtime.ProjectorProgressRow{}, session.Status, nil
	}
	rows, err := s.repo.ProjectorProgress(ctx, session.ID)
	return rows, session.Status, err
}

// createFingerprint binds an idempotency key to one exact create intent.
func createFingerprint(actorID string, input CreateInput, refs []realtime.QuestionRef) string {
	period := ""
	if input.Period != nil {
		period = fmt.Sprint(*input.Period)
	}
	parts := []string{actorID, input.SchoolID, input.ClassID, input.SubjectID, input.Day, period, string(input.PublishedMode)}
	for _, ref := range refs {
		duration := ""
		if ref.ChallengeDurationSeconds != nil {
			duration = fmt.Sprint(*ref.ChallengeDurationSeconds)
		}
		parts = append(parts, ref.ID+":"+fmt.Sprint(ref.Version)+":"+duration)
	}
	sum := sha256.Sum256([]byte(strings.Join(parts, "|")))
	return hex.EncodeToString(sum[:])
}
