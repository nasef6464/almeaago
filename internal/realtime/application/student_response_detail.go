package application

import (
	"context"
	"sort"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// StudentResponseDetail is a private staff action, not the shared board
// projection. It returns only saved responses of one participant.
type StudentResponseDetail struct {
	Ordinal             int  `json:"ordinal"`
	SelectedOptionIndex int  `json:"selectedOptionIndex"`
	Correct             bool `json:"correct"`
}

func (s *Service) StudentResponseDetail(ctx context.Context, actor identity.User, sessionID, studentID string) ([]StudentResponseDetail, error) {
	studentID = strings.TrimSpace(studentID)
	if !sessionSchoolUUIDPattern.MatchString(studentID) {
		return nil, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return nil, err
	}
	if err = s.canView(ctx, actor, session); err != nil {
		return nil, err
	}
	allowed, err := s.canViewIndividualReport(ctx, actor, session)
	if err != nil {
		return nil, err
	}
	if !allowed {
		return nil, ErrForbidden
	}
	if session.Status != realtime.SessionLive {
		return nil, ErrConflict
	}
	participant, err := s.repo.Participant(ctx, session.ID, studentID)
	if err != nil {
		return nil, err
	}
	if participant.JoinedAt == nil {
		return []StudentResponseDetail{}, nil
	}
	responses, err := s.repo.StudentResponses(ctx, session.ID, studentID)
	if err != nil {
		return nil, err
	}
	out := make([]StudentResponseDetail, 0, len(responses))
	for ordinal, answer := range responses {
		out = append(out, StudentResponseDetail{Ordinal: ordinal, SelectedOptionIndex: answer.SelectedOptionIndex, Correct: answer.IsCorrect})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Ordinal < out[j].Ordinal })
	return out, nil
}
