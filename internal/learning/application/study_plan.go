package application

import (
	"context"
	"fmt"
	"strconv"
	"strings"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

const (
	studyPlanMaxSubjects   = 50
	studyPlanMaxCourses    = 50
	studyPlanMaxCandidates = 100
	studyPlanMaxItems      = 160
	studyPlanMaxDays       = 180
)

type StudyPlanRepository interface {
	CreateStudyPlan(context.Context, string, learning.StudyPlanWrite, []learning.StudyPlanItemSeed) (learning.StudyPlan, error)
	ListStudyPlans(context.Context, string, string, learning.StudyPlanStatus, int, int) (learning.StudyPlanPage, error)
	GetStudyPlan(context.Context, string, string) (learning.StudyPlan, error)
	UpdateStudyPlan(context.Context, string, string, learning.StudyPlanPatch, []learning.StudyPlanItemSeed) (learning.StudyPlan, error)
	DeleteStudyPlan(context.Context, string, string) error
	CompletedStudyPlanLessons(context.Context, string, []learning.StudyPlanLessonRef) (map[string]bool, error)
}

type StudyPlanTaxonomyResolver interface {
	ValidateStudyPlanScope(context.Context, string, []string) (bool, error)
}

type StudyPlanContentResolver interface {
	ValidateStudyPlanCourses(context.Context, string, []string, []string) (bool, error)
	ListStudyPlanResources(context.Context, string, []string, []string, int) ([]content.StudyPlanResource, error)
}

type StudyPlanAssessmentResolver interface {
	ListStudyPlanResources(context.Context, string, string, []string, []string, int) ([]assessment.StudyPlanResource, error)
	CompletedStudyPlanAssessments(context.Context, string, []string) (map[string]bool, error)
}

type StudyPlanService struct {
	repo        StudyPlanRepository
	taxonomy    StudyPlanTaxonomyResolver
	content     StudyPlanContentResolver
	assessments StudyPlanAssessmentResolver
}

func NewStudyPlanService(
	repo StudyPlanRepository,
	taxonomy StudyPlanTaxonomyResolver,
	contentResolver StudyPlanContentResolver,
	assessmentResolver StudyPlanAssessmentResolver,
) *StudyPlanService {
	return &StudyPlanService{
		repo: repo, taxonomy: taxonomy, content: contentResolver, assessments: assessmentResolver,
	}
}

func (s *StudyPlanService) Create(
	ctx context.Context,
	actor identity.User,
	write learning.StudyPlanWrite,
) (learning.StudyPlan, error) {
	if requireStudent(actor) != nil {
		return learning.StudyPlan{}, ErrForbidden
	}
	var err error
	write, err = normalizeStudyPlanWrite(write)
	if err != nil {
		return learning.StudyPlan{}, err
	}
	if err = s.validatePlanScope(ctx, write); err != nil {
		return learning.StudyPlan{}, err
	}
	items, err := s.generateItems(ctx, actor.ID, write)
	if err != nil {
		return learning.StudyPlan{}, err
	}
	plan, err := s.repo.CreateStudyPlan(ctx, actor.ID, write, items)
	if err != nil {
		return learning.StudyPlan{}, err
	}
	return s.hydrate(ctx, actor.ID, plan)
}

func (s *StudyPlanService) List(
	ctx context.Context,
	actor identity.User,
	pathID string,
	status learning.StudyPlanStatus,
	page, limit int,
) (learning.StudyPlanPage, error) {
	if requireStudent(actor) != nil {
		return learning.StudyPlanPage{}, ErrForbidden
	}
	pathID = strings.TrimSpace(pathID)
	if pathID == "" {
		return learning.StudyPlanPage{}, ErrInvalidInput
	}
	if status == "" {
		status = learning.StudyPlanActive
	}
	if !learning.ValidStudyPlanStatus(status) {
		return learning.StudyPlanPage{}, ErrInvalidInput
	}
	if page < 1 {
		page = 1
	}
	if page > 10000 {
		return learning.StudyPlanPage{}, ErrInvalidInput
	}
	if limit < 1 {
		limit = 20
	}
	if limit > 100 {
		limit = 100
	}
	if s.taxonomy == nil {
		return learning.StudyPlanPage{}, ErrForbidden
	}
	ok, err := s.taxonomy.ValidateStudyPlanScope(ctx, pathID, nil)
	if err != nil {
		return learning.StudyPlanPage{}, err
	}
	if !ok {
		return learning.StudyPlanPage{}, ErrInvalidInput
	}
	return s.repo.ListStudyPlans(ctx, actor.ID, pathID, status, page, limit)
}

func (s *StudyPlanService) Get(ctx context.Context, actor identity.User, id string) (learning.StudyPlan, error) {
	if requireStudent(actor) != nil {
		return learning.StudyPlan{}, ErrForbidden
	}
	id = strings.TrimSpace(id)
	if id == "" {
		return learning.StudyPlan{}, ErrInvalidInput
	}
	plan, err := s.repo.GetStudyPlan(ctx, actor.ID, id)
	if err != nil {
		return learning.StudyPlan{}, err
	}
	return s.hydrate(ctx, actor.ID, plan)
}

func (s *StudyPlanService) Update(
	ctx context.Context,
	actor identity.User,
	id string,
	patch learning.StudyPlanPatch,
) (learning.StudyPlan, error) {
	if requireStudent(actor) != nil {
		return learning.StudyPlan{}, ErrForbidden
	}
	id = strings.TrimSpace(id)
	if id == "" || patch.ExpectedUpdatedAt.IsZero() {
		return learning.StudyPlan{}, ErrInvalidInput
	}
	write, err := normalizeStudyPlanWrite(patch.StudyPlanWrite)
	if err != nil {
		return learning.StudyPlan{}, err
	}
	patch.StudyPlanWrite = write
	if err = s.validatePlanScope(ctx, write); err != nil {
		return learning.StudyPlan{}, err
	}
	items, err := s.generateItems(ctx, actor.ID, write)
	if err != nil {
		return learning.StudyPlan{}, err
	}
	plan, err := s.repo.UpdateStudyPlan(ctx, actor.ID, id, patch, items)
	if err != nil {
		return learning.StudyPlan{}, err
	}
	return s.hydrate(ctx, actor.ID, plan)
}

func (s *StudyPlanService) Delete(ctx context.Context, actor identity.User, id string) error {
	if requireStudent(actor) != nil {
		return ErrForbidden
	}
	id = strings.TrimSpace(id)
	if id == "" {
		return ErrInvalidInput
	}
	return s.repo.DeleteStudyPlan(ctx, actor.ID, id)
}

func (s *StudyPlanService) hydrate(
	ctx context.Context,
	student string,
	plan learning.StudyPlan,
) (learning.StudyPlan, error) {
	contentItems, err := s.content.ListStudyPlanResources(
		ctx, plan.PathID, plan.SubjectIDs, plan.CourseIDs, studyPlanMaxCandidates,
	)
	if err != nil {
		return plan, err
	}
	assessmentItems, err := s.assessments.ListStudyPlanResources(
		ctx, student, plan.PathID, plan.SubjectIDs, plan.CourseIDs, studyPlanMaxCandidates,
	)
	if err != nil {
		return plan, err
	}
	contentByKey := map[string]content.StudyPlanResource{}
	for _, item := range contentItems {
		contentByKey[string(item.Kind)+":"+item.ID+":"+item.CourseID] = item
		if item.Kind == content.StudyPlanLibraryResource {
			contentByKey[string(item.Kind)+":"+item.ID+":"] = item
		}
	}
	assessmentByID := map[string]assessment.StudyPlanResource{}
	for _, item := range assessmentItems {
		assessmentByID[item.PlacementID] = item
	}
	refs := make([]learning.StudyPlanLessonRef, 0)
	assessmentRefs := make([]string, 0)
	for _, item := range plan.Items {
		if item.ItemType == learning.StudyPlanLesson {
			refs = append(refs, learning.StudyPlanLessonRef{LessonID: item.LessonID, CourseID: item.CourseID})
		}
		if item.ItemType == learning.StudyPlanAssessment && item.AssessmentPlacementID != "" {
			assessmentRefs = append(assessmentRefs, item.AssessmentPlacementID)
		}
	}
	completedLessons, err := s.repo.CompletedStudyPlanLessons(ctx, student, refs)
	if err != nil {
		return plan, err
	}
	completedAssessments, err := s.assessments.CompletedStudyPlanAssessments(ctx, student, assessmentRefs)
	if err != nil {
		return plan, err
	}
	for i := range plan.Items {
		item := &plan.Items[i]
		item.Available = false
		switch item.ItemType {
		case learning.StudyPlanLesson:
			item.Completed = completedLessons[item.LessonID+":"+item.CourseID]
			if resource, ok := contentByKey["lesson:"+item.LessonID+":"+item.CourseID]; ok {
				item.Title = resource.Title
				item.Completed = completedLessons[item.LessonID+":"+item.CourseID]
				item.Available = true
			}
		case learning.StudyPlanResource:
			if resource, ok := contentByKey["resource:"+item.LibraryItemID+":"]; ok {
				item.Title = resource.Title
				item.ExternalURL = resource.ExternalURL
				item.Available = true
			}
		case learning.StudyPlanAssessment:
			item.Completed = completedAssessments[item.AssessmentPlacementID]
			if resource, ok := assessmentByID[item.AssessmentPlacementID]; ok {
				item.Title = resource.Title
				item.Completed = resource.Completed
				item.Available = resource.CanStart || resource.Completed
				item.AssessmentSlot = string(resource.Slot)
			}
		}
		if item.Title == "" {
			item.Title = fmt.Sprintf("مهمة %d", item.SortOrder+1)
		}
	}
	return plan, nil
}

func ParseStudyPlanTime(value string) (int, int, error) {
	t, err := time.Parse("15:04", strings.TrimSpace(value))
	if err != nil {
		return 0, 0, ErrInvalidInput
	}
	hour, _ := strconv.Atoi(t.Format("15"))
	minute, _ := strconv.Atoi(t.Format("04"))
	return hour, minute, nil
}
