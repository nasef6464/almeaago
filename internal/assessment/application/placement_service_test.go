package application

import (
	"context"
	"errors"
	"testing"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type placementRepoStub struct {
	placement     assessment.Placement
	page          assessment.PlacementPage
	learner       assessment.LearnerPlacementPage
	attempt       assessment.Attempt
	lastLearner   assessment.LearnerPlacementQuery
	access        assessment.AccessContext
	startCalls    int
	foundExisting bool
}

func (r *placementRepoStub) CreatePlacement(context.Context, string, string, assessment.PlacementWrite) (assessment.Placement, error) {
	return r.placement, nil
}
func (r *placementRepoStub) GetPlacement(context.Context, string) (assessment.Placement, error) {
	return r.placement, nil
}
func (r *placementRepoStub) ListPlacements(context.Context, string, int, int) (assessment.PlacementPage, error) {
	return r.page, nil
}
func (r *placementRepoStub) PatchPlacement(context.Context, string, string, time.Time, assessment.PlacementAccessType, bool, int, *assessment.CoursePlacementGuard) (assessment.Placement, error) {
	return r.placement, nil
}
func (r *placementRepoStub) ListLearnerPlacements(_ context.Context, _ string, q assessment.LearnerPlacementQuery) (assessment.LearnerPlacementPage, error) {
	r.lastLearner = q
	return r.learner, nil
}
func (r *placementRepoStub) GetPlacementAccessContext(context.Context, string) (assessment.AccessContext, error) {
	if r.access.AssessmentKind != "" {
		return r.access, nil
	}
	placementAccess := r.placement.AccessType
	if placementAccess == "" {
		placementAccess = assessment.PlacementAccessInherit
	}
	return assessment.AccessContext{
		AssessmentID: "assessment-1", AssessmentKind: assessment.KindNormal, BaseAccess: assessment.AccessFree,
		PlacementID: r.placement.ID, PlacementSlot: r.placement.Slot, PlacementAccess: placementAccess,
		PathID: r.placement.PathID, SubjectID: r.placement.SubjectID, CourseID: r.placement.CourseID,
	}, nil
}
func (r *placementRepoStub) FindPlacementStart(context.Context, string, string, string) (assessment.Attempt, bool, error) {
	return r.attempt, r.foundExisting, nil
}
func (r *placementRepoStub) StartPlacement(context.Context, string, string, string) (assessment.Attempt, error) {
	r.startCalls++
	return r.attempt, nil
}

type placementContentStub struct {
	ok     bool
	hidden bool
}

type progressRepoStub struct {
	*placementRepoStub
	student string
	query   assessment.LearnerPlacementQuery
}

func (r *progressRepoStub) CountLearnerPlacementProgress(_ context.Context, student string, q assessment.LearnerPlacementQuery) (assessment.PlacementProgress, error) {
	r.student, r.query = student, q
	return assessment.PlacementProgress{Total: 75, Completed: 2}, nil
}

func TestSubjectProgressRequiresExactVisibleStudentScope(t *testing.T) {
	repo := &progressRepoStub{placementRepoStub: &placementRepoStub{}}
	service := NewPlacementService(repo, nil, placementContentStub{ok: true})
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	result, err := service.SubjectProgress(context.Background(), student, " path-1 ", " subject-1 ", assessment.PlacementTraining)
	if err != nil || result.Total != 75 || result.Completed != 2 || repo.student != student.ID || repo.query.PathID != "path-1" || repo.query.SubjectID != "subject-1" {
		t.Fatalf("invalid progress scope/result: %+v %+v %v", result, repo.query, err)
	}
	if _, err := service.SubjectProgress(context.Background(), identity.User{}, "path-1", "subject-1", assessment.PlacementTraining); !errors.Is(err, ErrForbidden) {
		t.Fatalf("guest access: %v", err)
	}
	if _, err := service.SubjectProgress(context.Background(), student, "path-1", "", assessment.PlacementTraining); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("missing subject: %v", err)
	}
	if _, err := service.SubjectProgress(context.Background(), student, "path-1", "subject-1", assessment.PlacementCourse); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid slot: %v", err)
	}
	hidden := NewPlacementService(repo, nil, placementContentStub{ok: true, hidden: true})
	if _, err := hidden.SubjectProgress(context.Background(), student, "path-1", "subject-1", assessment.PlacementTraining); err == nil {
		t.Fatal("hidden subject must not reveal progress")
	}
}

