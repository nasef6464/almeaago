package application

import (
	"context"
	"errors"
	"strings"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	parents "github.com/nasef6464/almeaago/internal/parents/domain"
)

var (
	ErrForbidden                    = parents.ErrForbidden
	ErrInvalidInput                 = errors.New("invalid parent request")
	ErrNotFound                     = parents.ErrNotFound
	ErrConflict                     = parents.ErrConflict
	ErrNoLinkedChildren             = errors.New("no linked children for parent account")
	ErrSelfLinkRequiresVerification = errors.New("parent self-link requires verified school or student approval")
	ErrConfirmationMismatch         = errors.New("parent unlink confirmation name mismatch")
	// ErrWeeklyReportSendIncomplete means at least one part may already be
	// delivered. The operation identity stays valid: retrying with the same
	// identity resumes the remaining parts instead of duplicating sent ones.
	ErrWeeklyReportSendIncomplete = errors.New("weekly report send incomplete; retry with the same operationId to resume")
)

// UnlinkUndoWindow is the grace period during which a parent can undo an
// unlink and restore the relationship exactly as it was. Seven days is a
// product decision that can be tuned without schema changes.
const UnlinkUndoWindow = 7 * 24 * time.Hour

type AuthorityResolver interface {
	ParentAuthority(context.Context, identity.User) (org.ParentAuthority, error)
}

type BatchAuthorityResolver interface {
	ParentAuthorities(context.Context, []string) (map[string]org.ParentAuthority, error)
}

type StudentDirectory interface {
	ParentStudentProfiles(context.Context, []string) ([]identity.ParentStudentProfile, error)
}

type AssessmentReader interface {
	ParentStudentAssessmentSnapshots(context.Context, []string, time.Time, time.Time, int) (map[string]assessment.ParentStudentAssessmentSnapshot, error)
	ParentStudentResults(context.Context, string, int, int) (assessment.ParentResultPage, error)
}

type LearningReader interface {
	ParentStudentLearningSnapshots(context.Context, []string, int) (map[string]learning.ParentStudentLearningSnapshot, error)
}

type ApprovalStore interface {
	ListPendingApprovals(context.Context, []string) ([]parents.PaymentApproval, error)
	GetApprovalTarget(context.Context, string) (studentID, status, parentStatus string, revision int, err error)
	DecideApproval(context.Context, string, string, string, int) (parents.PaymentApproval, error)
}

// LinkStore owns persistence of the link lifecycle only: revocation with an
// undo deadline, restoration inside the window, and the recently-unlinked
// read model. Confirmation policy lives in the service, audit in the store
// transaction.
type LinkStore interface {
	RevokeStudentLink(ctx context.Context, parentUserID, studentUserID string, undoUntil time.Time) (unlinkedAt time.Time, err error)
	RestoreStudentLink(ctx context.Context, parentUserID, studentUserID string) error
	RecentlyUnlinkedStudents(ctx context.Context, parentUserID string) ([]parents.RecentlyUnlinkedStudent, error)
}

type WeeklyReportSender interface {
	SendParentWeeklySummary(ctx context.Context, parentUserID, idempotencyKey, title, body string) (campaignID string, recipients int, created int, err error)
}

type WeeklyReportOperation = parents.WeeklyReportOperation

type WeeklyReportOperationStore interface {
	WeeklyReportOperationByID(ctx context.Context, parentUserID, operationID string) (WeeklyReportOperation, bool, error)
	ClaimWeeklyReportOperation(ctx context.Context, parentUserID, operationID string, bodies []string, studentsReported int) (WeeklyReportOperation, error)
	CompleteWeeklyReportOperation(ctx context.Context, parentUserID, operationID string, result parents.WeeklyReportSendResult) error
}

type Service struct {
	authority      AuthorityResolver
	authorityBatch BatchAuthorityResolver
	students       StudentDirectory
	assess         AssessmentReader
	learning       LearningReader
	approvals      ApprovalStore
	links          LinkStore
	reportSender   WeeklyReportSender
	operations     WeeklyReportOperationStore
	now            func() time.Time
}

