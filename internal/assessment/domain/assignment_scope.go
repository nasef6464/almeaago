package domain

// AssignmentScope is the class audience an actor may manage for an assessment.
// It is a value object: building it has no side effects and callers cannot
// mutate the underlying class set.
type AssignmentScope struct {
	allClasses bool
	classes    map[string]struct{}
}

func NewAssignmentScope(allClasses bool, classIDs []string) AssignmentScope {
	scope := AssignmentScope{allClasses: allClasses, classes: make(map[string]struct{}, len(classIDs))}
	for _, id := range classIDs {
		if id != "" {
			scope.classes[id] = struct{}{}
		}
	}
	return scope
}

func (s AssignmentScope) AllClasses() bool { return s.allClasses }

func (s AssignmentScope) AllowsClass(id string) bool {
	if s.allClasses {
		return true
	}
	_, ok := s.classes[id]
	return ok
}

func (s AssignmentScope) AllowsClasses(classIDs []string) bool {
	for _, id := range classIDs {
		if !s.AllowsClass(id) {
			return false
		}
	}
	return true
}
