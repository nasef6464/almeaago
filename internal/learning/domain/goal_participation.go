package domain

import "time"

const IndependentGoalPilotNotice = "independent-goal-pilot-v1"

type GoalParticipation struct {
	GoalID        string    `json:"goalId"`
	GoalVersion   string    `json:"goalVersion"`
	PathID        string    `json:"pathId"`
	PathName      string    `json:"pathName"`
	NoticeVersion string    `json:"noticeVersion"`
	EnrolledAt    time.Time `json:"enrolledAt"`
}

type GoalParticipationPage struct {
	Revision      string              `json:"revision"`
	Accepting     bool                `json:"accepting"`
	NoticeVersion string              `json:"noticeVersion,omitempty"`
	Items         []GoalParticipation `json:"items"`
	HasMore       bool                `json:"hasMore"`
}