func (c placementContentStub) ValidateAssessmentPlacementTarget(context.Context, string, string, string, string, string, string) (bool, error) {
	return c.ok, nil
}
func (c placementContentStub) LearnerAssessmentScopeVisible(context.Context, string, string) (bool, error) {
	return !c.hidden, nil
}

func TestHiddenScopeBlocksNewPlacementsButPreservesExistingAttempt(t *testing.T) {
	for _, slot := range []assessment.PlacementSlot{assessment.PlacementTraining, assessment.PlacementTests, assessment.PlacementFoundation, assessment.PlacementCourse} {
		repo := &placementRepoStub{placement: assessment.Placement{ID: "placement", Slot: slot, PathID: "path", SubjectID: "subject", IsVisible: true}}
		query := assessment.LearnerPlacementQuery{Slot: slot, PathID: "path", SubjectID: "subject"}
		if slot == assessment.PlacementFoundation {
			repo.placement.TopicID = "topic"
			query.TopicID = "topic"
		}
		if slot == assessment.PlacementCourse {
			repo.placement.CourseID = "course"
			query.CourseID = "course"
		}
		s := NewPlacementService(repo, nil, placementContentStub{ok: true, hidden: true})
		student := identity.User{ID: "student", Roles: []identity.Role{identity.RoleStudent}}
		if _, err := s.Learner(context.Background(), student, query); err == nil {
			t.Fatalf("%s hidden listing allowed", slot)
		}
		if _, err := s.Start(context.Background(), student, "placement", "start-key"); err == nil || repo.startCalls != 0 {
			t.Fatalf("%s hidden start: %v", slot, err)
		}
		repo.foundExisting = true
		repo.attempt = assessment.Attempt{ID: "existing"}
		attempt, err := s.Start(context.Background(), student, "placement", "start-key")
		if err != nil || attempt.ID != "existing" || repo.startCalls != 0 {
			t.Fatalf("%s existing attempt: %+v %v", slot, attempt, err)
		}
	}
}

type definitionRepoStub struct{ a assessment.Assessment }

func (r *definitionRepoStub) List(context.Context, assessment.ListQuery) (assessment.Page, error) {
	return assessment.Page{}, nil
}
func (r *definitionRepoStub) Get(context.Context, string) (assessment.Assessment, error) {
	return r.a, nil
}
func (r *definitionRepoStub) Create(context.Context, string, assessment.Write) (assessment.Assessment, error) {
	return assessment.Assessment{}, nil
}
func (r *definitionRepoStub) Update(context.Context, string, string, int, assessment.Write) (assessment.Assessment, error) {
	return assessment.Assessment{}, nil
}
func (r *definitionRepoStub) SetWorkflow(context.Context, string, string, int, assessment.WorkflowStatus, string) (assessment.Assessment, error) {
	return assessment.Assessment{}, nil
}
func (r *definitionRepoStub) SetPublication(context.Context, string, string, int, bool) (assessment.Assessment, error) {
	return assessment.Assessment{}, nil
}
func (r *definitionRepoStub) SetVisibility(context.Context, string, string, int, bool) (assessment.Assessment, error) {
	return assessment.Assessment{}, nil
}
func (r *definitionRepoStub) CanAuthor(context.Context, string, string, string) (bool, error) {
	return true, nil
}

func placementDefinition(owner string) assessment.Assessment {
	v := 1
	return assessment.Assessment{
		ID: "00000000-0000-4000-8000-000000000001", OwnerType: assessment.OwnerTeacher, OwnerUserID: owner, AssignedTeacherID: owner,
		WorkflowStatus: assessment.WorkflowApproved, PublishedVersion: &v, IsPublished: true, IsVisible: true, Revision: 1,
		Version: assessment.Version{Version: 1, PathID: "path-1", SubjectID: "subject-1"},
	}
}
func placementTeacher(id string) identity.User {
	return identity.User{ID: id, Roles: []identity.Role{identity.RoleTeacher}}
}

