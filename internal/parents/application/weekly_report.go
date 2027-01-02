package application

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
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
	"github.com/nasef6464/almeaago/internal/platform/idempotency"
)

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
		// Every linked child belongs in the scheduled report; reader calls
		// below are batched instead of truncating a parent at 50 children.
		scopes := relationshipScopes(authorities[parentID])
		scopesByParent[parentID] = scopes
		for _, scope := range scopes {
			if _, exists := studentSeen[scope.studentID]; exists {
				continue
			}
			studentSeen[scope.studentID] = struct{}{}
			studentIDs = append(studentIDs, scope.studentID)
		}
	}
	profiles := []identity.ParentStudentProfile{}
	assessmentRows := map[string]assessment.ParentStudentAssessmentSnapshot{}
	learningRows := map[string]learning.ParentStudentLearningSnapshot{}
	for _, batch := range idBatches(studentIDs, 50) {
		batchProfiles, err := s.students.ParentStudentProfiles(ctx, batch)
		if err != nil {
			return nil, err
		}
		profiles = append(profiles, batchProfiles...)
		batchAssessments, err := s.assess.ParentStudentAssessmentSnapshots(ctx, batch, start, end, 1)
		if err != nil {
			return nil, err
		}
		for id, row := range batchAssessments {
			assessmentRows[id] = row
		}
		batchLearning, err := s.learning.ParentStudentLearningSnapshots(ctx, batch, 3)
		if err != nil {
			return nil, err
		}
		for id, row := range batchLearning {
			learningRows[id] = row
		}
	}
	profilesByID := profileMap(profiles)
	out := make(map[string]parents.WeeklyReport, len(ids))
	for _, parentID := range ids {
		report := parents.WeeklyReport{
			PeriodStart: start,
			PeriodEnd:   end,
			Children:    []parents.WeeklyChildReport{},
			Page:        1,
			HasMore:     false,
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
		report.Limit = len(report.Children)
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
	return s.weeklyReportPage(ctx, authority, page, limit, s.now().UTC())
}

func (s *Service) weeklyReportPage(ctx context.Context, authority org.ParentAuthority, page, limit int, end time.Time) (parents.WeeklyReport, error) {
	allScopes := relationshipScopes(authority)
	selected, hasMore := pageScopes(allScopes, page, limit)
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

// weeklySummaryBodies packs one line per child into notification bodies of at
// most limit runes. A single overlong line is shortened with an explicit
// ellipsis instead of silently dropping later children.
func weeklySummaryBodies(lines []string, limit int) []string {
	bodies := []string{}
	current := ""
	for _, line := range lines {
		if runes := []rune(line); len(runes) > limit {
			line = string(runes[:limit-3]) + "..."
		}
		switch {
		case current == "":
			current = line
		case len([]rune(current))+3+len([]rune(line)) <= limit:
			current += " | " + line
		default:
			bodies = append(bodies, current)
			current = line
		}
	}
	if current != "" {
		bodies = append(bodies, current)
	}
	return bodies
}

func (s *Service) SendWeeklyReport(ctx context.Context, actor identity.User, operationID string) (parents.WeeklyReportSendResult, error) {
	if !idempotency.ValidOperationID(operationID) {
		return parents.WeeklyReportSendResult{}, ErrInvalidInput
	}
	authority, err := s.authorityFor(ctx, actor)
	if err != nil {
		return parents.WeeklyReportSendResult{}, err
	}
	if s.reportSender == nil {
		return parents.WeeklyReportSendResult{}, errors.New("weekly report sender is not configured")
	}
	if s.operations == nil {
		// Fail closed: without the durable operation store a retry after a
		// lost response would duplicate parts.
		return parents.WeeklyReportSendResult{}, errors.New("weekly report operation store is not configured")
	}
	// A known operation resumes from its snapshot (or replays its result)
	// even if the family's current data changed since the first attempt.
	if existing, found, err := s.operations.WeeklyReportOperationByID(ctx, actor.ID, operationID); err != nil {
		return parents.WeeklyReportSendResult{}, err
	} else if found {
		return s.deliverWeeklyReportOperation(ctx, actor, operationID, existing)
	}
	// Read every page against one fixed period end so parents with more than
	// 50 linked children are reported in full, not truncated to page one.
	end := s.now().UTC()
	children := []parents.WeeklyChildReport{}
	for page := 1; ; page++ {
		report, err := s.weeklyReportPage(ctx, authority, page, 50, end)
		if err != nil {
			return parents.WeeklyReportSendResult{}, err
		}
		children = append(children, report.Children...)
		if !report.HasMore {
			break
		}
		if len(report.Children) == 0 {
			return parents.WeeklyReportSendResult{}, errors.New("weekly report pagination made no progress")
		}
	}
	if len(children) == 0 {
		return parents.WeeklyReportSendResult{}, ErrNoLinkedChildren
	}
	lines := make([]string, 0, len(children))
	for _, child := range children {
		line := child.Name + ": لا قياس هذا الأسبوع"
		if child.AssessmentCount > 0 {
			line = fmt.Sprintf("%s: %d اختبار (متوسط %.0f%%)", child.Name, child.AssessmentCount, math.Round(child.AverageScore))
		}
		if len(child.WeakSkills) > 0 {
			line += fmt.Sprintf(" — مهارة للمتابعة من السجل الحالي: %s", child.WeakSkills[0].SkillName)
		}
		lines = append(lines, line)
	}
	// Claim (or resume) the operation before sending any part. On resume the
	// stored snapshot wins over freshly computed bodies, and each part keeps
	// a deterministic campaign key, so already-delivered parts are reused by
	// the notification store instead of duplicated.
	operation, err := s.operations.ClaimWeeklyReportOperation(
		ctx, actor.ID, operationID, weeklySummaryBodies(lines, 480), len(children),
	)
	if err != nil {
		return parents.WeeklyReportSendResult{}, err
	}
	return s.deliverWeeklyReportOperation(ctx, actor, operationID, operation)
}

func (s *Service) deliverWeeklyReportOperation(
	ctx context.Context,
	actor identity.User,
	operationID string,
	operation WeeklyReportOperation,
) (parents.WeeklyReportSendResult, error) {
	if operation.Completed {
		result := operation.Result
		result.Replayed = true
		return result, nil
	}
	bodies := operation.Bodies
	if len(bodies) == 0 {
		return parents.WeeklyReportSendResult{}, errors.New("weekly report operation snapshot is empty")
	}
	result := parents.WeeklyReportSendResult{
		OK: true, OperationID: operationID,
		StudentsReported: operation.StudentsReported, Parts: len(bodies),
	}
	for i, body := range bodies {
		title := "ملخص التقرير الأسبوعي للأبناء"
		if len(bodies) > 1 {
			title = fmt.Sprintf("%s (%d/%d)", title, i+1, len(bodies))
		}
		// The part key binds the exact body: resuming the frozen snapshot
		// dedupes against already-sent parts, while a fresh claim after the
		// old operation expired (recomputed bodies) can never collide with
		// the previous campaign fingerprint.
		digest := sha256.Sum256([]byte(body))
		key := fmt.Sprintf("parent-weekly-manual:%s:%s:part-%d:%s",
			actor.ID, operationID, i+1, hex.EncodeToString(digest[:8]))
		campaignID, recipients, created, err := s.reportSender.SendParentWeeklySummary(ctx, actor.ID, key, title, body)
		if err != nil {
			return parents.WeeklyReportSendResult{}, fmt.Errorf("%w: %v", ErrWeeklyReportSendIncomplete, err)
		}
		if result.CampaignID == "" {
			result.CampaignID = campaignID
		}
		if recipients > result.Recipients {
			result.Recipients = recipients
		}
		result.Created += created
	}
	result.Message = "تم إرسال التقرير الأسبوعي إلى صندوق الإشعارات بنجاح."
	if len(bodies) > 1 {
		result.Message = fmt.Sprintf("تم إرسال التقرير الأسبوعي إلى صندوق الإشعارات في %d إشعارات تشمل %d ابنًا.", len(bodies), operation.StudentsReported)
	}
	if err := s.operations.CompleteWeeklyReportOperation(ctx, actor.ID, operationID, result); err != nil {
		// Parts are delivered but completion was not recorded. The same
		// operation identity resumes safely: every part key reuses its
		// campaign, so the retry only re-records completion.
		return parents.WeeklyReportSendResult{}, fmt.Errorf("%w: %v", ErrWeeklyReportSendIncomplete, err)
	}
	return result, nil
}
