package domain

import "time"

type IndependentGoalMeasurementWindow struct {
	GoalID  string
	Version string
	From    time.Time
	Until   time.Time
}

type IndependentGoalMeasurementCounts struct {
	PathName     string
	Participants int
	Measured     int
}