func TestStaffPlacementListReturnsEmptyArray(t *testing.T) {
	repo := &placementRepoStub{}
	defs := NewService(&definitionRepoStub{a: placementDefinition("teacher-1")})
	service := NewPlacementService(repo, defs, placementContentStub{ok: true})
	page, err := service.List(context.Background(), placementTeacher("teacher-1"), "00000000-0000-4000-8000-000000000001", 1, 100)
	if err != nil || page.Items == nil || len(page.Items) != 0 {
		t.Fatalf("expected empty list, got %#v: %v", page.Items, err)
	}
}

func TestStaffPlacementListReturnsPublishedNotDraftVersion(t *testing.T) {
	def := placementDefinition("teacher-1")
	def.CurrentVersion = 3
	def.Version.Version = 3
	defs := &definitionRepoStub{a: def}
	service := NewPlacementService(&placementRepoStub{}, NewService(defs), placementContentStub{ok: true})
	page, err := service.List(context.Background(), placementTeacher("teacher-1"), def.ID, 1, 100)
	if err != nil || page.PublishedVersion == nil || *page.PublishedVersion != 1 {
		t.Fatalf("published version must not follow draft: %+v %v", page, err)
	}
	defs.a.IsPublished = false
	page, err = service.List(context.Background(), placementTeacher("teacher-1"), def.ID, 1, 100)
	if err != nil || page.PublishedVersion != nil {
		t.Fatalf("unpublished version must not be actionable: %+v %v", page, err)
	}
}

func TestPlacementCreateRequiresOwnedPublishedDefinitionAndValidContentTarget(t *testing.T) {
	repo := &placementRepoStub{placement: assessment.Placement{ID: "p-1"}}
	defs := NewService(&definitionRepoStub{a: placementDefinition("teacher-1")})
	s := NewPlacementService(repo, defs, placementContentStub{ok: true}).WithCoursePlacementAuthority(courseAuthorityStub{allowed: true, revision: 7})
	out, err := s.Create(context.Background(), placementTeacher("teacher-1"), "00000000-0000-4000-8000-000000000001", assessment.PlacementWrite{
		Slot: assessment.PlacementCourse, ExpectedPublishedVersion: 1, PathID: "path-1", SubjectID: "subject-1", CourseID: "course-1", IsVisible: true,
	})
	if err != nil || out.ID != "p-1" {
		t.Fatalf("create failed: %#v %v", out, err)
	}
}

func TestPlacementRejectsCrossScopeOrInvalidShape(t *testing.T) {
	repo := &placementRepoStub{}
	defs := NewService(&definitionRepoStub{a: placementDefinition("teacher-1")})
	s := NewPlacementService(repo, defs, placementContentStub{ok: true})
	_, err := s.Create(context.Background(), placementTeacher("teacher-1"), "00000000-0000-4000-8000-000000000001", assessment.PlacementWrite{
		Slot: assessment.PlacementFoundation, PathID: "path-X", SubjectID: "subject-1", TopicID: "topic-1",
	})
	if !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("want scope conflict got %v", err)
	}
	_, err = s.Create(context.Background(), placementTeacher("teacher-1"), "00000000-0000-4000-8000-000000000001", assessment.PlacementWrite{
		Slot: assessment.PlacementFoundation, PathID: "path-1", SubjectID: "subject-1",
	})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("want invalid target got %v", err)
	}
}

