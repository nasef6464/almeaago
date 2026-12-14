package application

import (
	"context"
	"errors"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	parents "github.com/nasef6464/almeaago/internal/parents/domain"
)

type stubProtectedLinks struct {
	revoked   bool
	restored  bool
	undoUntil time.Time
	recent    []parents.RecentlyUnlinkedStudent
}

func (s *stubProtectedLinks) RevokeStudentLink(_ context.Context, _, _ string, undoUntil time.Time) (time.Time, error) {
	s.revoked = true
	s.undoUntil = undoUntil
	return undoUntil.Add(-UnlinkUndoWindow), nil
}
func (s *stubProtectedLinks) RestoreStudentLink(context.Context, string, string) error {
	s.restored = true
	return nil
}
func (s *stubProtectedLinks) RecentlyUnlinkedStudents(context.Context, string) ([]parents.RecentlyUnlinkedStudent, error) {
	return s.recent, nil
}

func TestUnlinkRequiresChildNameAndUndoRestores(t *testing.T) {
	links := &stubProtectedLinks{}
	svc := NewService(
		stubAuthority{out: org.ParentAuthority{Relationships: []org.ParentStudentRelationship{{ID: "rel-1", ParentID: "parent-1", StudentID: "child-1", Status: "active"}}}},
		stubStudents{items: []identity.ParentStudentProfile{{ID: "child-1", Name: "سارة التجريبية"}}},
		stubAssess{}, stubLearning{},
	).WithExtras(&stubApprovals{}, links, &stubSender{})
	actor := identity.User{ID: "parent-1", Roles: []identity.Role{identity.RoleParent}}

	if _, err := svc.UnlinkStudent(context.Background(), actor, "child-1", ""); !errors.Is(err, ErrConfirmationMismatch) {
		t.Fatalf("expected confirmation mismatch without name, got %v", err)
	}
	if _, err := svc.UnlinkStudent(context.Background(), actor, "child-1", "اسم آخر"); !errors.Is(err, ErrConfirmationMismatch) {
		t.Fatalf("expected confirmation mismatch with wrong name, got %v", err)
	}
	if links.revoked {
		t.Fatal("link must not be revoked without exact child name")
	}
	out, err := svc.UnlinkStudent(context.Background(), actor, "child-1", "  سارة التجريبية  ")
	if err != nil || !links.revoked || out.UndoUntil.IsZero() || out.UnlinkedAt.IsZero() {
		t.Fatalf("expected unlink with undo window, got %+v err=%v", out, err)
	}
	if got := out.UndoUntil.Sub(out.UnlinkedAt); got != UnlinkUndoWindow {
		t.Fatalf("undo window = %v, want %v", got, UnlinkUndoWindow)
	}
	if _, err := svc.UndoUnlinkStudent(context.Background(), actor, "child-1"); err != nil || !links.restored {
		t.Fatalf("expected undo restore, err=%v restored=%v", err, links.restored)
	}
}
