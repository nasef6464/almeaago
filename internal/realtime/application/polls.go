package application

import (
	"context"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) ActivePoll(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (*realtime.Poll, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return nil, err
	}
	studentID := ""
	if actor.HasRole(identity.RoleStudent) {
		if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
			return nil, err
		}
		studentID = actor.ID
	} else if err = s.canView(ctx, actor, session); err != nil {
		return nil, err
	}
	poll, err := s.repo.GetActivePoll(ctx, session.ID, studentID)
	if err != nil || poll == nil {
		return poll, err
	}
	if actor.HasRole(identity.RoleStudent) && poll.Status == realtime.PollActive {
		poll.CorrectOptionIndex = nil
	}
	return poll, nil
}

func (s *Service) CreatePoll(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	input CreatePollInput,
) (realtime.Poll, error) {
	if !realtime.ValidPollType(input.Type) {
		return realtime.Poll{}, ErrInvalidInput
	}
	prompt := strings.TrimSpace(input.Prompt)
	if prompt == "" || len([]rune(prompt)) > 500 {
		return realtime.Poll{}, ErrInvalidInput
	}
	options := make([]string, 0, len(input.Options))
	for _, opt := range input.Options {
		trimmed := strings.TrimSpace(opt)
		if trimmed == "" || len([]rune(trimmed)) > 200 {
			return realtime.Poll{}, ErrInvalidInput
		}
		options = append(options, trimmed)
	}
	if len(options) < 2 || len(options) > 8 {
		return realtime.Poll{}, ErrInvalidInput
	}
	if input.CorrectOptionIndex != nil && (*input.CorrectOptionIndex < 0 || *input.CorrectOptionIndex >= len(options)) {
		return realtime.Poll{}, ErrInvalidInput
	}
	timeLimit := input.TimeLimitSeconds
	if timeLimit == 0 {
		timeLimit = 45
	}
	if timeLimit < 10 || timeLimit > 600 {
		return realtime.Poll{}, ErrInvalidInput
	}

	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Poll{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Poll{}, err
	}
	out, err := s.repo.CreatePoll(ctx, realtime.CreatePollRecord{
		ActorUserID:        actor.ID,
		SessionID:          session.ID,
		Type:               input.Type,
		Prompt:             prompt,
		Options:            options,
		CorrectOptionIndex: input.CorrectOptionIndex,
		TimeLimitSeconds:   timeLimit,
	})
	if err == nil {
		s.emit(ctx, "poll.opened", session.ID, map[string]any{"pollId": out.ID})
	}
	return out, err
}

func (s *Service) VotePoll(
	ctx context.Context,
	actor identity.User,
	sessionID, pollID string,
	optionIndex int,
) (realtime.Poll, error) {
	if optionIndex < 0 {
		return realtime.Poll{}, ErrInvalidInput
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Poll{}, err
	}
	if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
		return realtime.Poll{}, err
	}
	if session.Status != realtime.SessionLive {
		return realtime.Poll{}, ErrConflict
	}
	out, err := s.repo.VotePoll(ctx, session.ID, strings.TrimSpace(pollID), actor.ID, optionIndex)
	if err == nil {
		if out.Status == realtime.PollActive {
			out.CorrectOptionIndex = nil
		}
		s.emit(ctx, "poll.updated", session.ID, map[string]any{
			"pollId":     out.ID,
			"totalVotes": out.TotalVotes,
		})
	}
	return out, err
}

func (s *Service) ClosePoll(
	ctx context.Context,
	actor identity.User,
	sessionID, pollID string,
) (realtime.Poll, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.Poll{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.Poll{}, err
	}
	out, err := s.repo.ClosePoll(ctx, session.ID, strings.TrimSpace(pollID), actor.ID)
	if err == nil {
		s.emit(ctx, "poll.closed", session.ID, map[string]any{"pollId": out.ID})
	}
	return out, err
}
