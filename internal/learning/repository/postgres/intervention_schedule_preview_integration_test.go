package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learninghttp "github.com/nasef6464/almeaago/internal/learning/transport/http"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	realtimepg "github.com/nasef6464/almeaago/internal/realtime/repository/postgres"
)

type schedulePreviewHTTPAuth struct{ user identity.User }

func (a schedulePreviewHTTPAuth) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	if token != "test" {
		return identityapp.Authenticated{}, errors.New("invalid test session")
	}
	return identityapp.Authenticated{User: a.user}, nil
}
func (schedulePreviewHTTPAuth) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "csrf" {
		return errors.New("invalid csrf")
	}
	return nil
}

// Actual PostgreSQL queries across Learning, Organizations and Realtime with
// temporary synthetic tables. HTTP authentication is a controlled test fixture.
func TestSupportSchedulePreviewHTTPPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated local DATABASE_URL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if ip := net.ParseIP(cfg.ConnConfig.Host); ip == nil || !ip.IsLoopback() {
		t.Fatal("isolated loopback database required")
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, e := db.Exec(ctx, sql, args...); e != nil {
			t.Fatal(e)
		}
	}
	exec(`
 CREATE TEMP TABLE schools(id uuid,status text);
 CREATE TEMP TABLE classes(id uuid,school_id uuid,status text);
 CREATE TEMP TABLE users(id uuid,status text,name text DEFAULT 'Teacher');
 CREATE TEMP TABLE user_roles(user_id uuid,role text);
 CREATE TEMP TABLE school_memberships(id uuid,school_id uuid,user_id uuid,role text,status text);
 CREATE TEMP TABLE school_membership_permissions(membership_id uuid,permission text);
 CREATE TEMP TABLE school_supervisor_scopes(school_id uuid,supervisor_user_id uuid,scope_type text,class_id uuid,status text);
 CREATE TEMP TABLE paths(id uuid,code text,parent_path_id uuid,status text);
 CREATE TEMP TABLE subjects(id uuid,path_id uuid,status text);
 CREATE TEMP TABLE skills(id uuid,subject_id uuid,parent_skill_id uuid,status text);
 CREATE TEMP TABLE school_contracts(id uuid,school_id uuid,status text,valid_from timestamptz,valid_until timestamptz,metadata jsonb);
 CREATE TEMP TABLE school_contract_modules(contract_id uuid,module_code text,enabled boolean);
 CREATE TEMP TABLE teaching_assignments(id uuid,school_id uuid,teacher_id uuid,class_id uuid,subject_id uuid,status text);
 CREATE TEMP TABLE class_memberships(class_id uuid,user_id uuid,status text);
 CREATE TEMP TABLE school_interventions(id uuid,school_id uuid,class_id uuid,path_id uuid,subject_id uuid,skill_id uuid,student_id uuid,status text,updated_at timestamptz);
 CREATE TEMP TABLE classroom_remedial_schedules(id uuid,school_id uuid,class_id uuid,teacher_id uuid,target_student_ids jsonb,status text,scheduled_at timestamptz,duration_minutes int);
 `)
	id := func(n int) string { return fmt.Sprintf("70000000-0000-4000-8000-%012d", n) }
	school, class, path, subject, skill := id(1), id(2), id(3), id(4), id(5)
	intervention, assignment, student, teacher, actor := id(6), id(7), id(8), id(9), id(10)
	contract, otherClass, otherSchool := id(11), id(12), id(13)
	exec(`INSERT INTO schools VALUES($1,'active'),($2,'active')`, school, otherSchool)
	exec(`INSERT INTO classes VALUES($1,$2,'active'),($3,$2,'active')`, class, school, otherClass)
	exec(`INSERT INTO users(id,status) VALUES($1,'active'),($2,'active'),($3,'active')`, actor, teacher, student)
	exec(`INSERT INTO user_roles VALUES($1,'supervisor'),($2,'teacher'),($3,'student')`, actor, teacher, student)
	exec(`INSERT INTO school_memberships VALUES($1,$4,$5,'supervisor','active'),($2,$4,$6,'teacher','active'),($3,$4,$7,'student','active')`, id(21), id(22), id(23), school, actor, teacher, student)
	exec(`INSERT INTO school_supervisor_scopes VALUES($1,$2,'class',$3,'active')`, school, actor, class)
	exec(`INSERT INTO paths VALUES($1,'path',NULL,'active')`, path)
	exec(`INSERT INTO subjects VALUES($1,$2,'active')`, subject, path)
	exec(`INSERT INTO skills VALUES($1,$2,NULL,'active')`, skill, subject)
	exec(`INSERT INTO school_contracts VALUES($1,$2,'active',now()-interval '1 day',now()+interval '15 days',jsonb_build_object('allowedPaths',jsonb_build_array($3::text)))`, contract, school, path)
	exec(`INSERT INTO school_contract_modules VALUES($1,'INTERVENTION_CENTER',true)`, contract)
	exec(`INSERT INTO teaching_assignments VALUES($1,$2,$3,$4,$5,'active')`, assignment, school, teacher, class, subject)
	exec(`INSERT INTO class_memberships VALUES($1,$2,'active')`, class, student)
	exec(`INSERT INTO school_interventions VALUES($1,$2,$3,$4,$5,$6,$7,'active',now())`, intervention, school, class, path, subject, skill, student)
	svc := learningapp.NewInterventionService(New(db), orgpg.New(db, nil), nil, nil).WithScheduleCommitments(realtimepg.New(db, nil))
	handler := learninghttp.NewInterventions(svc, schedulePreviewHTTPAuth{user: identity.User{ID: actor, Roles: []identity.Role{identity.RoleSupervisor}}})
	start := time.Now().UTC().Add(time.Hour).Truncate(time.Minute)
	in := learningapp.SupportSchedulePreviewInput{SchoolID: school, ClassID: class, PathID: path, SubjectID: subject, SkillID: skill, WindowStart: start, WindowEnd: start.Add(2 * time.Hour), InterventionIDs: []string{intervention}, Slots: []learningapp.SupportSchedulePreviewSlot{{SlotID: "first", AssignmentID: assignment, Start: start, End: start.Add(30 * time.Minute), Capacity: 2}}}
	call := func(input learningapp.SupportSchedulePreviewInput, csrf string) *httptest.ResponseRecorder {
		raw, err := json.Marshal(input)
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodPost, "/staff/schedule-preview", strings.NewReader(string(raw)))
		req.Header.Set("Authorization", "Bearer test")
		req.Header.Set("X-CSRF-Token", csrf)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		return w
	}
	check := func(wantedStatus, scheduled int) {
		t.Helper()
		w := call(in, "csrf")
		if w.Code != wantedStatus {
			t.Fatalf("want %d got %d %s", wantedStatus, w.Code, w.Body.String())
		}
		if wantedStatus != 200 {
			return
		}
		var out learningapp.SupportSchedulePreview
		if json.Unmarshal(w.Body.Bytes(), &out) != nil || len(out.Sessions) != scheduled || !out.PreviewOnly || out.AvailabilitySource != "staff_supplied_unconfirmed" || w.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("%s", w.Body.String())
		}
		if scheduled == 1 && out.Sessions[0].TeacherID != teacher {
			t.Fatalf("%+v", out)
		}
		if scheduled == 0 && (len(out.Deferred) != 1 || out.Deferred[0].Reason != "schedule_conflict") {
			t.Fatalf("%+v", out)
		}
	}
	if _, err := svc.PreviewSupportSchedule(ctx, identity.User{ID: actor, Roles: []identity.Role{identity.RoleSupervisor}}, in); err != nil {
		t.Fatalf("service preview: %v", err)
	}
	check(200, 1)
	exec(`UPDATE users SET name='Assigned teacher' WHERE id=$1`, teacher)
	exec(`INSERT INTO teaching_assignments VALUES($1,$2,$3,$4,$5,'active')`, id(51), school, teacher, otherClass, subject)
	options := func(classID string, wantStatus, count int) {
		t.Helper()
		r := httptest.NewRequest(http.MethodGet, "/staff/schedule-options?schoolId="+school+"&classId="+classID+"&pathId="+path+"&subjectId="+subject+"&skillId="+skill, nil)
		r.Header.Set("Authorization", "Bearer test")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != wantStatus || w.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("options want %d got %d %s", wantStatus, w.Code, w.Body.String())
		}
		if wantStatus != 200 {
			return
		}
		var out struct {
			Options []struct {
				AssignmentID string `json:"assignmentId"`
				TeacherID    string `json:"teacherId"`
				TeacherName  string `json:"teacherName"`
			} `json:"options"`
			HasMore bool `json:"hasMore"`
		}
		if json.Unmarshal(w.Body.Bytes(), &out) != nil || len(out.Options) != count || out.HasMore != (count == 50) {
			t.Fatalf("options: %s", w.Body.String())
		}
		if count == 1 && (out.Options[0].AssignmentID != assignment || out.Options[0].TeacherID != teacher || out.Options[0].TeacherName != "Assigned teacher") {
			t.Fatalf("wrong options: %+v", out)
		}
	}
	options(class, 200, 1)
	options(otherClass, 403, 0)
	exec(`UPDATE teaching_assignments SET status='revoked' WHERE id=$1`, assignment)
	options(class, 200, 0)
	exec(`UPDATE teaching_assignments SET status='active' WHERE id=$1`, assignment)
	exec(`UPDATE school_contract_modules SET enabled=false`)
	options(class, 403, 0)
	exec(`UPDATE school_contract_modules SET enabled=true`)
	// Other-school commitment must not leak or alter the school-limited preview.
	exec(`INSERT INTO classroom_remedial_schedules VALUES($1,$2,$3,$4,'[]','scheduled',$5,30)`, id(31), otherSchool, otherClass, teacher, start)
	check(200, 1)
	// Same-school teacher commitment for another class blocks the proposed slot.
	exec(`INSERT INTO classroom_remedial_schedules VALUES($1,$2,$3,$4,'[]','scheduled',$5,30)`, id(32), school, otherClass, teacher, start)
	check(200, 0)
	exec(`UPDATE classroom_remedial_schedules SET status='cancelled' WHERE id=$1`, id(32))
	check(200, 1)
	exec(`UPDATE teaching_assignments SET status='revoked' WHERE id=$1`, assignment)
	check(403, 0)
	exec(`UPDATE teaching_assignments SET status='active' WHERE id=$1`, assignment)
	exec(`UPDATE school_contract_modules SET enabled=false`)
	check(403, 0)
	exec(`UPDATE school_contract_modules SET enabled=true`)
	exec(`UPDATE school_contracts SET metadata='{"allowedPaths":["other"]}'`)
	check(403, 0)
	exec(`UPDATE school_contracts SET metadata='{}'`)
	exec(`UPDATE class_memberships SET status='revoked'`)
	check(403, 0)
	exec(`UPDATE class_memberships SET status='active'`)
	exec(`UPDATE school_interventions SET status='completed'`)
	check(403, 0)
	exec(`UPDATE school_interventions SET status='active'`)
	exec(`UPDATE school_supervisor_scopes SET status='revoked'`)
	check(403, 0)
	exec(`UPDATE school_supervisor_scopes SET status='active'`)
	// Director needs the actual manage permission, not role alone.
	director := id(41)
	exec(`INSERT INTO users(id,status) VALUES($1,'active')`, director)
	exec(`INSERT INTO user_roles VALUES($1,'school_admin')`, director)
	exec(`INSERT INTO school_memberships VALUES($1,$2,$3,'school_admin','active')`, id(42), school, director)
	handler = learninghttp.NewInterventions(svc, schedulePreviewHTTPAuth{user: identity.User{ID: director, Roles: []identity.Role{identity.RoleSchoolAdmin}}})
	check(403, 0)
	exec(`INSERT INTO school_membership_permissions VALUES($1,'SCHOOL_INTERVENTIONS_MANAGE')`, id(42))
	check(200, 1)
	exec(`DELETE FROM user_roles WHERE user_id=$1`, teacher)
	check(403, 0)
	exec(`INSERT INTO user_roles VALUES($1,'teacher')`, teacher)
	exec(`UPDATE school_contracts SET valid_until=now()+interval '30 minutes'`)
	check(403, 0)
	exec(`UPDATE school_contracts SET valid_until=now()+interval '15 days'`)
	exec(`UPDATE classroom_remedial_schedules SET status='scheduled',teacher_id=$1,target_student_ids=jsonb_build_array($2::text) WHERE id=$3`, director, student, id(32))
	check(200, 0)
	exec(`UPDATE classroom_remedial_schedules SET status='cancelled' WHERE id=$1`, id(32))
	check(200, 1)
	if w := call(in, "bad"); w.Code != 403 {
		t.Fatalf("CSRF %d %s", w.Code, w.Body.String())
	}
	// Verify the picker is bounded even when a class has many legitimate active
	// teachers, and teacher-role callers do not acquire manager access.
	exec(`INSERT INTO users(id,status,name) SELECT uuidv7(),'active','Cap teacher '||i::text FROM generate_series(1,51) i`)
	exec(`INSERT INTO user_roles SELECT id,'teacher' FROM users WHERE name LIKE 'Cap teacher %'`)
	exec(`INSERT INTO school_memberships SELECT uuidv7(),$1,id,'teacher','active' FROM users WHERE name LIKE 'Cap teacher %'`, school)
	exec(`INSERT INTO teaching_assignments SELECT uuidv7(),$1,id,$2,$3,'active' FROM users WHERE name LIKE 'Cap teacher %'`, school, class, subject)
	options(class, 200, 50)
	handler = learninghttp.NewInterventions(svc, schedulePreviewHTTPAuth{user: identity.User{ID: teacher, Roles: []identity.Role{identity.RoleTeacher}}})
	options(class, 403, 0)

	var n int
	if err = db.QueryRow(ctx, `SELECT count(*) FROM classroom_remedial_schedules`).Scan(&n); err != nil || n != 2 {
		t.Fatalf("preview wrote schedule: %d %v", n, err)
	}
}