func NewService(authority AuthorityResolver, students StudentDirectory, assess AssessmentReader, learningReader LearningReader) *Service {
	service := &Service{authority: authority, students: students, assess: assess, learning: learningReader, now: time.Now}
	if batch, ok := authority.(BatchAuthorityResolver); ok {
		service.authorityBatch = batch
	}
	return service
}

func (s *Service) WithExtras(approvals ApprovalStore, links LinkStore, sender WeeklyReportSender) *Service {
	s.approvals = approvals
	s.links = links
	s.reportSender = sender
	return s
}

func (s *Service) WithWeeklyReportOperationStore(store WeeklyReportOperationStore) *Service {
	s.operations = store
	return s
}

func normalizePage(page, limit int) (int, int, error) {
	if page < 1 {
		page = 1
	}
	if page > 10000 {
		return 0, 0, ErrInvalidInput
	}
	if limit < 1 {
		limit = 20
	}
	if limit > 50 {
		limit = 50
	}
	return page, limit, nil
}

func (s *Service) authorityFor(ctx context.Context, actor identity.User) (org.ParentAuthority, error) {
	if strings.TrimSpace(actor.ID) == "" || !actor.HasRole(identity.RoleParent) {
		return org.ParentAuthority{}, ErrForbidden
	}
	if s.authority == nil {
		return org.ParentAuthority{}, errors.New("parent authority resolver is not configured")
	}
	return s.authority.ParentAuthority(ctx, actor)
}

type relationshipScope struct {
	studentID string
	schoolIDs []string
}

func relationshipScopes(authority org.ParentAuthority) []relationshipScope {
	out := make([]relationshipScope, 0, len(authority.Relationships))
	index := make(map[string]int, len(authority.Relationships))
	for _, row := range authority.Relationships {
		studentID := strings.TrimSpace(row.StudentID)
		if studentID == "" || row.Status != "active" {
			continue
		}
		i, exists := index[studentID]
		if !exists {
			index[studentID] = len(out)
			out = append(out, relationshipScope{studentID: studentID, schoolIDs: []string{}})
			i = len(out) - 1
		}
		schoolID := strings.TrimSpace(row.SchoolID)
		if schoolID == "" {
			continue
		}
		seen := false
		for _, existing := range out[i].schoolIDs {
			if existing == schoolID {
				seen = true
				break
			}
		}
		if !seen {
			out[i].schoolIDs = append(out[i].schoolIDs, schoolID)
		}
	}
	return out
}

func pageScopes(scopes []relationshipScope, page, limit int) ([]relationshipScope, bool) {
	start := (page - 1) * limit
	if start >= len(scopes) {
		return []relationshipScope{}, false
	}
	end := start + limit
	hasMore := end < len(scopes)
	if end > len(scopes) {
		end = len(scopes)
	}
	return scopes[start:end], hasMore
}

func scopeIDs(scopes []relationshipScope) []string {
	ids := make([]string, 0, len(scopes))
	for _, scope := range scopes {
		ids = append(ids, scope.studentID)
	}
	return ids
}

func idBatches(ids []string, size int) [][]string {
	if len(ids) == 0 {
		return [][]string{{}}
	}
	batches := make([][]string, 0, (len(ids)+size-1)/size)
	for start := 0; start < len(ids); start += size {
		end := start + size
		if end > len(ids) {
			end = len(ids)
		}
		batches = append(batches, ids[start:end])
	}
	return batches
}

func profileMap(rows []identity.ParentStudentProfile) map[string]identity.ParentStudentProfile {
	out := make(map[string]identity.ParentStudentProfile, len(rows))
	for _, row := range rows {
		out[row.ID] = row
	}
	return out
}

func (s *Service) Authority(ctx context.Context, actor identity.User) (org.ParentAuthority, error) {
	return s.authorityFor(ctx, actor)
}

