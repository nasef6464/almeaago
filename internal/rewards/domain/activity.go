package domain

import "time"

// AdminEntry omits user details, event payloads and idempotency keys.
type AdminEntry struct {
	ID          string    `json:"id"`
	AccountID   string    `json:"accountId"`
	Currency    Currency  `json:"currency"`
	EntryType   EntryType `json:"entryType"`
	SignedDelta int64     `json:"signedDelta"`
	CreatedAt   time.Time `json:"createdAt"`
}

type AdminActivity struct {
	Rules   []Rule       `json:"rules"`
	Budgets []Budget     `json:"budgets"`
	Entries []AdminEntry `json:"entries"`
}
