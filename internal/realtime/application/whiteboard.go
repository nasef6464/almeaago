package application

import (
	"context"
	"encoding/json"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

func (s *Service) GetWhiteboard(
	ctx context.Context,
	actor identity.User,
	sessionID string,
) (realtime.WhiteboardState, error) {
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.WhiteboardState{}, err
	}
	if actor.HasRole(identity.RoleStudent) {
		if err = s.canStudentAccessSession(ctx, actor, session); err != nil {
			return realtime.WhiteboardState{}, err
		}
	} else if err = s.canView(ctx, actor, session); err != nil {
		return realtime.WhiteboardState{}, err
	}
	return s.repo.GetWhiteboard(ctx, session.ID)
}

func (s *Service) SaveWhiteboard(
	ctx context.Context,
	actor identity.User,
	sessionID string,
	theme realtime.WhiteboardTheme,
	elements json.RawMessage,
) (realtime.WhiteboardState, error) {
	if !realtime.ValidWhiteboardTheme(theme) {
		return realtime.WhiteboardState{}, ErrInvalidInput
	}
	var parsed []json.RawMessage
	if len(elements) == 0 || json.Unmarshal(elements, &parsed) != nil || parsed == nil || len(parsed) > 500 {
		return realtime.WhiteboardState{}, ErrInvalidInput
	}
	for _, rawEl := range parsed {
		var obj map[string]any
		if len(rawEl) == 0 || json.Unmarshal(rawEl, &obj) != nil || obj == nil {
			return realtime.WhiteboardState{}, ErrInvalidInput
		}
		tool, _ := obj["tool"].(string)
		if !realtime.ValidWhiteboardTool(strings.TrimSpace(tool)) {
			return realtime.WhiteboardState{}, ErrInvalidInput
		}
	}
	session, err := s.repo.GetSession(ctx, strings.TrimSpace(sessionID))
	if err != nil {
		return realtime.WhiteboardState{}, err
	}
	if err = s.canControl(ctx, actor, session); err != nil {
		return realtime.WhiteboardState{}, err
	}
	out, err := s.repo.SaveWhiteboard(ctx, session.ID, actor.ID, theme, elements)
	if err == nil {
		s.emit(ctx, "whiteboard.updated", session.ID, map[string]any{
			"theme":    out.Theme,
			"revision": out.Revision,
		})
	}
	return out, err
}
