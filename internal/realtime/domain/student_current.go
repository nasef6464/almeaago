package domain

// StudentCurrentFingerprint is a compact, private revision projection. It
// contains no question content, grade, identity token or authorization grant.
type StudentCurrentFingerprint struct {
	Status   SessionStatus
	Revision int
	Digest   string
}
