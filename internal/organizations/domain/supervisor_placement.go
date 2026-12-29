package domain

// SupervisorPlacement is the explicit delegation within one school. An empty
// class list must never implicitly grant the entire school.
type SupervisorPlacement struct {
	UserID          string   `json:"userId"`
	Name            string   `json:"name"`
	Email           string   `json:"email"`
	Scope           string   `json:"scope"`
	ClassIDs        []string `json:"classIds"`
	EnrollmentLimit int      `json:"enrollmentLimit"`
	EnrollmentUsed  int      `json:"enrollmentUsed"`
}
type SupervisorPlacementWrite struct {
	EnrollmentLimit *int     `json:"enrollmentLimit,omitempty"`
	Scope           string   `json:"scope"`
	ClassIDs        []string `json:"classIds"`
}
type SupervisorPlacementPage struct {
	Supervisors []SupervisorPlacement `json:"supervisors"`
	Total       int                   `json:"total"`
	Page        int                   `json:"page"`
	Limit       int                   `json:"limit"`
}

type SupervisorEnrollmentQuota struct {
	Allowed   bool `json:"allowed"`
	Limit     int  `json:"limit"`
	Used      int  `json:"used"`
	Remaining int  `json:"remaining"`
}