func (s *Service) Dashboard(ctx context.Context, actor identity.User, page, limit int) (parents.Dashboard, error) {
	page, limit, err := normalizePage(page, limit)
	if err != nil {
		return parents.Dashboard{}, err
	}
	authority, err := s.authorityFor(ctx, actor)
	if err != nil {
		return parents.Dashboard{}, err
	}
	allScopes := relationshipScopes(authority)
	selected, hasMore := pageScopes(allScopes, page, limit)
	out := parents.Dashboard{
		Children: []parents.ChildSummary{},
		Summary:  parents.DashboardSummary{TotalChildren: len(allScopes)},
		Page:     page, Limit: limit, HasMore: hasMore,
	}
	if len(selected) == 0 {
		return out, nil
	}
	ids := scopeIDs(selected)
	profiles, err := s.students.ParentStudentProfiles(ctx, ids)
	if err != nil {
		return parents.Dashboard{}, err
	}
	end := s.now().UTC()
	assessmentRows, err := s.assess.ParentStudentAssessmentSnapshots(ctx, ids, end.Add(-7*24*time.Hour), end, 3)
	if err != nil {
		return parents.Dashboard{}, err
	}
	learningRows, err := s.learning.ParentStudentLearningSnapshots(ctx, ids, 5)
	if err != nil {
		return parents.Dashboard{}, err
	}
	profilesByID := profileMap(profiles)
	weightedScore := 0.0
	for _, scope := range selected {
		profile, ok := profilesByID[scope.studentID]
		if !ok {
			continue
		}
		a := assessmentRows[scope.studentID]
		l := learningRows[scope.studentID]
		child := parents.ChildSummary{
			LinkedStudent: parents.LinkedStudent{
				StudentID: scope.studentID, Name: profile.Name, AvatarURL: profile.AvatarURL, SchoolIDs: scope.schoolIDs,
			},
			WeeklyStudyMinutes:    (a.WeeklyStudySeconds + 30) / 60,
			WeeklyAssessmentCount: a.WeeklyAssessmentCount,
			WeeklyAverageScore:    a.WeeklyAverageScore,
			RecentResults:         a.RecentResults,
			WeakSkills:            parentEvidenceActions(l.WeakSkills, s.now()),
			HasLearningEvidence:   l.HasLearningEvidence,
		}
		if len(l.WeakSkills) > 0 {
			child.NextAction = parentEvidenceAction(l.WeakSkills[0], s.now())
		}
		out.Children = append(out.Children, child)
		out.Summary.WeeklyAssessmentCount += a.WeeklyAssessmentCount
		out.Summary.WeakSkills += len(l.WeakSkills)
		weightedScore += a.WeeklyAverageScore * float64(a.WeeklyAssessmentCount)
	}
	out.Summary.VisibleChildren = len(out.Children)
	if out.Summary.WeeklyAssessmentCount > 0 {
		out.Summary.WeeklyAverageScore = weightedScore / float64(out.Summary.WeeklyAssessmentCount)
	}
	return out, nil
}

func (s *Service) Results(ctx context.Context, actor identity.User, studentID string, page, limit int) (assessment.ParentResultPage, error) {
	page, limit, err := normalizePage(page, limit)
	if err != nil {
		return assessment.ParentResultPage{}, err
	}
	studentID = strings.TrimSpace(studentID)
	if studentID == "" {
		return assessment.ParentResultPage{}, ErrInvalidInput
	}
	authority, err := s.authorityFor(ctx, actor)
	if err != nil {
		return assessment.ParentResultPage{}, err
	}
	allowed := false
	for _, scope := range relationshipScopes(authority) {
		if scope.studentID == studentID {
			allowed = true
			break
		}
	}
	if !allowed {
		return assessment.ParentResultPage{}, ErrForbidden
	}
	out, err := s.assess.ParentStudentResults(ctx, studentID, page, limit)
	if err != nil {
		return assessment.ParentResultPage{}, err
	}
	// The dashboard renders items as a list even before the first assessment.
	if out.Items == nil {
		out.Items = []assessment.ParentResultSummary{}
	}
	return out, nil
}
