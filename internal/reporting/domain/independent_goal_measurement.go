package domain

import "time"

type IndependentGoalMeasurement struct {
	Status string                            `json:"status"`
	Window *IndependentGoalMeasurementScope  `json:"window,omitempty"`
	Counts *IndependentGoalMeasurementCounts `json:"counts,omitempty"`
}

type IndependentGoalMeasurementScope struct {
	GoalID   string    `json:"goalId"`
	Version  string    `json:"version"`
	PathName string    `json:"pathName"`
	From     time.Time `json:"from"`
	Until    time.Time `json:"until"`
}

type IndependentGoalMeasurementCounts struct {
	Participants int `json:"participants"`
	Measured     int `json:"measured"`
	NotMeasured  int `json:"notMeasured"`
}
