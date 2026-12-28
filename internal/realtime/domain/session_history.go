package domain

type SessionHistoryFilter struct {
	ActorID, Role, SchoolID, ClassID, SubjectID string
	Days, Page                                  int
}
type SessionHistoryPage struct {
	Sessions []Session
	Page     int
	HasMore  bool
}
