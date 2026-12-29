package domain

import "time"

// RemedialCommitment is an internal scheduling conflict projection: no meeting
// links, learning evidence, or unrelated student identifiers.
type RemedialCommitment struct {
	TeacherID, ClassID string
	StudentIDs         []string
	Start, End         time.Time
}
