package application

import (
	"context"
	"strings"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type PlacementRepository interface {
	CreatePlacement(context.Context, string, string, assessment.PlacementWrite) (assessment.Placement, error)
	GetPlacement(context.Context, string) (assessment.Placement, error)
	ListPlacements(context.Context, string, int, int) (assessment.PlacementPage, error)
	PatchPlacement(context.Context, string, string, time.Time, assessment.PlacementAccessType, bool, int, *assessment.CoursePlacementGuard) (assessment.Placement, error)
	ListLearnerPlacements(context.Context, string, assessment.LearnerPlacementQuery) (assessment.LearnerPlacementPage, error)
	GetPlacementAccessContext(context.Context, string) (assessment.AccessContext, error)
	FindPlacementStart(context.Context, string, string, string) (assessment.Attempt, bool, error)
	StartPlacement(context.Context, string, string, string) (assessment.Attempt, error)
}

type placementProgressRepository interface {
	CountLearnerPlacementProgress(context.Context, string, assessment.LearnerPlacementQuery) (assessment.PlacementProgress, error)
}

type staffPlacementListRepository interface {
	ListStaffTopicPlacements(context.Context, assessment.StaffPlacementQuery) (assessment.StaffPlacementPage, error)
}

type PlacementContentResolver interface {
	ValidateAssessmentPlacementTarget(context.Context, string, string, string, string, string, string) (bool, error)
	LearnerAssessmentScopeVisible(context.Context, string, string) (bool, error)
}

type PlacementService struct {
	repo            PlacementRepository
	definitions     *Service
	content         PlacementContentResolver
	courseAuthority CoursePlacementAuthority
	access          CommerceAccessResolver
}

func NewPlacementService(repo PlacementRepository, definitions *Service, content PlacementContentResolver) *PlacementService {
	return &PlacementService{repo: repo, definitions: definitions, content: content}
}

func NewPlacementServiceWithCommerce(repo PlacementRepository, definitions *Service, content PlacementContentResolver, access CommerceAccessResolver) *PlacementService {
	return &PlacementService{repo: repo, definitions: definitions, content: content, access: access}
}

func normalizePlacementTarget(w *assessment.PlacementWrite) error {
	w.PathID = strings.TrimSpace(w.PathID)
	w.SubjectID = strings.TrimSpace(w.SubjectID)
	w.CourseID = strings.TrimSpace(w.CourseID)
	w.LessonID = strings.TrimSpace(w.LessonID)
	w.TopicID = strings.TrimSpace(w.TopicID)
	if w.AccessType == "" {
		w.AccessType = assessment.PlacementAccessInherit
	}
	if !assessment.ValidPlacementAccessType(w.AccessType) {
		return ErrInvalidInput
	}
	if !assessment.ValidPlacementSlot(w.Slot) || w.PathID == "" || w.SubjectID == "" || w.SortOrder < 0 {
		return ErrInvalidInput
	}
	switch w.Slot {
	case assessment.PlacementTraining, assessment.PlacementTests:
		if w.CourseID != "" || w.LessonID != "" || w.TopicID != "" {
			return ErrInvalidInput
		}
	case assessment.PlacementFoundation:
		if w.TopicID == "" || w.CourseID != "" || w.LessonID != "" {
			return ErrInvalidInput
		}
	case assessment.PlacementCourse:
		if w.CourseID == "" || w.TopicID != "" {
			return ErrInvalidInput
		}
	default:
		return ErrInvalidInput
	}
	return nil
}

func (s *PlacementService) validateContent(ctx context.Context, w assessment.PlacementWrite) error {
	if s.content == nil {
		return ErrForbidden
	}
	ok, err := s.content.ValidateAssessmentPlacementTarget(
		ctx,
		string(w.Slot),
		w.PathID,
		w.SubjectID,
		w.CourseID,
		w.LessonID,
		w.TopicID,
	)
	if err != nil {
		return err
	}
	if !ok {
		return assessment.ErrConflict
	}
	return nil
}

func (s *PlacementService) validateLearnerScope(ctx context.Context, pathID, subjectID string) error {
	if s.content == nil {
		return ErrForbidden
	}
	visible, err := s.content.LearnerAssessmentScopeVisible(ctx, pathID, subjectID)
	if err != nil {
		return err
	}
	if !visible {
		return assessment.ErrNotFound
	}
	return nil
}

func (s *PlacementService) Create(ctx context.Context, actor identity.User, assessmentID string, w assessment.PlacementWrite) (assessment.Placement, error) {
	if s.definitions == nil {
		return assessment.Placement{}, ErrForbidden
	}
	assessmentID = strings.TrimSpace(assessmentID)
	if assessmentID == "" {
		return assessment.Placement{}, ErrInvalidInput
	}
	def, err := s.definitions.Get(ctx, actor, assessmentID)
	if err != nil {
		return assessment.Placement{}, err
	}
	if def.WorkflowStatus != assessment.WorkflowApproved || !def.IsPublished || def.PublishedVersion == nil {
		return assessment.Placement{}, ErrWorkflow
	}
	if err := normalizePlacementTarget(&w); err != nil {
		return assessment.Placement{}, err
	}
	if w.PathID != strings.TrimSpace(def.Version.PathID) || w.SubjectID != strings.TrimSpace(def.Version.SubjectID) {
		return assessment.Placement{}, assessment.ErrConflict
	}
	// Always overwrite any caller-supplied internal guard.
	w.CourseGuard, err = s.authorizeCoursePlacement(ctx, actor, def, w, false)
	if err != nil {
		return assessment.Placement{}, err
	}
	if w.Slot == assessment.PlacementCourse && w.ExpectedPublishedVersion != *def.PublishedVersion {
		return assessment.Placement{}, assessment.ErrVersionConflict
	}
	if err := s.validateContent(ctx, w); err != nil {
		return assessment.Placement{}, err
	}
	return s.repo.CreatePlacement(ctx, actor.ID, assessmentID, w)
}

func (s *PlacementService) List(ctx context.Context, actor identity.User, assessmentID string, page, limit int) (assessment.PlacementPage, error) {
	if s.definitions == nil {
		return assessment.PlacementPage{}, ErrForbidden
	}
	assessmentID = strings.TrimSpace(assessmentID)
	if assessmentID == "" {
		return assessment.PlacementPage{}, ErrInvalidInput
	}
	def, err := s.definitions.Get(ctx, actor, assessmentID)
	if err != nil {
		return assessment.PlacementPage{}, err
	}
	if page < 1 {
		page = 1
	}
	if page > 10000 {
		return assessment.PlacementPage{}, ErrInvalidInput
	}
	if limit < 1 {
		limit = 50
	}
	if limit > 100 {
		limit = 100
	}
	result, err := s.repo.ListPlacements(ctx, assessmentID, page, limit)
	if err != nil {
		return assessment.PlacementPage{}, err
	}
	if result.Items == nil {
		result.Items = []assessment.Placement{}
	}
	if def.IsPublished {
		result.PublishedVersion = def.PublishedVersion
	}
	return result, nil
}

func (s *PlacementService) ListStaffTopicPlacements(ctx context.Context, actor identity.User, slot assessment.PlacementSlot, topicID string, page, limit int) (assessment.StaffPlacementPage, error) {
	isAdmin := actor.HasRole(identity.RoleAdmin)
	isTeacher := actor.HasRole(identity.RoleTeacher)
	isSchoolStaff := actor.HasRole(identity.RoleSchoolAdmin) || actor.HasRole(identity.RoleSupervisor)
	if !isAdmin && !isTeacher && !isSchoolStaff {
		return assessment.StaffPlacementPage{}, ErrForbidden
	}
	if !isAdmin && !validUUID(strings.TrimSpace(actor.ID)) {
		return assessment.StaffPlacementPage{}, ErrForbidden
	}
	topicID = strings.TrimSpace(topicID)
	if !assessment.ValidPlacementSlot(slot) || !validUUID(topicID) {
		return assessment.StaffPlacementPage{}, ErrInvalidInput
	}
	if page < 1 {
		page = 1
	}
	if page > 10000 {
		return assessment.StaffPlacementPage{}, ErrInvalidInput
	}
	if limit < 1 {
		limit = 50
	}
	if limit > 100 {
		limit = 100
	}
	repo, ok := s.repo.(staffPlacementListRepository)
	if !ok {
		return assessment.StaffPlacementPage{}, ErrInvalidInput
	}
	result, err := repo.ListStaffTopicPlacements(ctx, assessment.StaffPlacementQuery{
		Slot:           slot,
		TopicID:        topicID,
		IsAdmin:        isAdmin,
		ActorUserID:    strings.TrimSpace(actor.ID),
		IncludeTeacher: !isAdmin && isTeacher,
		IncludeSchool:  !isAdmin && isSchoolStaff,
		Page:           page,
		Limit:          limit,
	})
	if err != nil {
		return assessment.StaffPlacementPage{}, err
	}
	if result.Items == nil {
		result.Items = []assessment.StaffPlacement{}
	}
	return result, nil
}

func (s *PlacementService) Patch(ctx context.Context, actor identity.User, placementID string, patch assessment.PlacementPatch) (assessment.Placement, error) {
	if s.definitions == nil {
		return assessment.Placement{}, ErrForbidden
	}
	placementID = strings.TrimSpace(placementID)
	if placementID == "" || patch.ExpectedUpdatedAt.IsZero() || patch.SortOrder < 0 {
		return assessment.Placement{}, ErrInvalidInput
	}
	current, err := s.repo.GetPlacement(ctx, placementID)
	if err != nil {
		return assessment.Placement{}, err
	}
	def, err := s.definitions.Get(ctx, actor, current.AssessmentID)
	if err != nil {
		return assessment.Placement{}, err
	}
	if patch.AccessType == "" {
		patch.AccessType = current.AccessType
	}
	if !assessment.ValidPlacementAccessType(patch.AccessType) {
		return assessment.Placement{}, ErrInvalidInput
	}
	guard, err := s.authorizeCoursePlacement(ctx, actor, def, placementTarget(current), !patch.IsVisible)
	if err != nil {
		return assessment.Placement{}, err
	}
	return s.repo.PatchPlacement(ctx, actor.ID, placementID, patch.ExpectedUpdatedAt, patch.AccessType, patch.IsVisible, patch.SortOrder, guard)
}

func learnerPlacementWrite(q assessment.LearnerPlacementQuery) assessment.PlacementWrite {
	return assessment.PlacementWrite{
		Slot:      q.Slot,
		PathID:    q.PathID,
		SubjectID: q.SubjectID,
		CourseID:  q.CourseID,
		LessonID:  q.LessonID,
		TopicID:   q.TopicID,
		IsVisible: true,
	}
}

func canAccessLearner(a identity.User) bool {
	if strings.TrimSpace(a.ID) == "" {
		return true // anonymous / guest preview allowed
	}
	return a.HasRole(identity.RoleStudent) ||
		a.HasRole(identity.RoleAdmin) ||
		a.HasRole(identity.RoleAdmin) ||
		a.HasRole(identity.RoleTeacher) ||
		a.HasRole(identity.RoleSchoolAdmin) ||
		a.HasRole(identity.RoleSupervisor)
}

func canStartPlacement(a identity.User) bool {
	return a.HasRole(identity.RoleStudent) ||
		a.HasRole(identity.RoleAdmin) ||
		a.HasRole(identity.RoleAdmin) ||
		a.HasRole(identity.RoleTeacher)
}

func (s *PlacementService) Learner(ctx context.Context, actor identity.User, q assessment.LearnerPlacementQuery) (assessment.LearnerPlacementPage, error) {
	if !validLearnerAssessmentKind(q.AssessmentKind) {
		return assessment.LearnerPlacementPage{}, ErrInvalidInput
	}
	if q.CollectionID != "" && (len(q.CollectionID) != 36 || (q.Slot != assessment.PlacementTraining && q.Slot != assessment.PlacementTests && q.Slot != assessment.PlacementFoundation)) {
		return assessment.LearnerPlacementPage{}, ErrInvalidInput
	}
	if !canAccessLearner(actor) {
		return assessment.LearnerPlacementPage{}, ErrForbidden
	}
	q.PathID = strings.TrimSpace(q.PathID)
	q.SubjectID = strings.TrimSpace(q.SubjectID)
	q.CourseID = strings.TrimSpace(q.CourseID)
	q.LessonID = strings.TrimSpace(q.LessonID)
	q.TopicID = strings.TrimSpace(q.TopicID)
	if q.Page < 1 {
		q.Page = 1
	}
	if q.Page > 10000 {
		return assessment.LearnerPlacementPage{}, ErrInvalidInput
	}
	if q.Limit < 1 {
		q.Limit = 30
	}
	if q.Limit > 100 {
		q.Limit = 100
	}
	target := learnerPlacementWrite(q)
	if err := normalizePlacementTarget(&target); err != nil {
		return assessment.LearnerPlacementPage{}, err
	}
	if err := s.validateLearnerScope(ctx, target.PathID, target.SubjectID); err != nil {
		return assessment.LearnerPlacementPage{}, err
	}
	if err := s.validateContent(ctx, target); err != nil {
		return assessment.LearnerPlacementPage{}, err
	}
	q.PathID, q.SubjectID, q.CourseID, q.LessonID, q.TopicID = target.PathID, target.SubjectID, target.CourseID, target.LessonID, target.TopicID
	page, err := s.repo.ListLearnerPlacements(ctx, actor.ID, q)
	if err != nil {
		return assessment.LearnerPlacementPage{}, err
	}
	if page.Items == nil {
		page.Items = []assessment.LearnerPlacement{}
	}
	isAdminOrTrainer := actor.HasRole(identity.RoleAdmin)
	for i := range page.Items {
		item := &page.Items[i]
		if isAdminOrTrainer {
			item.AccessAllowed = true
			item.AccessReason = "admin_preview"
			item.CanStart = true
			continue
		}
		scope := assessment.AccessContext{
			AssessmentID: item.AssessmentID, AssessmentKind: item.AssessmentKind, BaseAccess: item.BaseAccessType,
			PlacementID: item.PlacementID, PlacementSlot: item.Slot, PlacementAccess: item.AccessType,
			PathID: item.PathID, SubjectID: item.SubjectID, CourseID: item.CourseID,
		}
		allowed, reason, accessErr := resolvePlacementAssessmentAccess(ctx, s.access, actor.ID, scope)
		if accessErr != nil {
			return assessment.LearnerPlacementPage{}, accessErr
		}
		item.AccessAllowed = allowed
		item.AccessReason = reason
		item.CanStart = item.AttemptCount < item.MaxAttempts && allowed
	}
	return page, nil
}

// SubjectProgress counts only the signed-in student's submitted placements in
// the exact visible subject and slot, across all pages.

func validLearnerAssessmentKind(kind assessment.Kind) bool {
	return kind == "" || kind == assessment.KindNormal || kind == assessment.KindMock
}

func (s *PlacementService) SubjectProgress(ctx context.Context, actor identity.User, pathID, subjectID string, slot assessment.PlacementSlot, kinds ...assessment.Kind) (assessment.PlacementProgress, error) {
	var kind assessment.Kind
	if len(kinds) > 1 || (len(kinds) == 1 && !validLearnerAssessmentKind(kinds[0])) {
		return assessment.PlacementProgress{}, ErrInvalidInput
	}
	if len(kinds) == 1 {
		kind = kinds[0]
	}

	if strings.TrimSpace(actor.ID) == "" || !canAccessLearner(actor) {
		return assessment.PlacementProgress{}, ErrForbidden
	}
	if slot != assessment.PlacementTraining && slot != assessment.PlacementTests {
		return assessment.PlacementProgress{}, ErrInvalidInput
	}
	target := assessment.PlacementWrite{PathID: pathID, SubjectID: subjectID, Slot: slot}
	if err := normalizePlacementTarget(&target); err != nil {
		return assessment.PlacementProgress{}, err
	}
	if err := s.validateLearnerScope(ctx, target.PathID, target.SubjectID); err != nil {
		return assessment.PlacementProgress{}, err
	}
	if err := s.validateContent(ctx, target); err != nil {
		return assessment.PlacementProgress{}, err
	}
	repo, ok := s.repo.(placementProgressRepository)
	if !ok {
		return assessment.PlacementProgress{}, ErrForbidden
	}
	return repo.CountLearnerPlacementProgress(ctx, actor.ID, assessment.LearnerPlacementQuery{PathID: target.PathID, SubjectID: target.SubjectID, Slot: slot, AssessmentKind: kind})
}

func (s *PlacementService) Start(ctx context.Context, actor identity.User, placementID, startKey string) (assessment.Attempt, error) {
	if !canStartPlacement(actor) {
		return assessment.Attempt{}, ErrForbidden
	}
	placementID = strings.TrimSpace(placementID)
	startKey = key(startKey)
	if placementID == "" || startKey == "" {
		return assessment.Attempt{}, ErrInvalidInput
	}
	existing, found, err := s.repo.FindPlacementStart(ctx, actor.ID, placementID, startKey)
	if err != nil {
		return assessment.Attempt{}, err
	}
	if found {
		return existing, nil
	}
	placement, err := s.repo.GetPlacement(ctx, placementID)
	if err != nil {
		return assessment.Attempt{}, err
	}
	if !placement.IsVisible {
		return assessment.Attempt{}, ErrForbidden
	}
	if err = s.validateLearnerScope(ctx, placement.PathID, placement.SubjectID); err != nil {
		return assessment.Attempt{}, err
	}
	target := assessment.PlacementWrite{
		Slot: placement.Slot, PathID: placement.PathID, SubjectID: placement.SubjectID,
		CourseID: placement.CourseID, LessonID: placement.LessonID, TopicID: placement.TopicID, IsVisible: true,
	}
	if err = s.validateContent(ctx, target); err != nil {
		return assessment.Attempt{}, err
	}
	scope, err := s.repo.GetPlacementAccessContext(ctx, placementID)
	if err != nil {
		return assessment.Attempt{}, err
	}
	allowed, _, err := resolvePlacementAssessmentAccess(ctx, s.access, actor.ID, scope)
	if err != nil {
		return assessment.Attempt{}, err
	}
	if !allowed {
		return assessment.Attempt{}, ErrForbidden
	}
	return s.repo.StartPlacement(ctx, actor.ID, placementID, startKey)
}
