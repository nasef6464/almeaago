package domain

import "time"

// SchoolAccessCodeSummary is the authoritative aggregate of a school's code
// ledger at the database timestamp. It deliberately excludes raw code rows.
type SchoolAccessCodeSummary struct {
	SchoolID            string    `json:"schoolId"`
	TotalCodes          int64     `json:"totalCodes"`
	AvailableCodes      int64     `json:"availableCodes"`
	TotalRegisteredUses int64     `json:"totalRegisteredUses"`
	AsOf                time.Time `json:"asOf"`
}
