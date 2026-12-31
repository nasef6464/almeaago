package application

import (
	"context"
	"errors"
	"fmt"
	"math"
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

type Service struct {
	authority      AuthorityResolver
	authorityBatch BatchAuthorityResolver
	students       StudentDirectory
	assess         AssessmentReader
	learning       LearningReader
	approvals      ApprovalStore
	links          LinkStore
	reportSender   WeeklyReportSender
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

func (s *Service) WeeklyReportsForParents(
	ctx context.Context,
	parentIDs []string,
	end time.Time,
) (map[string]parents.WeeklyReport, error) {
	if s.authorityBatch == nil || len(parentIDs) > 500 {
		return nil, ErrInvalidInput
	}
	seenParents := make(map[string]struct{}, len(parentIDs))
	ids := make([]string, 0, len(parentIDs))
	for _, raw := range parentIDs {
		id := strings.TrimSpace(raw)
		if id == "" {
			continue
		}
		if _, exists := seenParents[id]; exists {
			continue
		}
		seenParents[id] = struct{}{}
		ids = append(ids, id)
	}
	authorities, err := s.authorityBatch.ParentAuthorities(ctx, ids)
	if err != nil {
		return nil, err
	}
	start := end.UTC().Add(-7 * 24 * time.Hour)
	end = end.UTC()
	scopesByParent := make(map[string][]relationshipScope, len(ids))
	studentSeen := map[string]struct{}{}
	studentIDs := make([]string, 0)
	for _, parentID := range ids {
		scopes := relationshipScopes(authorities[parentID])
		if len(scopes) > 50 {
			scopes = scopes[:50]
		}
		scopesByParent[parentID] = scopes
		for _, scope := range scopes {
			if _, exists := studentSeen[scope.studentID]; exists {
				continue
			}
			studentSeen[scope.studentID] = struct{}{}
			studentIDs = append(studentIDs, scope.studentID)
		}
	}
	profiles, err := s.students.ParentStudentProfiles(ctx, studentIDs)
	if err != nil {
		return nil, err
	}
	assessmentRows, err := s.assess.ParentStudentAssessmentSnapshots(ctx, studentIDs, start, end, 1)
	if err != nil {
		return nil, err
	}
	learningRows, err := s.learning.ParentStudentLearningSnapshots(ctx, studentIDs, 3)
	if err != nil {
		return nil, err
	}
	profilesByID := profileMap(profiles)
	out := make(map[string]parents.WeeklyReport, len(ids))
	for _, parentID := range ids {
		report := parents.WeeklyReport{
			PeriodStart: start,
			PeriodEnd:   end,
			Children:    []parents.WeeklyChildReport{},
			Page:        1,
			Limit:       50,
		}
		for _, scope := range scopesByParent[parentID] {
			profile, ok := profilesByID[scope.studentID]
			if !ok {
				continue
			}
			a := assessmentRows[scope.studentID]
			l := learningRows[scope.studentID]
			row := parents.WeeklyChildReport{
				LinkedStudent: parents.LinkedStudent{
					StudentID: scope.studentID,
					Name:      profile.Name,
					AvatarURL: profile.AvatarURL,
					SchoolIDs: scope.schoolIDs,
				},
				AssessmentCount: a.WeeklyAssessmentCount,
				AverageScore:    a.WeeklyAverageScore,
				StudyMinutes:    (a.WeeklyStudySeconds + 30) / 60,
				WeakSkills:      parentEvidenceActions(l.WeakSkills, s.now()),
			}
			if len(l.WeakSkills) > 0 {
				row.NextAction = parentEvidenceAction(l.WeakSkills[0], s.now())
			}
			report.Children = append(report.Children, row)
		}
		out[parentID] = report
	}
	return out, nil
}

func (s *Service) WeeklyReport(ctx context.Context, actor identity.User, page, limit int) (parents.WeeklyReport, error) {
	page, limit, err := normalizePage(page, limit)
	if err != nil {
		return parents.WeeklyReport{}, err
	}
	authority, err := s.authorityFor(ctx, actor)
	if err != nil {
		return parents.WeeklyReport{}, err
	}
	allScopes := relationshipScopes(authority)
	selected, hasMore := pageScopes(allScopes, page, limit)
	end := s.now().UTC()
	start := end.Add(-7 * 24 * time.Hour)
	out := parents.WeeklyReport{
		PeriodStart: start, PeriodEnd: end, Children: []parents.WeeklyChildReport{},
		Page: page, Limit: limit, HasMore: hasMore,
	}
	if len(selected) == 0 {
		return out, nil
	}
	ids := scopeIDs(selected)
	profiles, err := s.students.ParentStudentProfiles(ctx, ids)
	if err != nil {
		return parents.WeeklyReport{}, err
	}
	assessmentRows, err := s.assess.ParentStudentAssessmentSnapshots(ctx, ids, start, end, 1)
	if err != nil {
		return parents.WeeklyReport{}, err
	}
	learningRows, err := s.learning.ParentStudentLearningSnapshots(ctx, ids, 3)
	if err != nil {
		return parents.WeeklyReport{}, err
	}
	profilesByID := profileMap(profiles)
	for _, scope := range selected {
		profile, ok := profilesByID[scope.studentID]
		if !ok {
			continue
		}
		a := assessmentRows[scope.studentID]
		l := learningRows[scope.studentID]
		row := parents.WeeklyChildReport{
			LinkedStudent: parents.LinkedStudent{
				StudentID: scope.studentID, Name: profile.Name, AvatarURL: profile.AvatarURL, SchoolIDs: scope.schoolIDs,
			},
			AssessmentCount: a.WeeklyAssessmentCount,
			AverageScore:    a.WeeklyAverageScore,
			StudyMinutes:    (a.WeeklyStudySeconds + 30) / 60,
			WeakSkills:      parentEvidenceActions(l.WeakSkills, s.now()),
		}
		if len(l.WeakSkills) > 0 {
			row.NextAction = parentEvidenceAction(l.WeakSkills[0], s.now())
		}
		out.Children = append(out.Children, row)
	}
	return out, nil
}

// Parent coaching is advisory and must not infer mastery/readiness from small or stale samples.
func parentEvidenceActions(rows []learning.ParentWeakSkill, now time.Time) []learning.ParentWeakSkill {
	out := append([]learning.ParentWeakSkill{}, rows...)
	for i := range out {
		out[i].RecommendedAction = parentEvidenceAction(out[i], now)
	}
	return out
}

func parentEvidenceAction(skill learning.ParentWeakSkill, now time.Time) string {
	if skill.EvidenceCount < 3 {
		return "استكمل قياس المهارة قبل الحكم على مستواها."
	}
	if skill.LastEvidenceAt.IsZero() || skill.LastEvidenceAt.After(now) || now.Sub(skill.LastEvidenceAt) > 60*24*time.Hour {
		return "أعد قياس المهارة للحصول على دليل حديث."
	}
	return "راجع المهارة ثم أعد قياسها؛ لا يكفي هذا السجل للحكم على الجاهزية."
}

func hasActiveChild(authority org.ParentAuthority, studentID string) bool {
	target := strings.TrimSpace(studentID)
	if target == "" {
		return false
	}
	for _, scope := range relationshipScopes(authority) {
		if scope.studentID == target {
			return true
		}
	}
	return false
}

func (s *Service) SendWeeklyReport(ctx context.Context, actor identity.User) (parents.WeeklyReportSendResult, error) {
	report, err := s.WeeklyReport(ctx, actor, 1, 50)
	if err != nil {
		return parents.WeeklyReportSendResult{}, err
	}
	if len(report.Children) == 0 {
		return parents.WeeklyReportSendResult{}, ErrNoLinkedChildren
	}
	if s.reportSender == nil {
		return parents.WeeklyReportSendResult{}, errors.New("weekly report sender is not configured")
	}
	lines := make([]string, 0, len(report.Children))
	for _, child := range report.Children {
		line := child.Name + ": لا قياس هذا الأسبوع"
		if child.AssessmentCount > 0 {
			line = fmt.Sprintf("%s: %d اختبار (متوسط %.0f%%)", child.Name, child.AssessmentCount, math.Round(child.AverageScore))
		}
		if len(child.WeakSkills) > 0 {
			line += fmt.Sprintf(" — مهارة للمتابعة من السجل الحالي: %s", child.WeakSkills[0].SkillName)
		}
		lines = append(lines, line)
	}
	body := strings.Join(lines, " | ")
	if len([]rune(body)) > 480 {
		body = string([]rune(body)[:477]) + "..."
	}
	idemKey := fmt.Sprintf("parent-weekly-%s-%d", actor.ID, s.now().UTC().UnixNano())
	campaignID, recipients, created, err := s.reportSender.SendParentWeeklySummary(
		ctx,
		actor.ID,
		idemKey,
		"ملخص التقرير الأسبوعي للأبناء",
		body,
	)
	if err != nil {
		return parents.WeeklyReportSendResult{}, err
	}
	return parents.WeeklyReportSendResult{
		OK:               true,
		CampaignID:       campaignID,
		Recipients:       recipients,
		Created:          created,
		StudentsReported: len(report.Children),
		Message:          "تم إرسال التقرير الأسبوعي إلى صندوق الإشعارات بنجاح.",
	}, nil
}

func (s *Service) Approvals(ctx context.Context, actor identity.User) ([]parents.PaymentApproval, error) {
	authority, err := s.authorityFor(ctx, actor)
	if err != nil {
		return nil, err
	}
	scopes := relationshipScopes(authority)
	if len(scopes) == 0 {
		return []parents.PaymentApproval{}, nil
	}
	if s.approvals == nil {
		return nil, errors.New("parent approval store is not configured")
	}
	return s.approvals.ListPendingApprovals(ctx, scopeIDs(scopes))
}

func (s *Service) DecideApproval(
	ctx context.Context,
	actor identity.User,
	requestID string,
	decision string,
	expectedRevision int,
) (parents.PaymentApproval, error) {
	authority, err := s.authorityFor(ctx, actor)
	if err != nil {
		return parents.PaymentApproval{}, err
	}
	requestID = strings.TrimSpace(requestID)
	decision = strings.TrimSpace(decision)
	if requestID == "" || (decision != "approved" && decision != "rejected") || expectedRevision < 1 {
		return parents.PaymentApproval{}, ErrInvalidInput
	}
	if s.approvals == nil {
		return parents.PaymentApproval{}, errors.New("parent approval store is not configured")
	}
	studentID, status, parentStatus, _, err := s.approvals.GetApprovalTarget(ctx, requestID)
	if err != nil {
		return parents.PaymentApproval{}, err
	}
	if !hasActiveChild(authority, studentID) {
		return parents.PaymentApproval{}, ErrForbidden
	}
	if status != "pending" || parentStatus != "pending" {
		return parents.PaymentApproval{}, ErrConflict
	}
	return s.approvals.DecideApproval(ctx, requestID, actor.ID, decision, expectedRevision)
}

func (s *Service) LinkStudentFailClosed(ctx context.Context, actor identity.User) error {
	if _, err := s.authorityFor(ctx, actor); err != nil {
		return err
	}
	return ErrSelfLinkRequiresVerification
}

func (s *Service) UnlinkStudent(ctx context.Context, actor identity.User, studentID, confirmName string) (parents.UnlinkStudentResult, error) {
	authority, err := s.authorityFor(ctx, actor)
	if err != nil {
		return parents.UnlinkStudentResult{}, err
	}
	studentID = strings.TrimSpace(studentID)
	if studentID == "" {
		return parents.UnlinkStudentResult{}, ErrInvalidInput
	}
	if !hasActiveChild(authority, studentID) {
		return parents.UnlinkStudentResult{}, ErrForbidden
	}
	// Explicit confirmation: the parent must type the child's exact name.
	// Checked server-side against the directory profile so a stray click or
	// a forged request without the name can never revoke the link.
	if s.students == nil {
		return parents.UnlinkStudentResult{}, errors.New("parent student directory is not configured")
	}
	profiles, err := s.students.ParentStudentProfiles(ctx, []string{studentID})
	if err != nil || len(profiles) == 0 {
		return parents.UnlinkStudentResult{}, ErrNotFound
	}
	if strings.TrimSpace(confirmName) == "" || strings.TrimSpace(confirmName) != strings.TrimSpace(profiles[0].Name) {
		return parents.UnlinkStudentResult{}, ErrConfirmationMismatch
	}
	if s.links == nil {
		return parents.UnlinkStudentResult{}, errors.New("parent link store is not configured")
	}
	undoUntil := s.now().UTC().Add(UnlinkUndoWindow)
	unlinkedAt, err := s.links.RevokeStudentLink(ctx, actor.ID, studentID, undoUntil)
	if err != nil {
		return parents.UnlinkStudentResult{}, ErrNotFound
	}
	return parents.UnlinkStudentResult{
		StudentID:  studentID,
		Message:    "تم إلغاء ربط الطالب. يمكنك التراجع خلال 7 أيام.",
		UnlinkedAt: unlinkedAt,
		UndoUntil:  undoUntil,
	}, nil
}

func (s *Service) UndoUnlinkStudent(ctx context.Context, actor identity.User, studentID string) (parents.UnlinkStudentResult, error) {
	if _, err := s.authorityFor(ctx, actor); err != nil {
		return parents.UnlinkStudentResult{}, err
	}
	studentID = strings.TrimSpace(studentID)
	if studentID == "" {
		return parents.UnlinkStudentResult{}, ErrInvalidInput
	}
	if s.links == nil {
		return parents.UnlinkStudentResult{}, errors.New("parent link store is not configured")
	}
	if err := s.links.RestoreStudentLink(ctx, actor.ID, studentID); err != nil {
		return parents.UnlinkStudentResult{}, ErrNotFound
	}
	return parents.UnlinkStudentResult{
		StudentID: studentID,
		Message:   "تمت استعادة ربط الطالب كما كان.",
	}, nil
}

func (s *Service) RecentlyUnlinked(ctx context.Context, actor identity.User) ([]parents.RecentlyUnlinkedStudent, error) {
	if _, err := s.authorityFor(ctx, actor); err != nil {
		return nil, err
	}
	if s.links == nil {
		return nil, errors.New("parent link store is not configured")
	}
	items, err := s.links.RecentlyUnlinkedStudents(ctx, actor.ID)
	if err != nil {
		return nil, err
	}
	if items == nil {
		items = []parents.RecentlyUnlinkedStudent{}
	}
	return items, nil
}
