package postgres

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	assessmentapp "github.com/nasef6464/almeaago/internal/assessment/application"
	assessmenthttp "github.com/nasef6464/almeaago/internal/assessment/transport/http"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
)

func TestLearnerPathCodeProjectionPostgresHTTP(t *testing.T) {
	db := preparedSnapshotTestDB(t)
	ctx := context.Background()
	const student = "00000000-0000-0000-0000-000000000001"
	const other = "00000000-0000-0000-0000-000000000002"
	const prepared = "00000000-0000-0000-0000-000000000011"
	const self = "00000000-0000-0000-0000-000000000012"
	const tah = "00000000-0000-0000-0000-000000000005"
	const science = "00000000-0000-0000-0000-000000000006"
	_, err := db.Exec(ctx, `
INSERT INTO users(id,email,name,password_hash) VALUES
 ('00000000-0000-0000-0000-000000000001','path-student@example.invalid','Student','test'),
 ('00000000-0000-0000-0000-000000000002','path-other@example.invalid','Other','test');
INSERT INTO paths(id,code,name) VALUES
 ('00000000-0000-0000-0000-000000000003','P_TAHSILI','Renamed path'),
 ('00000000-0000-0000-0000-000000000004','science','التحصيلي is not its code');
INSERT INTO subjects(id,path_id,code,name) VALUES
 ('00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000003','MATH','رياضيات'),
 ('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000004','PHYSICS','فيزياء');
INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES
 ('00000000-0000-0000-0000-000000000005','LEGACY-Q1','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000007','approved'),
 ('00000000-0000-0000-0000-000000000006','LEGACY-Q2','00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000008','approved');
INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) SELECT id,1,'mcq','legacy prompt',1 FROM questions;
INSERT INTO question_options(question_id,version,option_index,option_text)
 SELECT id,1,0,'wrong' FROM questions UNION ALL SELECT id,1,1,'right' FROM questions;
UPDATE questions SET published_version=1;
INSERT INTO assessments(id,assessment_code) VALUES ('00000000-0000-0000-0000-000000000009','LEGACY-TEST');
INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,randomize_options) VALUES
 ('00000000-0000-0000-0000-000000000009',1,'Generic test','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000007','normal','exam',true),
 ('00000000-0000-0000-0000-000000000009',2,'Later test','00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000008','normal','exam',true);
UPDATE assessments SET current_version=2 WHERE id='00000000-0000-0000-0000-000000000009';
INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES
 ('00000000-0000-0000-0000-000000000009',1,'00000000-0000-0000-0000-000000000005',1);
INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,attempt_number)
 VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000009',1,'00000000-0000-0000-0000-000000000001',1);
INSERT INTO assessment_attempts(id,student_id,attempt_number,attempt_kind)
 VALUES ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000001',1,'self');
INSERT INTO self_quiz_settings(attempt_id,evidence_type,question_count,time_limit_minutes,request_fingerprint)
 VALUES ('00000000-0000-0000-0000-000000000012','assessment',2,5,'mixed-path-snapshot');
INSERT INTO self_quiz_questions(attempt_id,question_id,question_version,path_id,subject_id,sort_order) VALUES
 ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000005',1,'00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000007',1),
 ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000006',1,'00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000008',2);
`)
	if err != nil {
		t.Fatal(err)
	}
	svc := assessmentapp.NewAttemptService(New(db, operationspg.NewAuditWriter()))
	call := func(user, method, url, body string) *httptest.ResponseRecorder {
		t.Helper()
		h := assessmenthttp.NewAttempts(svc, selfQuizTestAuth{user: identity.User{ID: user, Roles: []identity.Role{identity.RoleStudent}}})
		req := httptest.NewRequest(method, url, strings.NewReader(body))
		req.Header.Set("X-CSRF-Token", "test-csrf")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		return w
	}
	type row struct {
		ID                  string `json:"id"`
		QuestionID          string `json:"questionId"`
		PathCode            string `json:"pathCode"`
		CorrectOptionIndex  *int   `json:"correctOptionIndex"`
		SelectedOptionIndex *int   `json:"selectedOptionIndex"`
	}
	type envelope struct {
		Attempt struct {
			Questions []row `json:"questions"`
		} `json:"attempt"`
		Detail struct {
			Questions []row `json:"questions"`
		} `json:"detail"`
		Result struct {
			Score float64 `json:"score"`
		} `json:"result"`
	}
	assertRows := func(rows []row, expected map[string]string, review bool) {
		t.Helper()
		if len(rows) != len(expected) {
			t.Fatalf("membership: %+v", rows)
		}
		for _, q := range rows {
			id := q.ID
			if review {
				id = q.QuestionID
				if q.CorrectOptionIndex == nil || *q.CorrectOptionIndex != 1 || q.SelectedOptionIndex == nil || *q.SelectedOptionIndex != 1 {
					t.Fatalf("grading: %+v", q)
				}
			} else if q.CorrectOptionIndex != nil {
				t.Fatalf("leaked key: %+v", q)
			}
			if q.PathCode == "" || q.PathCode != expected[id] {
				t.Fatalf("pinned path: %s got %q want %q", id, q.PathCode, expected[id])
			}
		}
	}
	for _, tc := range []struct {
		id       string
		expected map[string]string
	}{
		{prepared, map[string]string{tah: "P_TAHSILI"}},
		{self, map[string]string{tah: "P_TAHSILI", science: "science"}},
	} {
		t.Run(tc.id, func(t *testing.T) {
			var before envelope
			r := call(student, http.MethodGet, "/"+tc.id, "")
			if r.Code != http.StatusOK || json.Unmarshal(r.Body.Bytes(), &before) != nil {
				t.Fatalf("attempt HTTP: %d %s", r.Code, r.Body)
			}
			assertRows(before.Attempt.Questions, tc.expected, false)
			if r = call(other, http.MethodGet, "/"+tc.id, ""); r.Code == http.StatusOK || strings.Contains(r.Body.String(), "P_TAHSILI") {
				t.Fatalf("foreign path disclosure: %d %s", r.Code, r.Body)
			}
			for id := range tc.expected {
				r = call(student, http.MethodPut, "/"+tc.id+"/answers/"+id, `{"selectedOptionIndex":1}`)
				if r.Code != http.StatusOK {
					t.Fatalf("save HTTP: %d %s", r.Code, r.Body)
				}
			}
			var submitted envelope
			r = call(student, http.MethodPost, "/"+tc.id+"/submit", `{"submissionKey":"submit-path-`+tc.id+`"}`)
			if r.Code != http.StatusOK || json.Unmarshal(r.Body.Bytes(), &submitted) != nil || submitted.Result.Score != 100 {
				t.Fatalf("submit HTTP wrong score: %d %s", r.Code, r.Body)
			}
			var detail envelope
			r = call(student, http.MethodGet, "/"+tc.id+"/review", "")
			if r.Code != http.StatusOK || json.Unmarshal(r.Body.Bytes(), &detail) != nil {
				t.Fatalf("review HTTP: %d %s", r.Code, r.Body)
			}
			assertRows(detail.Detail.Questions, tc.expected, true)
		})
	}
}
