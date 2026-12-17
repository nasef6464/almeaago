package application

import (
	"context"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func approvedQuestion() question.Question {
	return question.Question{
		ID: "11111111-1111-4111-8111-111111111111", CurrentVersion: 3,
		WorkflowStatus: question.WorkflowApproved, OwnerType: question.OwnerPlatform,
		PathID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", SubjectID: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
	}
}

func TestManagerCanAppendVersionToApprovedQuestion(t *testing.T) {
	repo := &repoStub{current: approvedQuestion()}
	service := NewService(repo)
	if _, err := service.AppendVersion(context.Background(), actor(identity.RoleAdmin), repo.current.ID, 3, baseVersion()); err != nil {
		t.Fatalf("manager append to approved question: %v", err)
	}
	if !repo.appendCall {
		t.Fatal("repository append was not called")
	}
}

func TestTeacherCannotAppendVersionToApprovedQuestion(t *testing.T) {
	current := approvedQuestion()
	current.OwnerType = question.OwnerTeacher
	current.OwnerID = "actor-1"
	repo := &repoStub{current: current}
	service := NewServiceWithAuthorScope(repo, scopeStub{allowed: true})
	if _, err := service.AppendVersion(context.Background(), actor(identity.RoleTeacher), current.ID, 3, baseVersion()); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden, got %v", err)
	}
	if repo.appendCall {
		t.Fatal("repository append must not run for a teacher on an approved question")
	}
}

func TestManagerCannotAppendVersionToArchivedQuestion(t *testing.T) {
	current := approvedQuestion()
	current.WorkflowStatus = question.WorkflowArchived
	repo := &repoStub{current: current}
	service := NewService(repo)
	if _, err := service.AppendVersion(context.Background(), actor(identity.RoleAdmin), current.ID, 3, baseVersion()); !errors.Is(err, ErrWorkflow) {
		t.Fatalf("expected ErrWorkflow, got %v", err)
	}
	if repo.appendCall {
		t.Fatal("repository append must not run for an archived question")
	}
}

func TestSchoolManagerCannotAppendVersionToApprovedQuestion(t *testing.T) {
	current := approvedQuestion()
	current.OwnerType = question.OwnerSchool
	current.OwnerID = "22222222-2222-4222-8222-222222222222"
	repo := &schoolRepoStub{repoStub: repoStub{current: current}, allowedSchoolID: current.OwnerID}
	service := NewService(repo)
	if _, err := service.AppendVersion(context.Background(), actor(identity.RoleSchoolAdmin), current.ID, 3, baseVersion()); !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected ErrForbidden, got %v", err)
	}
	if repo.appendCall {
		t.Fatal("repository append must not run for a school manager on an approved question")
	}
}
