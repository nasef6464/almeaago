package application

import (
	"context"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type schoolPublicationRepo struct {
	*stubRepo
	canManage        bool
	classes          []assessment.PublicationClass
	published        bool
	publishedActor   string
	publishedID      string
	publishedRev     int
	publishedOwner   assessment.OwnerType
	publishedClasses []string
}

func (r *schoolPublicationRepo) CanManageSchool(context.Context, string, string) (bool, error) {
	return r.canManage, nil
}

func (r *schoolPublicationRepo) SupervisorPublicationClasses(context.Context, string, string) ([]assessment.PublicationClass, error) {
	return r.classes, nil
}

func (r *schoolPublicationRepo) PublishSchoolDraft(_ context.Context, actor, id string, rev int, owner assessment.OwnerType, classes []string) error {
	r.published = true
	r.publishedActor = actor
	r.publishedID = id
	r.publishedRev = rev
	r.publishedOwner = owner
	r.publishedClasses = append([]string(nil), classes...)
	return nil
}

func supervisorUser() identity.User {
	return identity.User{ID: "00000000-0000-4000-8000-0000000000c1", Roles: []identity.Role{identity.RoleSupervisor}}
}

const (
	publicationAssessmentID = "00000000-0000-4000-8000-000000000040"
	publicationClassID      = "00000000-0000-4000-8000-000000000041"
	publicationQuestionID   = "00000000-0000-4000-8000-000000000042"
	publicationSchoolID     = "00000000-0000-4000-8000-000000000043"
)

func publishableAssessment(owner assessment.OwnerType, ownerID string) assessment.Assessment {
	return assessment.Assessment{
		ID:        publicationAssessmentID,
		OwnerType: owner,
		OwnerUserID: func() string {
			if owner == assessment.OwnerTeacher {
				return ownerID
			}
			return ""
		}(),
		OwnerSchoolID: func() string {
			if owner == assessment.OwnerSchool {
				return ownerID
			}
			return ""
		}(),
		WorkflowStatus: assessment.WorkflowDraft,
		Version:        assessment.Version{AccessType: assessment.AccessPrivate, Kind: assessment.KindNormal},
		Questions:      []assessment.QuestionPlacement{{QuestionID: publicationQuestionID, QuestionVersion: 1, Points: 1}},
	}
}

func TestTeacherPublishesOwnSchoolDraftToClasses(t *testing.T) {
	r := &schoolPublicationRepo{stubRepo: &stubRepo{item: publishableAssessment(assessment.OwnerTeacher, teacher().ID)}}
	svc := NewService(r)
	if err := svc.PublishSchoolDraft(context.Background(), teacher(), publicationAssessmentID, 1, []string{publicationClassID}); err != nil {
		t.Fatalf("publish school draft: %v", err)
	}
	if !r.published || r.publishedActor != teacher().ID || r.publishedID != publicationAssessmentID || r.publishedRev != 1 || r.publishedOwner != assessment.OwnerTeacher || len(r.publishedClasses) != 1 || r.publishedClasses[0] != publicationClassID {
		t.Fatalf("unexpected publication call: %+v", r)
	}
}

func TestSchoolPublicationRejectsInvalidOrForeignActor(t *testing.T) {
	item := publishableAssessment(assessment.OwnerTeacher, teacher().ID)
	r := &schoolPublicationRepo{stubRepo: &stubRepo{item: item}}
	svc := NewService(r)
	if err := svc.PublishSchoolDraft(context.Background(), teacher(), publicationAssessmentID, 1, []string{"not-a-uuid"}); err != ErrInvalidInput {
		t.Fatalf("invalid class id must be rejected, got %v", err)
	}
	otherTeacher := identity.User{ID: "00000000-0000-4000-8000-0000000000b2", Roles: []identity.Role{identity.RoleTeacher}}
	if err := svc.PublishSchoolDraft(context.Background(), otherTeacher, publicationAssessmentID, 1, []string{publicationClassID}); err != ErrForbidden {
		t.Fatalf("foreign teacher must be forbidden, got %v", err)
	}
	if r.published {
		t.Fatal("invalid calls must not publish")
	}
}

func TestSchoolPublicationRequiresDraftPrivateAssessment(t *testing.T) {
	r := &schoolPublicationRepo{stubRepo: &stubRepo{item: publishableAssessment(assessment.OwnerTeacher, teacher().ID)}}
	r.item.WorkflowStatus = assessment.WorkflowApproved
	svc := NewService(r)
	if err := svc.PublishSchoolDraft(context.Background(), teacher(), publicationAssessmentID, 1, []string{publicationClassID}); err != ErrWorkflow {
		t.Fatalf("approved item must fail workflow check, got %v", err)
	}
	if r.published {
		t.Fatal("non-draft must not publish")
	}
}

func TestSupervisorListsClassesAndPublishesSchoolDraft(t *testing.T) {
	item := publishableAssessment(assessment.OwnerSchool, publicationSchoolID)
	r := &schoolPublicationRepo{stubRepo: &stubRepo{item: item}, canManage: true, classes: []assessment.PublicationClass{{ID: publicationClassID, Name: "الفصل الأول"}}}
	svc := NewService(r)
	classes, err := svc.SupervisorPublicationClasses(context.Background(), supervisorUser(), publicationAssessmentID)
	if err != nil || len(classes) != 1 || classes[0].ID != publicationClassID {
		t.Fatalf("supervisor classes = %+v err=%v", classes, err)
	}
	if err := svc.PublishSchoolDraft(context.Background(), supervisorUser(), publicationAssessmentID, 1, []string{publicationClassID}); err != nil {
		t.Fatalf("supervisor publish school draft: %v", err)
	}
	if !r.published || r.publishedOwner != assessment.OwnerSchool {
		t.Fatalf("expected supervisor publication of school item: %+v", r)
	}
}