func TestLearnerPlacementRequiresExactBoundedContext(t *testing.T) {
	repo := &placementRepoStub{}
	defs := NewService(&definitionRepoStub{a: placementDefinition("teacher-1")})
	s := NewPlacementService(repo, defs, placementContentStub{ok: true})
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	_, err := s.Learner(context.Background(), student, assessment.LearnerPlacementQuery{Slot: assessment.PlacementCourse, PathID: "path-1", SubjectID: "subject-1", Limit: 500})
	if !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("course without courseId must fail, got %v", err)
	}
	out, err := s.Learner(context.Background(), student, assessment.LearnerPlacementQuery{Slot: assessment.PlacementTests, PathID: "path-1", SubjectID: "subject-1", Limit: 500})
	if err != nil {
		t.Fatal(err)
	}
	if repo.lastLearner.Limit != 100 || repo.lastLearner.Page != 1 {
		t.Fatalf("query not bounded: page=%d limit=%d", repo.lastLearner.Page, repo.lastLearner.Limit)
	}
	if out.Limit != 0 && out.Limit > 100 {
		t.Fatalf("unexpected result limit: %d", out.Limit)
	}
	if out.Items == nil {
		t.Fatal("empty learner placements must serialize as an empty list")
	}
}

func TestPlacementStartRevalidatesVisibleContent(t *testing.T) {
	repo := &placementRepoStub{placement: assessment.Placement{ID: "p-1", Slot: assessment.PlacementCourse, PathID: "path-1", SubjectID: "subject-1", CourseID: "course-1", IsVisible: true}}
	defs := NewService(&definitionRepoStub{a: placementDefinition("teacher-1")})
	s := NewPlacementService(repo, defs, placementContentStub{ok: false})
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	_, err := s.Start(context.Background(), student, "p-1", "key-1")
	if !errors.Is(err, assessment.ErrConflict) {
		t.Fatalf("want content conflict got %v", err)
	}
}

