package domain

import "time"

// Appeal records correspondence only. A reply cannot change a ledger entry.
type Appeal struct {
	ID          string     `json:"id"`
	EntryID     string     `json:"entryId"`
	Currency    Currency   `json:"currency"`
	SignedDelta int64      `json:"signedDelta"`
	EntryType   EntryType  `json:"entryType"`
	EntryAt     time.Time  `json:"entryAt"`
	Reason      string     `json:"reason"`
	CreatedAt   time.Time  `json:"createdAt"`
	Reply       string     `json:"reply,omitempty"`
	ReviewedAt  *time.Time `json:"reviewedAt,omitempty"`
}
