package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learningapp "github.com/nasef6464/almeaago/internal/learning/application"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	learninghttp "github.com/nasef6464/almeaago/internal/learning/transport/http"
)

type cttHTTPReader struct {
	learningapp.Repository
	tx    pgx.Tx
	calls int
}

func (r *cttHTTPReader) ReadCTTShadow(ctx context.Context, scope learning.CTTScope) (learning.CTTReport, error) {
	r.calls++
	return readCTTShadow(ctx, r.tx, scope)
}

type cttHTTPAuth struct {
	actor identity.User
	err   error
}

func (a cttHTTPAuth) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{User: a.actor}, a.err
}
func (a cttHTTPAuth) VerifyCSRF(identityapp.Authenticated, string) error {
	return errors.New("GET must not use CSRF")
}

func TestCTTShadowPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("disposable migrated PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgx.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close(context.Background())
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := tx.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	id := func(n int) string { return fmt.Sprintf("ca770000-0000-4000-8000-%012d", n) }
	path, subject, assessment, q1, q2 := id(1), id(2), id(3), id(4), id(5)
	now := time.Now().UTC()
	start := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, time.UTC).AddDate(0, -1, 0)
	month := start.Format("2006-01")
	until := start.AddDate(0, 1, 0)
	published := start.AddDate(0, 0, -1)
	exec("INSERT INTO paths(id,code,name) VALUES($1,'CTT-P','CTT fixture')", path)
	exec("INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,'CTT-S','CTT fixture')", subject, path)
	exec("INSERT INTO questions(id,question_code,path_id,subject_id,workflow_status) VALUES($1,'CTT-Q1',$3,$4,'approved'),($2,'CTT-Q2',$3,$4,'approved')", q1, q2, path, subject)
	exec("INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1,1,'mcq','old immutable',1),($2,1,'mcq','second immutable',1),($1,2,'mcq','new current changed key',0)", q1, q2)
	for _, q := range []string{q1, q2} {
		exec("INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,1,0,'A'),($1,1,1,'B')", q)
	}
	exec("INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1,2,0,'A'),($1,2,1,'B')", q1)
	exec("UPDATE questions SET current_version=2,published_version=2 WHERE id=$1", q1)
	exec("UPDATE questions SET published_version=1 WHERE id=$1", q2)
	exec("INSERT INTO assessments(id,assessment_code,workflow_status) VALUES($1,'CTT-FORM','approved')", assessment)
	exec("INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at) VALUES($1,1,'CTT fixed form',$2,$3,'normal','exam','published',$4)", assessment, path, subject, published)
	exec("INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,sort_order) VALUES($1,1,$2,1,0),($1,1,$3,1,1)", assessment, q1, q2)
	exec("UPDATE assessments SET published_version=1,is_published=true WHERE id=$1", assessment)
	for i := 0; i < 60; i++ {
		exec("INSERT INTO users(id,email,name,password_hash) VALUES($1,$2,'CTT synthetic learner','x')", id(100+i), fmt.Sprintf("ctt%02d@example.invalid", i))
	}
	// -1 means unanswered, not wrong. 'badResult' introduces valid storage
	// counts inconsistent with the exact persisted answer vector.
	record := func(learner, attempt, number int, when time.Time, a, b int, override, missingResult, badResult bool) {
		t.Helper()
		user, aid := id(100+learner), id(200+attempt)
		exec("INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,attempt_number,status,started_at,submitted_at) VALUES($1,$2,1,$3,$4,'submitted',$5,$6)", aid, assessment, user, number, when.Add(-time.Minute), when)
		if override {
			exec("INSERT INTO assessment_attempt_question_overrides(attempt_id,assessment_id,assessment_version,question_id,question_version) VALUES($1,$2,1,$3,2)", aid, assessment, q1)
		}
		correct, wrong, blank := 0, 0, 0
		for i, option := range []int{a, b} {
			q, version, key := q1, 1, 1
			if i == 1 {
				q = q2
			} else if override {
				version, key = 2, 0
			}
			if option < 0 {
				blank++
				continue
			}
			ok := option == key
			if ok {
				correct++
			} else {
				wrong++
			}
			exec("INSERT INTO assessment_answers(attempt_id,assessment_id,assessment_version,question_id,question_version,selected_option_index,is_correct,scored_at) VALUES($1,$2,1,$3,$4,$5,$6,$7)", aid, assessment, q, version, option, ok, when)
		}
		if missingResult {
			return
		}
		if badResult {
			correct, wrong, blank = 0, 2, 0
		}
		exec("INSERT INTO assessment_results(attempt_id,assessment_id,assessment_version,student_id,score,total_questions,correct_answers,wrong_answers,unanswered,passed,finalized_at) VALUES($1,$2,1,$3,$4,2,$5,$6,$7,false,$8)", aid, assessment, user, float64(correct)*50, correct, wrong, blank, when)
	}
	when := start.Add(time.Hour)
	record(0, 0, 1, when, 1, 1, false, false, false)
	record(1, 1, 1, when, 1, 1, false, false, false)
	record(2, 2, 1, when, 0, 0, false, false, false)
	record(3, 3, 1, when, 0, 0, false, false, false)
	record(4, 4, 1, when, 1, -1, false, false, false)
	record(5, 5, 1, when, 1, 1, true, false, false)                   // changed attempt form
	record(6, 6, 1, when, 1, 1, false, true, false)                   // incomplete finalization
	record(7, 7, 1, when, 1, 1, false, false, true)                   // corrupt result vector
	record(0, 8, 2, when.Add(time.Minute), 0, 0, false, false, false) // retake
	record(8, 9, 1, until, 1, 1, false, false, false)                 // disjoint half-open window
	// A first attempt outside the window cannot promote a later retake.
	record(9, 10, 1, start.Add(-time.Hour), 1, 1, false, false, false)
	record(9, 11, 2, when, 1, 1, false, false, false)
	exec("INSERT INTO assessment_attempts(id,assessment_id,assessment_version,student_id,attempt_number,status,started_at) VALUES($1,$2,1,$3,1,'in_progress',$4)", id(212), assessment, id(110), when)
	scope := learning.CTTScope{AssessmentID: assessment, AssessmentVersion: 1, PathID: path, SubjectID: subject, From: start, Until: until, DataRevision: "synthetic-v1", PolicyVersion: "shadow-v1", MinComplete: 3}
	report, err := readCTTShadow(ctx, tx, scope)
	if err != nil {
		t.Fatal(err)
	}
	if report.CandidateAttempts != 8 || report.IncludedLearners != 5 || report.ExcludedAttempts != 2 || report.InvalidAttempts != 1 || len(report.Items) != 2 {
		t.Fatalf("cohort: %+v", report)
	}
	a, b := report.Items[0], report.Items[1]
	if a.QuestionID != q1 || a.QuestionVersion != 1 || a.Correct != 3 || a.Wrong != 2 || a.OptionCounts[1] != 3 || a.CompleteCases != 4 || a.CorrectedItemRestCorrelation == nil || math.Abs(*a.CorrectedItemRestCorrelation-1) > 1e-12 {
		t.Fatalf("pinned item/correlation: %+v", a)
	}
	if b.Answered != 4 || b.Unanswered != 1 || b.Correct != 2 || *b.CorrectPerAnswered != .5 || *b.CorrectPerAdministered != .4 {
		t.Fatalf("unanswered denominator: %+v", b)
	}
	encoded, err := json.Marshal(report)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 12; i++ {
		if strings.Contains(string(encoded), id(100+i)) || strings.Contains(string(encoded), id(200+i)) {
			t.Fatal("learner/attempt identifier leaked in aggregate report")
		}
	}

	// Real PostgreSQL read through the real HTTP router and service; auth
	// fixture supplies role only, and the transaction owns synthetic rows.
	reader := &cttHTTPReader{tx: tx}
	svc := learningapp.NewService(reader, nil).WithSyntheticCTTPreview(true)
	url := "/admin/item-statistics?assessmentId=" + assessment + "&assessmentVersion=1&pathId=" + path + "&subjectId=" + subject + "&month=" + month
	request := func(role identity.Role, target string, authErr error) *httptest.ResponseRecorder {
		t.Helper()
		handler := learninghttp.NewMastery(svc, cttHTTPAuth{identity.User{ID: id(999), Roles: []identity.Role{role}}, authErr})
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, target, nil))
		if rec.Header().Get("Cache-Control") != "private, no-store" {
			t.Fatal("private diagnostic cache header missing")
		}
		return rec
	}
	for _, role := range []identity.Role{identity.RoleStudent, identity.RoleTeacher, identity.RoleSupervisor, identity.RoleSchoolAdmin, identity.RoleParent} {
		if rec := request(role, url, nil); rec.Code != http.StatusForbidden {
			t.Fatalf("role %s got %d", role, rec.Code)
		}
	}
	if rec := request(identity.RoleAdmin, url, errors.New("unauthenticated")); rec.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated: %d", rec.Code)
	}
	for _, bad := range []string{url + "&studentId=" + id(100), url + "&month=2026-09", strings.Replace(url, month, now.AddDate(0, 1, 0).Format("2006-01"), 1), strings.Replace(url, month, month+"-01", 1)} {
		if rec := request(identity.RoleAdmin, bad, nil); rec.Code != http.StatusBadRequest {
			t.Fatalf("invalid query: %d %s", rec.Code, rec.Body.String())
		}
	}
	if reader.calls != 0 {
		t.Fatalf("denied or malformed request reached database: %d", reader.calls)
	}
	closed := learningapp.NewService(reader, nil)
	held, err := closed.AdminItemStatistics(ctx, identity.User{ID: id(999), Roles: []identity.Role{identity.RoleAdmin}}, assessment, 1, path, subject, month)
	if err != nil || held.Status != "awaiting_privacy_policy" || held.IncludedLearners != nil || len(held.Items) != 0 || reader.calls != 0 {
		t.Fatalf("privacy-held CTT %+v %v calls=%d", held, err, reader.calls)
	}
	decode := func(rec *httptest.ResponseRecorder) learning.CTTDiagnostic {
		t.Helper()
		if rec.Code != http.StatusOK {
			t.Fatalf("HTTP %d %s", rec.Code, rec.Body.String())
		}
		var parsed learning.CTTDiagnostic
		if err := json.Unmarshal(rec.Body.Bytes(), &parsed); err != nil {
			t.Fatal(err)
		}
		if strings.Contains(rec.Body.String(), "CandidateAttempts") || strings.Contains(rec.Body.String(), "ExcludedAttempts") || strings.Contains(rec.Body.String(), "InvalidAttempts") {
			t.Fatal("private cohort counters leaked")
		}
		for i := 0; i < 100; i++ {
			if strings.Contains(rec.Body.String(), id(100+i)) || strings.Contains(rec.Body.String(), id(200+i)) {
				t.Fatal("learner/attempt ID leaked")
			}
		}
		return parsed
	}
	low := decode(request(identity.RoleAdmin, url, nil))
	if low.Status != "insufficient_cohort" || low.IncludedLearners != nil || len(low.Items) != 0 || low.DataRevision != "" || low.Calibrated {
		t.Fatalf("small cohort leaked: %+v", low)
	}
	for i := 12; i < 32; i++ {
		option := 0
		if i < 22 {
			option = 1
		}
		record(i, i+10, 1, when, option, option, false, false, false)
	}
	visible := decode(request(identity.RoleAdmin, url, nil))
	if visible.Status != "available" || visible.IncludedLearners == nil || *visible.IncludedLearners != 25 || len(visible.Items) != 2 || len(visible.DataRevision) != 64 || visible.Calibrated {
		t.Fatalf("released diagnostic: %+v", visible)
	}
	first, second := visible.Items[0], visible.Items[1]
	if first.Status != "available" || first.Correct == nil || *first.Correct != 13 || first.Wrong == nil || *first.Wrong != 12 || first.OptionCounts[1] != 13 || first.CompleteCases != nil || first.CorrectedItemRestCorrelation != nil {
		t.Fatalf("available safe counts + suppressed incomplete complement: %+v", first)
	}
	if second.Status != "suppressed" || second.Correct != nil || second.Answered != nil || second.Unanswered != nil || second.CorrectPerAnswered != nil || second.OptionCounts != nil {
		t.Fatalf("small unanswered cell exposed: %+v", second)
	}
	if other := decode(request(identity.RoleAdmin, url, nil)); other.DataRevision != visible.DataRevision {
		t.Fatal("unchanged snapshot unstable")
	}
	rawBefore, err := readCTTShadow(ctx, tx, scope)
	if err != nil {
		t.Fatal(err)
	}
	exec("UPDATE assessment_answers SET selected_option_index=0,is_correct=true WHERE attempt_id=$1 AND question_id=$2", id(205), q1)
	rawAfter, err := readCTTShadow(ctx, tx, scope)
	if err != nil {
		t.Fatal(err)
	}
	// Excluded override cohort never enters answer vectors; mutate one included
	// learner's hidden outcome instead while retaining the same suppressed row.
	exec("UPDATE assessment_answers SET selected_option_index=0,is_correct=false WHERE attempt_id=$1 AND question_id=$2", id(200), q2)
	exec("UPDATE assessment_results SET correct_answers=1,wrong_answers=1,score=50 WHERE attempt_id=$1", id(200))
	changedRaw, err := readCTTShadow(ctx, tx, scope)
	if err != nil {
		t.Fatal(err)
	}
	if rawBefore.Scope.DataRevision == changedRaw.Scope.DataRevision || rawAfter.Scope.DataRevision == changedRaw.Scope.DataRevision {
		t.Fatal("actual evidence fingerprint did not change")
	}
	hiddenChange := decode(request(identity.RoleAdmin, url, nil))
	if hiddenChange.DataRevision != visible.DataRevision {
		t.Fatal("released revision fingerprints suppressed change")
	}
	// Resolve the one blank to reach complete cases with two supported outcomes.
	exec("INSERT INTO assessment_answers(attempt_id,assessment_id,assessment_version,question_id,question_version,selected_option_index,is_correct,scored_at) VALUES($1,$2,1,$3,1,1,true,$4)", id(204), assessment, q2, when)
	exec("UPDATE assessment_results SET correct_answers=2,wrong_answers=0,unanswered=0,score=100 WHERE attempt_id=$1", id(204))
	releasedChange := decode(request(identity.RoleAdmin, url, nil))
	if releasedChange.DataRevision == visible.DataRevision || releasedChange.Items[1].Status != "available" || releasedChange.Items[0].CompleteCases != nil || releasedChange.Items[0].CorrectedItemRestCorrelation != nil {
		t.Fatalf("visible evidence changed but sparse rest cells must remain suppressed: %+v", releasedChange)
	}
	// Add 20 complete learners with balanced cross-pattern responses. All
	// four joint cells now meet the conservative per-rest-score floor.
	for i := 32; i < 52; i++ {
		a, b := 0, 1
		if i < 42 {
			a, b = 1, 0
		}
		record(i, i+10, 1, when, a, b, false, false, false)
	}
	safeCorrelation := decode(request(identity.RoleAdmin, url, nil))
	if safeCorrelation.Items[0].CompleteCases == nil || *safeCorrelation.Items[0].CompleteCases != 45 || safeCorrelation.Items[0].CorrectedItemRestCorrelation == nil {
		t.Fatalf("adequate joint evidence must release correlation: %+v", safeCorrelation)
	}

	// A scope with a school-owned assessment has no eligible fixed form.
	school, schoolAssessment := id(20), id(21)
	exec("INSERT INTO schools(id,code,name) VALUES($1,'CTT-SCHOOL','CTT synthetic school')", school)
	exec("INSERT INTO assessments(id,assessment_code,owner_type,owner_school_id,workflow_status) VALUES($1,'CTT-SCHOOL-FORM','school',$2,'approved')", schoolAssessment, school)
	exec("INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,version_status,published_at) VALUES($1,1,'school exam',$2,$3,'normal','exam','published',$4)", schoolAssessment, path, subject, published)
	exec("INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version) VALUES($1,1,$2,1)", schoolAssessment, q1)
	denied := scope
	denied.AssessmentID = schoolAssessment
	if _, err = readCTTShadow(ctx, tx, denied); !errors.Is(err, learning.ErrInvalidCTT) {
		t.Fatalf("school-owned scope must not leak: %v", err)
	}
	if rec := request(identity.RoleAdmin, strings.Replace(url, assessment, schoolAssessment, 1), nil); rec.Code != http.StatusNotFound {
		t.Fatalf("school form HTTP: %d", rec.Code)
	}
	scope.SubjectID = id(999)
	if _, err = readCTTShadow(ctx, tx, scope); !errors.Is(err, learning.ErrInvalidCTT) {
		t.Fatalf("unrelated scope: %v", err)
	}
}
