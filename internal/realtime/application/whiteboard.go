package application

import (
	"bytes"
	"context"
	"encoding/json"
	"math"
	"strings"
	"unicode/utf8"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

const (
	maxWhiteboardElements      = 500
	maxWhiteboardPayloadBytes  = 64 << 10
	maxWhiteboardElementBytes  = 16 << 10
	maxWhiteboardPoints        = 4096
	maxWhiteboardFormulaRunes  = 2000
	maxWhiteboardTextRunes     = 4000
	maxWhiteboardCoordinateAbs = 100000.0
	maxWhiteboardStrokeWidth   = 100.0
)

// whiteboardElementPayload is the complete allowlist of persisted whiteboard
// fields. Unknown fields must not be accepted: the browser renders some fields
// (formula, text) and the client must not be able to smuggle arbitrary data.
type whiteboardElementPayload struct {
	ID          string            `json:"id"`
	Tool        string            `json:"tool"`
	Color       string            `json:"color"`
	StrokeWidth *float64          `json:"strokeWidth"`
	Points      []json.RawMessage `json:"points"`
	StartX      *float64          `json:"startX"`
	StartY      *float64          `json:"startY"`
	EndX        *float64          `json:"endX"`
	EndY        *float64          `json:"endY"`
	Text        string            `json:"text"`
	Formula     string            `json:"formula"`
	Filled      *bool             `json:"filled"`
}

func validWhiteboardCoordinate(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0) && math.Abs(value) <= maxWhiteboardCoordinateAbs
}

func validateWhiteboardPoint(raw json.RawMessage) bool {
	if len(raw) == 0 || len(raw) > 256 {
		return false
	}
	var point struct {
		X *float64 `json:"x"`
		Y *float64 `json:"y"`
	}
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&point); err != nil {
		return false
	}
	return point.X != nil && point.Y != nil && validWhiteboardCoordinate(*point.X) && validWhiteboardCoordinate(*point.Y)
}

func validateWhiteboardElement(raw json.RawMessage) error {
	if len(raw) == 0 || len(raw) > maxWhiteboardElementBytes {
		return ErrInvalidInput
	}
	var element whiteboardElementPayload
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&element); err != nil {
		return ErrInvalidInput
	}
	if !realtime.ValidWhiteboardTool(strings.TrimSpace(element.Tool)) {
		return ErrInvalidInput
	}
	if utf8.RuneCountInString(element.ID) > 80 || utf8.RuneCountInString(element.Color) > 64 {
		return ErrInvalidInput
	}
	if utf8.RuneCountInString(element.Formula) > maxWhiteboardFormulaRunes || utf8.RuneCountInString(element.Text) > maxWhiteboardTextRunes {
		return ErrInvalidInput
	}
	for _, value := range []*float64{element.StrokeWidth, element.StartX, element.StartY, element.EndX, element.EndY} {
		if value != nil && !validWhiteboardCoordinate(*value) {
			return ErrInvalidInput
		}
	}
	if element.StrokeWidth != nil && (*element.StrokeWidth < 0 || *element.StrokeWidth > maxWhiteboardStrokeWidth) {
		return ErrInvalidInput
	}
	if len(element.Points) > maxWhiteboardPoints {
		return ErrInvalidInput
	}
	for _, point := range element.Points {
		if !validateWhiteboardPoint(point) {
			return ErrInvalidInput
		}
	}
	return nil
}

func validateWhiteboardElements(elements json.RawMessage) error {
	if len(elements) == 0 || len(elements) > maxWhiteboardPayloadBytes {
		return ErrInvalidInput
	}
	var parsed []json.RawMessage
	if json.Unmarshal(elements, &parsed) != nil || parsed == nil || len(parsed) > maxWhiteboardElements {
		return ErrInvalidInput
	}
	for _, rawEl := range parsed {
		if err := validateWhiteboardElement(rawEl); err != nil {
			return err
		}
	}
	return nil
}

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
	if err := validateWhiteboardElements(elements); err != nil {
		return realtime.WhiteboardState{}, ErrInvalidInput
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
