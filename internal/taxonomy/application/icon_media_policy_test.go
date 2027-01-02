package application

import (
	"context"
	"encoding/base64"
	"errors"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	taxonomy "github.com/nasef6464/almeaago/internal/taxonomy/domain"
)

func TestTaxonomyIconMediaPolicy(t *testing.T) {
	s := NewService(&mutationRepoStub{})
	admin := taxonomyActor(identity.RoleAdmin)
	active := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString(
		[]byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`))
	if _, err := s.CreatePath(context.Background(), admin,
		taxonomy.PathWrite{Code: "P1", Name: "Path", IconURL: &active}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("active svg icon accepted, err=%v", err)
	}
	js := "javascript:alert(1)"
	if _, err := s.UpdateSubject(context.Background(), admin, "subject-1",
		taxonomy.SubjectPatch{IconURL: &js}); !errors.Is(err, ErrInvalidInput) {
		t.Fatalf("javascript icon accepted, err=%v", err)
	}
	safe := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString(
		[]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>`))
	if _, err := s.CreateSubject(context.Background(), admin,
		taxonomy.SubjectWrite{PathID: "path-1", Code: "S1", Name: "Subject", IconURL: &safe}); err != nil {
		t.Fatalf("safe svg icon rejected: %v", err)
	}
	remote := "https://cdn.example/icon.png"
	if _, err := s.UpdateLevel(context.Background(), admin, "level-1",
		taxonomy.LevelPatch{IconURL: &remote}); err != nil {
		t.Fatalf("remote icon rejected: %v", err)
	}
}