func TestLearnerPaidPlacementIsLockedWithoutCommerceEntitlement(t *testing.T) {
	repo := &placementRepoStub{learner: assessment.LearnerPlacementPage{
		Items: []assessment.LearnerPlacement{{
			PlacementID: "p-paid", AssessmentID: "assessment-paid", AssessmentVersion: 1,
			AssessmentKind: assessment.KindNormal, Slot: assessment.PlacementTests,
			PathID: "path-1", SubjectID: "subject-1", AttemptCount: 0, MaxAttempts: 2,
			AccessType: assessment.PlacementAccessPaid, BaseAccessType: assessment.AccessFree,
		}},
		Page: 1, Limit: 30,
	}}
	defs := NewService(&definitionRepoStub{a: placementDefinition("teacher-1")})
	commerce := &recordingCommerceAccess{commerceAccessStub: commerceAccessStub{allowed: false, reason: "paid_required"}}
	s := NewPlacementServiceWithCommerce(repo, defs, placementContentStub{ok: true}, commerce)
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	out, err := s.Learner(context.Background(), student, assessment.LearnerPlacementQuery{
		Slot: assessment.PlacementTests, PathID: "path-1", SubjectID: "subject-1",
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(out.Items) != 1 || out.Items[0].AccessAllowed || out.Items[0].CanStart || out.Items[0].AccessReason != "paid_required" {
		t.Fatalf("unexpected locked placement: %#v", out.Items)
	}
}

func TestPlacementStartRechecksCommerceEntitlement(t *testing.T) {
	repo := &placementRepoStub{
		placement: assessment.Placement{
			ID: "p-paid", Slot: assessment.PlacementTests, AccessType: assessment.PlacementAccessPaid,
			PathID: "path-1", SubjectID: "subject-1", IsVisible: true,
		},
		access: assessment.AccessContext{
			AssessmentID: "assessment-1", AssessmentKind: assessment.KindNormal, BaseAccess: assessment.AccessFree,
			PlacementID: "p-paid", PlacementSlot: assessment.PlacementTests, PlacementAccess: assessment.PlacementAccessPaid,
			PathID: "path-1", SubjectID: "subject-1",
		},
	}
	defs := NewService(&definitionRepoStub{a: placementDefinition("teacher-1")})
	commerce := &recordingCommerceAccess{commerceAccessStub: commerceAccessStub{allowed: false, reason: "paid_required"}}
	s := NewPlacementServiceWithCommerce(repo, defs, placementContentStub{ok: true}, commerce)
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	if _, err := s.Start(context.Background(), student, "p-paid", "start-key"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected fresh paid start forbidden, got %v", err)
	}
	if commerce.calls != 1 {
		t.Fatalf("expected fresh commerce check, got %d", commerce.calls)
	}
}

type staffListRepoStub struct {
	placementRepoStub
	lastQuery assessment.StaffPlacementQuery
}

func (r *staffListRepoStub) ListStaffTopicPlacements(_ context.Context, q assessment.StaffPlacementQuery) (assessment.StaffPlacementPage, error) {
	r.lastQuery = q
	return assessment.StaffPlacementPage{Page: q.Page, Limit: q.Limit}, nil
}

func TestListStaffTopicPlacementsEnforcesActorScope(t *testing.T) {
	topicID := "0194f000-0000-7000-8000-000000000001"
	teacherID := "0194f000-0000-7000-8000-000000000002"
	schoolAdminID := "0194f000-0000-7000-8000-000000000003"
	adminID := "0194f000-0000-7000-8000-000000000004"

	repo := &staffListRepoStub{}
	defs := NewService(&definitionRepoStub{a: placementDefinition(teacherID)})
	s := NewPlacementService(repo, defs, placementContentStub{ok: true})

	// Student / non-staff forbidden
	if _, err := s.ListStaffTopicPlacements(context.Background(), identity.User{ID: teacherID, Roles: []identity.Role{identity.RoleStudent}}, assessment.PlacementFoundation, topicID, 1, 50); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden for student, got %v", err)
	}

	// Teacher scoped only to own/assigned non-school assessments
	if _, err := s.ListStaffTopicPlacements(context.Background(), identity.User{ID: teacherID, Roles: []identity.Role{identity.RoleTeacher}}, assessment.PlacementFoundation, topicID, 1, 50); err != nil {
		t.Fatalf("teacher list failed: %v", err)
	}
	if repo.lastQuery.IsAdmin || !repo.lastQuery.IncludeTeacher || repo.lastQuery.IncludeSchool || repo.lastQuery.ActorUserID != teacherID {
		t.Fatalf("unexpected teacher scope query: %#v", repo.lastQuery)
	}

	// SchoolAdmin / Supervisor scoped to managed schools
	if _, err := s.ListStaffTopicPlacements(context.Background(), identity.User{ID: schoolAdminID, Roles: []identity.Role{identity.RoleSchoolAdmin}}, assessment.PlacementFoundation, topicID, 1, 50); err != nil {
		t.Fatalf("school admin list failed: %v", err)
	}
	if repo.lastQuery.IsAdmin || repo.lastQuery.IncludeTeacher || !repo.lastQuery.IncludeSchool || repo.lastQuery.ActorUserID != schoolAdminID {
		t.Fatalf("unexpected school admin scope query: %#v", repo.lastQuery)
	}

	// Admin unrestricted
	if _, err := s.ListStaffTopicPlacements(context.Background(), identity.User{ID: adminID, Roles: []identity.Role{identity.RoleAdmin}}, assessment.PlacementFoundation, topicID, 1, 50); err != nil {
		t.Fatalf("admin list failed: %v", err)
	}
	if !repo.lastQuery.IsAdmin {
		t.Fatalf("expected IsAdmin=true for admin, got %#v", repo.lastQuery)
	}
}

func TestLearnerPlacementKindFilterValidatedAndPassedToRepository(t *testing.T) {
	repo := &placementRepoStub{}
	service := NewPlacementService(repo, NewService(&definitionRepoStub{a: placementDefinition("teacher-1")}), placementContentStub{ok: true})
	student := identity.User{ID: "student-1", Roles: []identity.Role{identity.RoleStudent}}
	q := assessment.LearnerPlacementQuery{Slot: assessment.PlacementTests, PathID: "path-1", SubjectID: "subject-1", AssessmentKind: assessment.KindMock}
	if _, err := service.Learner(context.Background(), student, q); err != nil || repo.lastLearner.AssessmentKind != assessment.KindMock {
		t.Fatalf("kind filter not forwarded: %+v %v", repo.lastLearner, err)
	}
	q.AssessmentKind = assessment.Kind("unknown")
	if _, err := service.Learner(context.Background(), student, q); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("invalid assessment kind accepted: %v", err)
	}
}
