package domain

// PublishedGoalSupplyItem describes reviewed item families pinned to a published
// goal version. It carries curriculum metadata only.
type PublishedGoalSupplyItem struct {
	GoalID                  string `json:"goalId"`
	Version                 string `json:"version"`
	PathName                string `json:"pathName"`
	SubjectName             string `json:"subjectName"`
	SkillID                 string `json:"skillId"`
	SkillName               string `json:"skillName"`
	ReviewedFamilies        int    `json:"reviewedFamilies"`
	MinimumReviewedFamilies *int   `json:"minimumReviewedFamilies"`
}

type PublishedGoalSupplyPage struct {
	Items   []PublishedGoalSupplyItem `json:"items"`
	HasMore bool                      `json:"hasMore"`
}
