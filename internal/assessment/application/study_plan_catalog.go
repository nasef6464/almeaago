package application

import (
	"context"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

type StudyPlanResourceRepository interface {
	ListStudyPlanResources(context.Context, string, string, []string, []string, int) ([]assessment.StudyPlanResource, error)
	CompletedStudyPlanAssessments(context.Context, string, []string) (map[string]bool, error)
}

type StudyPlanCatalog struct {
	repo   StudyPlanResourceRepository
	access CommerceAccessResolver
}

func NewStudyPlanCatalog(repo StudyPlanResourceRepository, access CommerceAccessResolver) *StudyPlanCatalog {
	return &StudyPlanCatalog{repo: repo, access: access}
}

func (c *StudyPlanCatalog) CompletedStudyPlanAssessments(ctx context.Context, studentID string, placementIDs []string) (map[string]bool, error) {
	return c.repo.CompletedStudyPlanAssessments(ctx, studentID, placementIDs)
}

func (c *StudyPlanCatalog) ListStudyPlanResources(
	ctx context.Context,
	studentID, pathID string,
	subjectIDs, courseIDs []string,
	limit int,
) ([]assessment.StudyPlanResource, error) {
	rows, err := c.repo.ListStudyPlanResources(ctx, studentID, pathID, subjectIDs, courseIDs, limit)
	if err != nil {
		return nil, err
	}
	return c.authorizedResources(ctx, studentID, pathID, rows)
}

type studyPlanPreviewRepository interface {
	ListStudyPlanPreviewResources(context.Context, string, string, []string, []string, int) ([]assessment.StudyPlanResource, error)
}

func (c *StudyPlanCatalog) ListStudyPlanPreviewResources(ctx context.Context, studentID, pathID string, subjectIDs, courseIDs []string, limit int) ([]assessment.StudyPlanResource, error) {
	repo, ok := c.repo.(studyPlanPreviewRepository)
	if !ok {
		return nil, assessment.ErrConflict
	}
	rows, err := repo.ListStudyPlanPreviewResources(ctx, studentID, pathID, subjectIDs, courseIDs, limit)
	if err != nil {
		return nil, err
	}
	return c.authorizedResources(ctx, studentID, pathID, rows)
}

func (c *StudyPlanCatalog) authorizedResources(ctx context.Context, studentID, pathID string, rows []assessment.StudyPlanResource) ([]assessment.StudyPlanResource, error) {
	out := make([]assessment.StudyPlanResource, 0, len(rows))
	for _, item := range rows {
		scope := assessment.AccessContext{
			AssessmentID: item.AssessmentID, AssessmentKind: item.AssessmentKind, BaseAccess: item.BaseAccessType,
			PlacementID: item.PlacementID, PlacementSlot: item.Slot, PlacementAccess: item.PlacementAccess,
			PathID: pathID, SubjectID: item.SubjectID, CourseID: item.CourseID,
		}
		allowed, _, accessErr := resolvePlacementAssessmentAccess(ctx, c.access, studentID, scope)
		if accessErr != nil {
			return nil, accessErr
		}
		if allowed {
			out = append(out, item)
		}
	}
	return out, nil
}
