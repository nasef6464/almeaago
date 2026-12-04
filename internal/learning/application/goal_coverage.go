package application

import (
	"context"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

type GoalCoverageReader interface {
	ReadStudentGoalCoverage(ctx context.Context, studentID, pathID, goalID, version string, at time.Time) (learning.GoalReadiness, error)
}

type GoalCoverageService struct {
	reader GoalCoverageReader
}

func NewGoalCoverageService(reader GoalCoverageReader) *GoalCoverageService {
	return &GoalCoverageService{reader: reader}
}

var learningScopeUUID = regexp.MustCompile("^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$")

func (s *GoalCoverageService) Read(ctx context.Context, actor identity.User, pathID, goalID, version string) (learning.GoalReadiness, error) {
	if err := requireStudent(actor); err != nil {
		return learning.GoalReadiness{}, err
	}
	if !learningScopeUUID.MatchString(pathID) || (goalID == "") != (version == "") {
		return learning.GoalReadiness{}, ErrInvalidInput
	}
	if goalID != "" && !validGoalRevision(goalID, version) {
		return learning.GoalReadiness{}, ErrInvalidInput
	}
	return s.reader.ReadStudentGoalCoverage(ctx, actor.ID, strings.ToLower(pathID), strings.ToLower(goalID), version, time.Now().UTC())
}

func validGoalRevision(goalID, version string) bool {
	return learningScopeUUID.MatchString(goalID) && version != "" && strings.TrimSpace(version) == version &&
		utf8.ValidString(version) && utf8.RuneCountInString(version) <= 128 &&
		strings.IndexFunc(version, unicode.IsControl) < 0
}
