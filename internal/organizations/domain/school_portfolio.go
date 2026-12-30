package domain

import "time"

// SchoolPortfolioQuery is an admin-only operational directory, not the shared
// organization-scoped school directory.
type SchoolPortfolioQuery struct {
	Page, Limit       int
	Search, Readiness string
}
type SchoolPortfolioRow struct {
	School            School
	ContractEffective bool
	ReadinessScore    int
}
type SchoolPortfolioPage struct {
	Schools     []SchoolPortfolioRow
	Page, Limit int
	HasMore     bool
}
type SchoolPortfolioSummary struct {
	TotalSchools  int64     `json:"totalSchools"`
	Ready         int64     `json:"ready"`
	NearReady     int64     `json:"nearReady"`
	NeedsSetup    int64     `json:"needsSetup"`
	TotalStudents int64     `json:"totalStudents"`
	TotalClasses  int64     `json:"totalClasses"`
	AsOf          time.Time `json:"asOf"`
}
