package application

import (
	"context"
	"errors"
	"fmt"
	"testing"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

const ataPath = "60000000-0000-4000-8000-000000000001"
const ataSubject = "60000000-0000-4000-8000-000000000002"
const ataSkillA = "60000000-0000-4000-8000-000000000003"
const ataSkillB = "60000000-0000-4000-8000-000000000004"

type ataPreviewRepoFixture struct {
	Repository
	items           []assessment.EligibleSelfQuizQuestion
	scopeOK, bankOK bool
	calls           int
}

func (r *ataPreviewRepoFixture) ResolveSelfQuizSkills(_ context.Context, ids []string) ([]assessment.SelfQuizSkillScope, error) {
	var out []assessment.SelfQuizSkillScope
	for _, id := range ids {
		scope := assessment.SelfQuizSkillScope{ID: id, PathID: ataPath, SubjectID: ataSubject, Active: r.scopeOK}
		out = append(out, scope)
	}
	return out, nil
}
func (r *ataPreviewRepoFixture) ValidateATAPreviewBank(context.Context, string, string, string) (bool, error) {
	return r.bankOK, nil
}
func (r *ataPreviewRepoFixture) ListATAPreviewCandidates(_ context.Context, path, subject, bank string, skills []string, limit int) ([]assessment.EligibleSelfQuizQuestion, error) {
	r.calls++
	if path != ataPath || subject != ataSubject || len(skills) != 2 || limit != ataPreviewCandidateLimit+1 {
		return nil, errors.New("bad scope")
	}
	return r.items, nil
}
func ataPreviewInput() ATAPreviewInput {
	return ATAPreviewInput{PathID: ataPath, SubjectID: ataSubject, Count: 2, SkillQuotas: []ATAPreviewSkillQuota{{SkillID: ataSkillA, Count: 1}, {SkillID: ataSkillB, Count: 1}}}
}
func ataPreviewItem(id, skill string) assessment.EligibleSelfQuizQuestion {
	return assessment.EligibleSelfQuizQuestion{ID: id, Version: 1, PathID: ataPath, SubjectID: ataSubject, Type: "mcq", SkillIDs: []string{skill}}
}
func ataPreviewAdmin() identity.User {
	return identity.User{ID: "admin", Roles: []identity.Role{identity.RoleAdmin}}
}
func TestATAPreviewVerifiedConstraints(t *testing.T) {
	r := &ataPreviewRepoFixture{scopeOK: true, items: []assessment.EligibleSelfQuizQuestion{ataPreviewItem("q1", ataSkillA), ataPreviewItem("q2", ataSkillB)}}
	s := NewService(r)
	got, err := s.PreviewATA(context.Background(), ataPreviewAdmin(), ataPreviewInput())
	if err != nil || got.Status != ATAFeasible || len(got.Questions) != 2 || !got.PreviewOnly || got.SkillCounts[0].Count != 1 || got.SkillCounts[1].Count != 1 {
		t.Fatalf("%+v %v", got, err)
	}
	if _, err := s.PreviewATA(context.Background(), identity.User{ID: "student", Roles: []identity.Role{identity.RoleStudent}}, ataPreviewInput()); !errors.Is(err, ErrForbidden) {
		t.Fatalf("%v", err)
	}
	r.scopeOK = false
	if _, err := s.PreviewATA(context.Background(), ataPreviewAdmin(), ataPreviewInput()); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("%v", err)
	}
	if r.calls != 1 {
		t.Fatal("unauthorized scope reached candidate query")
	}
}
func TestATAPreviewTruncationNeverClaimsInfeasible(t *testing.T) {
	r := &ataPreviewRepoFixture{scopeOK: true}
	s := NewService(r)
	in := ataPreviewInput()
	r.items = []assessment.EligibleSelfQuizQuestion{ataPreviewItem("q1", ataSkillA)}
	got, err := s.PreviewATA(context.Background(), ataPreviewAdmin(), in)
	if err != nil || got.Status != ATAInfeasible || len(got.Questions) > 0 {
		t.Fatalf("%+v %v", got, err)
	}
	r.items = nil
	for i := 0; i < ataPreviewCandidateLimit+1; i++ {
		r.items = append(r.items, ataPreviewItem(fmt.Sprint(i), ataSkillA))
	}
	got, err = s.PreviewATA(context.Background(), ataPreviewAdmin(), in)
	if err != nil || got.Status != ATAUnknown || !got.Truncated || len(got.Questions) > 0 {
		t.Fatalf("%+v %v", got, err)
	}
}
