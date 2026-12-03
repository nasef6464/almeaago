package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitysession "github.com/nasef6464/almeaago/internal/identity/transport/session"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	learninghttp "github.com/nasef6464/almeaago/internal/learning/transport/http"
)

type shadowFixtureAuth struct {
	sessions map[string]identity.User
}

func (a shadowFixtureAuth) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	actor, ok := a.sessions[token]
	if !ok {
		return identityapp.Authenticated{}, errors.New("unknown fixture session")
	}
	return identityapp.Authenticated{User: actor}, nil
}

func (shadowFixtureAuth) VerifyCSRF(identityapp.Authenticated, string) error {
	return errors.New("read must not require CSRF")
}

func TestStudentGoalCoverageHTTPPostgres(t *testing.T) {
	f := newEvidenceFixture(t)
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := f.db.Exec(f.ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	for _, table := range []string{
		"paths", "subjects", "levels", "readiness_goal_versions", "readiness_goal_skills",
		"readiness_goal_question_families", "assessments", "assessment_versions", "assessment_attempts",
	} {
		exec("CREATE TABLE " + table + " (LIKE public." + table + " INCLUDING ALL)")
	}
	const rootPath = "00000000-0000-4000-8000-000000000006"
	const goal = "00000000-0000-4000-8000-000000000007"
	const author = "00000000-0000-4000-8000-000000000008"
	const unmeasuredSkill = "00000000-0000-4000-8000-000000000009"
	const anotherSubject = "00000000-0000-4000-8000-000000000010"
	exec("INSERT INTO paths(id,code,name) VALUES($1,'root','Root')", rootPath)
	exec("INSERT INTO paths(id,code,name,parent_path_id) VALUES($1,'geometry','Path',$2)", evidencePath, rootPath)
	exec("INSERT INTO subjects(id,code,name,path_id) VALUES($1,'quant','Subject',$2)", evidenceSubject, evidencePath)
	exec("INSERT INTO subjects(id,code,name,path_id) VALUES($1,'verbal','Verbal subject',$2)", anotherSubject, evidencePath)
	exec(`INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days,published_at,published_by)
		VALUES ($1,'v1',$2,'shadow-policy',1,30,$3,$4), ($1,'draft',$2,'shadow-policy',1,30,NULL,NULL)`, goal, evidencePath, f.now.Add(-time.Hour), author)
	exec(`INSERT INTO readiness_goal_skills(goal_id,version,skill_id,subject_id,weight)
		VALUES ($1,'v1',$2,$4,1), ($1,'v1',$3,$5,1), ($1,'draft',$2,$4,1)`, goal, evidenceSkill, unmeasuredSkill, evidenceSubject, anotherSubject)

	exec("INSERT INTO assessments(id,assessment_code,owner_type) VALUES($1,'goal-exam','platform')", evidencePath)
	exec(`INSERT INTO assessment_versions(assessment_id,version,title,path_id,assessment_kind,normal_mode,version_status,published_at)
		VALUES ($1,1,'Exam',$1,'normal','exam','published',$2)`, evidencePath, f.now.Add(-time.Hour))
	event := f.assessment(evidenceStudent, 1, false)
	exec(`INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,attempt_number,status,started_at,submitted_at)
		VALUES($1,$2,1,$3,1,'submitted',$4,$5)`, event.AttemptID, event.AssessmentID, event.StudentID, f.now.Add(-time.Minute), f.now)
	if _, err := f.repo.ApplyAssessmentEvidence(f.ctx, event); err != nil {
		t.Fatal(err)
	}

	auth := shadowFixtureAuth{sessions: map[string]identity.User{
		"first":  {ID: evidenceStudent, Roles: []identity.Role{identity.RoleStudent}},
		"second": {ID: evidenceOtherStudent, Roles: []identity.Role{identity.RoleStudent}},
		"staff":  {ID: author, Roles: []identity.Role{identity.RoleTeacher}},
	}}
	handler := learninghttp.NewMasteryWithGoalCoverage(nil, nil, learningapp.NewGoalCoverageService(f.repo), auth)
	target := "/goal-coverage?pathId=" + evidencePath + "&goalId=" + goal + "&version=v1"
	read := func(token, url string, status int) learning.GoalReadiness {
		t.Helper()
		req := httptest.NewRequest(http.MethodGet, url, nil)
		req.AddCookie(&http.Cookie{Name: identitysession.CookieName, Value: token})
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		if rec.Code != status || rec.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatalf("status=%d, want %d; body=%s", rec.Code, status, rec.Body.String())
		}
		var coverage learning.GoalReadiness
		if status == http.StatusOK {
			if err := json.Unmarshal(rec.Body.Bytes(), &coverage); err != nil {
				t.Fatal(err)
			}
		}
		return coverage
	}

	first := read("first", target, http.StatusOK)
	current := "/goal-coverage?pathId=" + evidencePath
	if selected := read("first", current, http.StatusOK); selected.GoalID != goal || selected.GoalVersion != "v1" || selected.DataRevision != first.DataRevision {
		t.Fatalf("path-selected coverage diverged from explicit published goal: %+v", selected)
	}
	if first.CoveredSkills != 1 || first.TotalSkills != 2 || first.Coverage != .5 || len(first.MissingSkills) != 1 ||
		first.MissingSkills[0].SubjectID != anotherSubject || first.MissingSkills[0].SkillID != unmeasuredSkill || first.MissingSkills[0].Reason != "NOT_MEASURED" ||
		first.PolicyVersion != "shadow-policy" || len(first.DataRevision) != 64 {
		t.Fatalf("first learner coverage did not include the wrong answer as one diagnostic observation: %+v", first)
	}
	if repeat := read("first", target, http.StatusOK); repeat.DataRevision != first.DataRevision {
		t.Fatalf("unchanged evidence was given a different revision: %s versus %s", first.DataRevision, repeat.DataRevision)
	}
	second := read("second", target, http.StatusOK)
	if second.CoveredSkills != 0 || second.TotalSkills != 2 || second.Coverage != 0 || len(second.MissingSkills) != 2 ||
		second.DataRevision == first.DataRevision {
		t.Fatalf("second learner received someone else's evidence: %+v", second)
	}
	read("second", target+"&studentId="+evidenceStudent, http.StatusBadRequest)
	read("", target, http.StatusUnauthorized)
	read("staff", target, http.StatusForbidden)
	read("first", strings.Replace(target, "version=v1", "version=draft", 1), http.StatusNotFound)
	read("first", strings.Replace(target, evidencePath, rootPath, 1), http.StatusNotFound)
	const alternatePath = "00000000-0000-4000-8000-000000000011"
	const alternateSubject = "00000000-0000-4000-8000-000000000012"
	const alternateGoal = "00000000-0000-4000-8000-000000000013"
	const alternateSkill = "00000000-0000-4000-8000-000000000014"
	exec("INSERT INTO paths(id,code,name,parent_path_id) VALUES($1,'verbal-path','Independent track',$2)", alternatePath, rootPath)
	exec("INSERT INTO subjects(id,code,name,path_id) VALUES($1,'reading','Reading',$2)", alternateSubject, alternatePath)
	exec(`INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days,published_at,published_by)
		VALUES ($1,'reading-v1',$2,'reading-policy',1,30,$3,$4)`, alternateGoal, alternatePath, f.now.Add(-time.Hour), author)
	exec(`INSERT INTO readiness_goal_skills(goal_id,version,skill_id,subject_id,weight)
		VALUES ($1,'reading-v1',$2,$3,1)`, alternateGoal, alternateSkill, alternateSubject)
	alternate := read("first", "/goal-coverage?pathId="+alternatePath, http.StatusOK)
	if alternate.GoalID != alternateGoal || alternate.GoalVersion != "reading-v1" || alternate.CoveredSkills != 0 ||
		alternate.TotalSkills != 1 || len(alternate.MissingSkills) != 1 || alternate.MissingSkills[0].SkillID != alternateSkill ||
		alternate.MissingSkills[0].SubjectID != alternateSubject {
		t.Fatalf("independent track used another path's eligible evidence: %+v", alternate)
	}

	exec(`INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days,published_at,published_by)
		VALUES ($1,'v2',$2,'shadow-policy-2',1,30,$3,$4)`, goal, evidencePath, f.now.Add(-time.Minute), author)
	exec(`INSERT INTO readiness_goal_skills(goal_id,version,skill_id,subject_id,weight)
		VALUES ($1,'v2',$2,$3,1)`, goal, evidenceSkill, evidenceSubject)
	if newer := read("first", current, http.StatusOK); newer.GoalVersion != "v2" || newer.TotalSkills != 1 || newer.DataRevision == first.DataRevision {
		t.Fatalf("latest published revision not selected: %+v", newer)
	}
	const anotherGoal = "00000000-0000-4000-8000-000000000099"
	exec(`INSERT INTO readiness_goal_versions(goal_id,version,path_id,policy_version,minimum_evidence,max_evidence_age_days,published_at,published_by)
		VALUES ($1,'v1',$2,'other-policy',1,30,$3,$4)`, anotherGoal, evidencePath, f.now.Add(-time.Minute), author)
	read("first", current, http.StatusNotFound)
	read("first", target, http.StatusOK)
	exec("DELETE FROM readiness_goal_versions WHERE goal_id=$1", anotherGoal)
	exec("UPDATE readiness_goal_versions SET published_at=(SELECT published_at FROM readiness_goal_versions WHERE goal_id=$1 AND version='v1') WHERE goal_id=$1 AND version='v2'", goal)
	read("first", current, http.StatusNotFound)

	exec(`UPDATE paths SET presentation='{"isVisible":false}' WHERE id=$1`, rootPath)
	read("first", target, http.StatusNotFound)
	exec(`UPDATE paths SET presentation='{}' WHERE id=$1`, rootPath)
	exec(`UPDATE subjects SET presentation='{"isVisible":false}' WHERE id=$1`, evidenceSubject)
	read("first", target, http.StatusNotFound)
}
