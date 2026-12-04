package application

import (
	"context"
	"errors"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
)

type IndependentGoalMeasurementReader interface {
	CountIndependentGoalMeasurement(context.Context, string, learning.IndependentGoalMeasurementWindow) (learning.IndependentGoalMeasurementCounts, error)
}

type independentGoalMeasurementPolicy struct {
	reader  IndependentGoalMeasurementReader
	window  learning.IndependentGoalMeasurementWindow
	minimum int
}

func (s *Service) WithIndependentGoalMeasurement(reader IndependentGoalMeasurementReader, window learning.IndependentGoalMeasurementWindow, minimum int) *Service {
	s.independentGoalMeasurement = independentGoalMeasurementPolicy{reader: reader, window: window, minimum: minimum}
	return s
}

func (s *Service) IndependentGoalMeasurement(ctx context.Context, actor identity.User) (reporting.IndependentGoalMeasurement, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleAdmin) {
		return reporting.IndependentGoalMeasurement{}, ErrForbidden
	}
	policy := s.independentGoalMeasurement
	window := policy.window
	if policy.reader == nil || policy.minimum < 2 || !window.From.Before(window.Until) || window.Until.After(s.now()) {
		return reporting.IndependentGoalMeasurement{Status: "disabled"}, nil
	}
	counts, err := policy.reader.CountIndependentGoalMeasurement(ctx, actor.ID, window)
	switch {
	case errors.Is(err, learningapp.ErrForbidden):
		return reporting.IndependentGoalMeasurement{}, ErrForbidden
	case errors.Is(err, learning.ErrNotFound):
		return reporting.IndependentGoalMeasurement{Status: "withheld"}, nil
	case err != nil:
		return reporting.IndependentGoalMeasurement{}, err
	}
	notMeasured := counts.Participants - counts.Measured
	if counts.Measured < policy.minimum || notMeasured < policy.minimum {
		return reporting.IndependentGoalMeasurement{Status: "withheld"}, nil
	}
	return reporting.IndependentGoalMeasurement{
		Status: "available",
		Window: &reporting.IndependentGoalMeasurementScope{
			GoalID: window.GoalID, Version: window.Version, PathName: counts.PathName, From: window.From, Until: window.Until,
		},
		Counts: &reporting.IndependentGoalMeasurementCounts{
			Participants: counts.Participants, Measured: counts.Measured, NotMeasured: notMeasured,
		},
	}, nil
}
