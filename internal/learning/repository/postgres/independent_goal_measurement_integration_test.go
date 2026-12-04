package postgres

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	reportingapp "github.com/nasef6464/almeaago/internal/reporting/application"
	reportinghttp "github.com/nasef6464/almeaago/internal/reporting/transport/http"
)

func TestIndependentGoalMeasurementPostgres(t *testing.T) {
	f := newEvidenceFixture(t)
	run := func(sql string, args ...any) {
		t.Helper()
		if _, err := f.db.Exec(f.ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	for _, table := range []string{"users", "user_roles", "paths", "subjects", "levels", "readiness_goal_versions",
		"readiness_goal_skills", "readiness_goal_question_families", "readiness_goal_participations",
		"assessments", "assessment_versions", "assessment_attempts", "assessment_learning_placements"} {
		run("CREATE TABLE " + table + " (LIKE public." + table + " INCLUDING ALL)")
	}
	id := func(n int) string { return fmt.Sprintf("77000000-0000-4000-8000-%012d", n) }
	goal, admin, exam, question := id(90), id(91), id(92), id(93)
	from := f.now.AddDate(0, 0, -29)
	until := from.AddDate(0, 0, 28)
	published := from.Add(-time.Hour)
	joined := from.Add(4 * time.Hour)
	for i := 1; i <= 12; i++ {
		run("INSERT INTO users(id,email,name,password_hash,status) VALUES($1,$2,'Fixture learner','fixture',CASE WHEN $3 THEN 'disabled' ELSE 'active' END)", id(i), id(i)+"@example.invalid", i == 7)
		run("INSERT INTO user_roles(user_id,role) VALUES($1,'student')", id(i))
	}
	run("INSERT INTO users(id,email,name,password_hash) VALUES($1,'cohort-admin@example.invalid','Fixture admin','fixture')", admin)
	run("INSERT INTO user_roles(user_id,role) VALUES($1,'admin')", admin)
	run("INSERT INTO paths(id,code,name) VALUES($1,'fixed-window','Quantitative')", evidencePath)
	run("INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,'geometry','Geometry')", evidenceSubject, evidencePath)
	run(`INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days,require_reviewed_families,published_at,published_by)
		SELECT $1,version,$2,'window-policy',3,30,true,$3,$4 FROM (VALUES ('v1'),('v2')) revisions(version)`, goal, evidencePath, published, admin)
	run(`INSERT INTO readiness_goal_skills(goal_id,version,skill_id,subject_id,weight) VALUES($1,'v1',$2,$3,1),($1,'v2',$2,$3,1)`, goal, evidenceSkill, evidenceSubject)
	run(`INSERT INTO readiness_goal_question_families(goal_id,version,question_id,question_version,family_id)
		VALUES($1,'v1',$2,1,$2)`, goal, question)
	for i := 1; i <= 12; i++ {
		if i == 6 {
			continue
		}
		version, notice, enrolledAt := "v1", learning.IndependentGoalPilotNotice, joined
		if i == 5 {
			version = "v2"
		}
		if i == 8 {
			notice = "obsolete-notice"
		}
		if i == 9 {
			enrolledAt = until
		}
		run(`INSERT INTO readiness_goal_participations(student_id,goal_id,goal_version,notice_version,path_name,enrolled_at)
			VALUES($1,$2,$3,$4,'Quantitative',$5)`, id(i), goal, version, notice, enrolledAt)
	}
	run("INSERT INTO assessments(id,assessment_code,owner_type) VALUES($1,'fixture-independent-exam','platform')", exam)
	run(`INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at)
		VALUES($1,1,'Exam',$2,$3,'normal','exam','published',$4)`, exam, evidencePath, evidenceSubject, published)
	run(`INSERT INTO assessment_learning_placements(id,assessment_id,assessment_version,slot,path_id,subject_id)
		VALUES($1,$3,1,'tests',$4,$5),($2,$3,1,'training',$4,$5)`, id(95), id(96), exam, evidencePath, evidenceSubject)
	for i := 1; i <= 12; i++ {
		started, evidenceAt := joined.Add(time.Minute), joined.Add(4*time.Minute)
		if i == 3 {
			started = joined.Add(-time.Minute)
		}
		if i == 10 {
			evidenceAt = until
		}
		var placement any
		switch i {
		case 4:
			placement = id(94)
		case 11:
			placement = id(95)
		case 12:
			placement = id(96)
		}
		attempt := id(100 + i)
		run(`INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,attempt_number,status,started_at,submitted_at,placement_id)
			VALUES($1,$2,1,$3,1,'submitted',$4,$5,$6)`, attempt, exam, id(i), started, joined.Add(3*time.Minute), placement)
		evidence := id(200 + i)
		run(`INSERT INTO mastery_evidence(id,student_id,source_attempt_id,assessment_id,assessment_version,evidence_type,question_id,question_version,path_id,subject_id,answered,is_correct,occurred_at)
			VALUES($1,$2,$3,$4,1,'assessment',$5,1,$6,$7,$8,false,$9)`, evidence, id(i), attempt, exam, question, evidencePath, evidenceSubject, i != 2, evidenceAt)
		run("INSERT INTO mastery_evidence_skills(evidence_id,skill_id) VALUES($1,$2)", evidence, evidenceSkill)
	}
	window := learning.IndependentGoalMeasurementWindow{GoalID: goal, Version: "v1", From: from, Until: until}
	check := func(participants, measured int) {
		t.Helper()
		got, err := f.repo.CountIndependentGoalMeasurement(f.ctx, admin, window)
		if err != nil || got.Participants != participants || got.Measured != measured || got.PathName != "Quantitative" {
			t.Fatalf("want %d participants and %d measured, got %+v: %v", participants, measured, got, err)
		}
	}
	reportService := reportingapp.NewService(nil).WithIndependentGoalMeasurement(f.repo, window, 2)
	handler := reportinghttp.New(reportService, shadowFixtureAuth{sessions: map[string]identity.User{
		"admin": {ID: admin, Roles: []identity.Role{identity.RoleAdmin}},
	}})
	readReport := func() map[string]any {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, "/independent-goal-measurement", nil)
		req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: "admin"})
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		var result map[string]any
		if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil || rec.Code != 200 ||
			rec.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("unexpected HTTP report: %d %v %s", rec.Code, err, rec.Body)
		}
		return result
	}
	check(7, 2) // Direct and tests placements count; blank, pre-join, missing or training placements and exclusive end do not.
	if result := readReport(); result["status"] != "available" || result["counts"] == nil {
		t.Fatalf("qualifying aggregate not displayed: %v", result)
	}
	run("DELETE FROM readiness_goal_participations WHERE student_id=$1", id(1))
	check(6, 1)
	if result := readReport(); result["status"] != "withheld" || len(result) != 1 {
		t.Fatalf("opt-out must trigger complete withholding below the floor: %v", result)
	}
	if _, err := f.repo.CountIndependentGoalMeasurement(f.ctx, id(2), window); !errors.Is(err, learningapp.ErrForbidden) {
		t.Fatalf("student must be denied: %v", err)
	}
	run("UPDATE paths SET presentation=jsonb_build_object('isVisible',false)")
	if _, err := f.repo.CountIndependentGoalMeasurement(f.ctx, admin, window); !errors.Is(err, learning.ErrNotFound) {
		t.Fatalf("hidden scope must not be exposed: %v", err)
	}
}
