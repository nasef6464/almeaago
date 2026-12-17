package domain

import "testing"

func TestAssignmentScopeAllowsConfiguredClasses(t *testing.T) {
	classOnly := NewAssignmentScope(false, []string{"class-a", "class-a", ""})
	if classOnly.AllClasses() || !classOnly.AllowsClass("class-a") || classOnly.AllowsClass("class-b") {
		t.Fatalf("class-scoped policy allowed the wrong classes: %+v", classOnly)
	}
	if classOnly.AllowsClasses([]string{"class-a"}) != true || classOnly.AllowsClasses([]string{"class-a", "class-b"}) != false {
		t.Fatal("class-scoped policy must require every target class")
	}
	schoolWide := NewAssignmentScope(true, nil)
	if !schoolWide.AllClasses() || !schoolWide.AllowsClass("anything") {
		t.Fatal("school-wide policy must allow every class")
	}
	empty := NewAssignmentScope(false, nil)
	if empty.AllowsClass("") || !empty.AllowsClasses(nil) {
		t.Fatal("empty policy must reject unnamed classes; an empty target list is allowed for the user-target path")
	}
}
