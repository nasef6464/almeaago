package application

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
)

// A school director without the detailed-reports permission must not receive
// individual attendance rows (names/status/method) either; redacting only
// studentResponses left them in the snapshot.
func TestReportRedactsIndividualAttendanceForDirectorWithoutDetailedPermission(t *testing.T) {
	session := liveSession()
	session.Status = realtime.SessionEnded
	repo := &repoStub{session: session, reportSnapshot: []byte(`{
		"status":"ended",
		"roster":{"expected":2,"joined":1},
		"attendance":[{"studentId":"student-1","studentName":"طالب","status":"present","joinedMethod":"pin"}],
		"studentResponses":[{"studentId":"student-1","ordinal":0,"correct":true}],
		"questions":[{"ordinal":0,"answered":1,"correct":1}]
	}`)}
	no := false
	svc := NewService(repo, &orgStub{moduleEnabled: true, staffOK: true, detailedOK: &no}, &questionStub{}, nil, "secret")
	out, err := svc.Report(context.Background(), schoolAdmin(), session.ID)
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(out.Snapshot, &fields); err != nil {
		t.Fatal(err)
	}
	if _, ok := fields["attendance"]; ok {
		t.Fatalf("individual attendance leaked to director without detailed permission: %s", out.Snapshot)
	}
	if _, ok := fields["studentResponses"]; ok {
		t.Fatalf("studentResponses leaked: %s", out.Snapshot)
	}
	if _, ok := fields["roster"]; !ok {
		t.Fatalf("aggregate roster must remain: %s", out.Snapshot)
	}
	if !strings.Contains(string(out.Snapshot), "individualEvidenceRestricted") {
		t.Fatalf("restriction marker missing: %s", out.Snapshot)
	}
}

// Dual-role actor (teacher elsewhere + school director of this school, not
// the session owner) must be evaluated on the director scope, not rejected
// by the teacher-owner branch, and must not gain individual evidence from
// the teacher role alone.
func TestDualRoleDirectorNonOwnerUsesDirectorScopeAndRedaction(t *testing.T) {
	session := liveSession()
	session.Status = realtime.SessionEnded
	repo := &repoStub{session: session, reportSnapshot: []byte(`{
		"status":"ended","roster":{"expected":1},
		"attendance":[{"studentId":"student-1","studentName":"طالب"}],
		"studentResponses":[{"studentId":"student-1"}]
	}`)}
	no := false
	svc := NewService(repo, &orgStub{moduleEnabled: true, staffOK: true, detailedOK: &no, teacherOK: true}, &questionStub{}, nil, "secret")
	actor := identity.User{ID: "dual-1", Roles: []identity.Role{identity.RoleTeacher, identity.RoleSchoolAdmin}}
	out, err := svc.Report(context.Background(), actor, session.ID)
	if err != nil {
		t.Fatalf("dual-role director in scope must view aggregate report, got %v", err)
	}
	if strings.Contains(string(out.Snapshot), "student-1") {
		t.Fatalf("individual evidence leaked via teacher role: %s", out.Snapshot)
	}
}
