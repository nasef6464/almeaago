package realtimehttp

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	realtime "github.com/nasef6464/almeaago/internal/realtime/domain"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	organizationsrepo "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	questionrepo "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
	realtimeapp "github.com/nasef6464/almeaago/internal/realtime/application"
	realtimerepo "github.com/nasef6464/almeaago/internal/realtime/repository/postgres"
)

type mapAuth struct {
	tokens map[string]identity.User
}

func (m mapAuth) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	u, ok := m.tokens[token]
	if !ok {
		return identityapp.Authenticated{}, identityapp.ErrUnauthenticated
	}
	return identityapp.Authenticated{User: u}, nil
}

func (mapAuth) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "valid-csrf" {
		return identityapp.ErrCSRF
	}
	return nil
}

func newHTTPTestUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

func TestClassroomToolsHTTPPostgresIntegration(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL HTTP integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	teacherID := newHTTPTestUUID()
	studentID := newHTTPTestUUID()
	secondStudentID := newHTTPTestUUID()
	foreignStudentID := newHTTPTestUUID()
	adminNoPermID := newHTTPTestUUID()
	adminWithPermID := newHTTPTestUUID()
	adminNoPermMemID := newHTTPTestUUID()
	adminWithPermMemID := newHTTPTestUUID()
	schoolID := newHTTPTestUUID()
	schoolBID := newHTTPTestUUID()
	contractID := newHTTPTestUUID()
	classID := newHTTPTestUUID()
	classBID := newHTTPTestUUID()
	pathID := newHTTPTestUUID()
	subjectID := newHTTPTestUUID()
	skillID := newHTTPTestUUID()
	questionID := newHTTPTestUUID()
	qCode := "Q-HTTP-" + newHTTPTestUUID()[:8]

	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanCancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_remedial_schedules WHERE school_id IN ($1::uuid,$2::uuid)`, schoolID, schoolBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_report_snapshots WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_poll_votes WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_polls WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_hand_raises WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_whiteboards WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_responses WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_participants WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `UPDATE classroom_sessions SET active_batch_id=NULL,active_question_ordinal=NULL WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_questions WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_batches WHERE session_id IN (SELECT id FROM classroom_sessions WHERE school_id=$1::uuid)`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classroom_sessions WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_skill_links WHERE question_id=$1::uuid`, questionID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_options WHERE question_id=$1::uuid`, questionID)
		if cleanTx, err := pool.Begin(cleanCtx); err == nil {
			_, _ = cleanTx.Exec(cleanCtx, `DELETE FROM question_versions WHERE question_id=$1::uuid`, questionID)
			_, _ = cleanTx.Exec(cleanCtx, `DELETE FROM questions WHERE id=$1::uuid`, questionID)
			_ = cleanTx.Commit(cleanCtx)
		}
		_, _ = pool.Exec(cleanCtx, `DELETE FROM skills WHERE id=$1::uuid`, skillID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM teaching_assignments WHERE school_id=$1::uuid`, schoolID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM subjects WHERE id=$1::uuid`, subjectID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM paths WHERE id=$1::uuid`, pathID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM class_memberships WHERE class_id IN ($1::uuid,$2::uuid)`, classID, classBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_membership_permissions WHERE membership_id IN ($1::uuid,$2::uuid)`, adminNoPermMemID, adminWithPermMemID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_memberships WHERE school_id IN ($1::uuid,$2::uuid)`, schoolID, schoolBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_contract_modules WHERE contract_id=$1::uuid`, contractID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM school_contracts WHERE id=$1::uuid`, contractID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM classes WHERE id IN ($1::uuid,$2::uuid)`, classID, classBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM schools WHERE id IN ($1::uuid,$2::uuid)`, schoolID, schoolBID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM users WHERE id IN ($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::uuid,$6::uuid)`, teacherID, studentID, foreignStudentID, adminNoPermID, adminWithPermID, secondStudentID)
	})

	seedTx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, step := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'معلم HTTP','hash','active')`, []any{teacherID, "th-" + teacherID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'طالب HTTP ثان','hash','active')`, []any{secondStudentID, "sh2-" + secondStudentID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'طالب HTTP','hash','active')`, []any{studentID, "sh-" + studentID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'طالب آخر','hash','active')`, []any{foreignStudentID, "fh-" + foreignStudentID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'مدير بلا صلاحية','hash','active')`, []any{adminNoPermID, "anh-" + adminNoPermID + "@test.local"}},
		{`INSERT INTO users(id,email,name,password_hash,status) VALUES($1::uuid,$2,'مدير بصلاحية','hash','active')`, []any{adminWithPermID, "awh-" + adminWithPermID + "@test.local"}},
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'مدرسة أ','active')`, []any{schoolID, "SHA-" + schoolID[:8]}},
		{`INSERT INTO schools(id,code,name,status) VALUES($1::uuid,$2,'مدرسة ب','active')`, []any{schoolBID, "SHB-" + schoolBID[:8]}},
		{`INSERT INTO school_contracts(id,school_id,status) VALUES($1::uuid,$2::uuid,'active')`, []any{contractID, schoolID}},
		{`INSERT INTO school_contract_modules(contract_id,module_code,enabled) VALUES($1::uuid,'SMART_CLASSROOM',true)`, []any{contractID}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'الأول أ','active')`, []any{classID, schoolID, "CA-" + classID[:8]}},
		{`INSERT INTO classes(id,school_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'الثاني ب','active')`, []any{classBID, schoolBID, "CB-" + classBID[:8]}},
		{`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,$2,'مسار','active')`, []any{pathID, "TAH-" + pathID[:8]}},
		{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'رياضيات','active')`, []any{subjectID, pathID, "SBH-" + subjectID[:8]}},
		{`INSERT INTO skills(id,subject_id,code,name,kind,sort_order) VALUES($1::uuid,$2::uuid,$3,'مهارة HTTP','main',1)`, []any{skillID, subjectID, "SKH-" + skillID[:8]}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'teacher','active')`, []any{schoolID, teacherID}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active')`, []any{schoolID, secondStudentID}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active')`, []any{schoolID, studentID}},
		{`INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,'student','active')`, []any{schoolBID, foreignStudentID}},
		{`INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,$3::uuid,'school_admin','active')`, []any{adminNoPermMemID, schoolID, adminNoPermID}},
		{`INSERT INTO school_memberships(id,school_id,user_id,role,status) VALUES($1::uuid,$2::uuid,$3::uuid,'school_admin','active')`, []any{adminWithPermMemID, schoolID, adminWithPermID}},
		{`INSERT INTO school_membership_permissions(membership_id,permission) VALUES($1::uuid,'SCHOOL_SMART_CLASSROOM_VIEW')`, []any{adminWithPermMemID}},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active')`, []any{classID, secondStudentID}},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active')`, []any{classID, studentID}},
		{`INSERT INTO class_memberships(class_id,user_id,status) VALUES($1::uuid,$2::uuid,'active')`, []any{classBID, foreignStudentID}},
		{`INSERT INTO teaching_assignments(school_id,teacher_id,class_id,subject_id,status) VALUES($1::uuid,$2::uuid,$3::uuid,$4::uuid,'active')`, []any{schoolID, teacherID, classID, subjectID}},
		{`INSERT INTO questions(id,question_code,current_version,workflow_status,subject_id) VALUES($1::uuid,$2,1,'approved',$3::uuid)`, []any{questionID, qCode, subjectID}},
		{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation,source_meta) VALUES($1::uuid,1,'mcq','2+2=?',1,'4','{"passage":"فهم النص: 2+2","learnerPresentation":{"optionLabelStyle":"arabic","mathDirection":"rtl"}}'::jsonb)`, []any{questionID}},
		{`INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'3'),($1::uuid,1,1,'4')`, []any{questionID}},
		{`INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES($1::uuid,$2::uuid,'main')`, []any{questionID, skillID}},
	} {
		if _, err := seedTx.Exec(ctx, step.sql, step.args...); err != nil {
			_ = seedTx.Rollback(ctx)
			t.Fatalf("seed failed (%s): %v", step.sql, err)
		}
	}
	if err := seedTx.Commit(ctx); err != nil {
		t.Fatalf("seed commit failed: %v", err)
	}

	audit := operationsrepo.NewAuditWriter()
	orgRepo := organizationsrepo.New(pool, audit)
	qReader := questionapp.NewClassroomReader(questionrepo.New(pool, audit))
	resolved, err := qReader.ResolveRefs(ctx, []question.ReviewRef{{QuestionID: questionID, Version: 1}})
	if err != nil || len(resolved) != 1 || resolved[0].Passage != "فهم النص: 2+2" || resolved[0].LearnerPresentation == nil ||
		resolved[0].LearnerPresentation.MathDirection != "rtl" || resolved[0].LearnerPresentation.OptionLabelStyle != "arabic" || resolved[0].PathCode != "TAH-"+pathID[:8] {
		t.Fatalf("classroom question must expose passage and learnerPresentation: %#v err=%v", resolved, err)
	}
	rtRepo := realtimerepo.New(pool, audit)
	svc := realtimeapp.NewService(rtRepo, orgRepo, qReader, nil, "test-secret")
	auth := mapAuth{tokens: map[string]identity.User{
		"teacher":        {ID: teacherID, Roles: []identity.Role{identity.RoleTeacher}},
		"student":        {ID: studentID, Roles: []identity.Role{identity.RoleStudent}},
		"student2":       {ID: secondStudentID, Roles: []identity.Role{identity.RoleStudent}},
		"foreign":        {ID: foreignStudentID, Roles: []identity.Role{identity.RoleStudent}},
		"admin-no-perm":  {ID: adminNoPermID, Roles: []identity.Role{identity.RoleSchoolAdmin}},
		"admin-has-perm": {ID: adminWithPermID, Roles: []identity.Role{identity.RoleSchoolAdmin}},
	}}
	h := New(svc, auth, nil, "http://127.0.0.1:5181")

	picker := doReq(h, http.MethodGet, "/questions?schoolId="+schoolID+"&classId="+classID+"&subjectId="+subjectID+"&search=2%2B2", "teacher", "", nil)
	if picker.Code != http.StatusOK || !bytes.Contains(picker.Body.Bytes(), []byte(questionID)) {
		t.Fatalf("classroom question search failed: %d %s", picker.Code, picker.Body.String())
	}

	if _, err := pool.Exec(ctx, `UPDATE questions SET owner_type='school',owner_id=$2 WHERE id=$1`, questionID, schoolBID); err != nil {
		t.Fatal(err)
	}
	foreignPicker := doReq(h, http.MethodGet, "/questions?schoolId="+schoolID+"&classId="+classID+"&subjectId="+subjectID+"&search=2%2B2", "teacher", "", nil)
	if foreignPicker.Code != http.StatusOK || bytes.Contains(foreignPicker.Body.Bytes(), []byte(questionID)) {
		t.Fatalf("foreign school private question leaked: %d %s", foreignPicker.Code, foreignPicker.Body.String())
	}

	if denied := doReq(h, http.MethodPost, "/sessions", "teacher", "valid-csrf", map[string]any{"schoolId": schoolID, "classId": classID, "subjectId": subjectID, "questionIds": []string{questionID}}); denied.Code != http.StatusBadRequest {
		t.Fatalf("foreign school question pinned directly: %d %s", denied.Code, denied.Body.String())
	}
	if _, err := pool.Exec(ctx, `UPDATE questions SET owner_id=$2 WHERE id=$1`, questionID, schoolID); err != nil {
		t.Fatal(err)
	}
	ownPicker := doReq(h, http.MethodGet, "/questions?schoolId="+schoolID+"&classId="+classID+"&subjectId="+subjectID+"&search=2%2B2", "teacher", "", nil)
	if ownPicker.Code != http.StatusOK || !bytes.Contains(ownPicker.Body.Bytes(), []byte(questionID)) {
		t.Fatalf("own school question missing: %d %s", ownPicker.Code, ownPicker.Body.String())
	}
	if _, err := pool.Exec(ctx, `UPDATE questions SET owner_type='platform',owner_id=NULL WHERE id=$1`, questionID); err != nil {
		t.Fatal(err)
	}

	// Create, start, and join session
	createRec := doReq(h, http.MethodPost, "/sessions", "teacher", "valid-csrf", map[string]any{
		"schoolId": schoolID, "classId": classID, "subjectId": subjectID,
		"questionIds": []string{}, "publishedMode": "batch",
	})
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create failed: %d %s", createRec.Code, createRec.Body.String())
	}
	var created struct {
		Session struct {
			ID       string `json:"id"`
			Revision int    `json:"revision"`
		} `json:"session"`
	}
	if err := json.Unmarshal(createRec.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	sid := created.Session.ID

	assertLive := func(token string, expected bool) {
		t.Helper()
		rec := doReq(h, http.MethodGet, "/student/live-sessions", token, "", nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("discovery: %d %s", rec.Code, rec.Body.String())
		}
		if rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("discovery cached: %s", rec.Header().Get("Cache-Control"))
		}
		var result struct {
			Sessions []struct{ ID, SubjectName, ClassName string }
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &result); err != nil || result.Sessions == nil {
			t.Fatalf("discovery response: %s err=%v", rec.Body.String(), err)
		}
		if expected {
			if len(result.Sessions) != 1 || result.Sessions[0].ID != sid || result.Sessions[0].SubjectName != "رياضيات" || result.Sessions[0].ClassName != "الأول أ" {
				t.Fatalf("missing scoped live session: %s", rec.Body.String())
			}
		} else if len(result.Sessions) != 0 {
			t.Fatalf("unexpected live session: %s", rec.Body.String())
		}
		for _, forbidden := range []string{"pin", "question", "correctOption", "studentId"} {
			if bytes.Contains(rec.Body.Bytes(), []byte(forbidden)) {
				t.Fatalf("discovery leaked %s: %s", forbidden, rec.Body.String())
			}
		}
	}
	assertLive("student", false) // a draft is never discoverable
	if rec := doReq(h, http.MethodGet, "/student/live-sessions", "teacher", "", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("non-student discovery %d", rec.Code)
	}

	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/start", "teacher", "valid-csrf", map[string]any{"expectedRevision": created.Session.Revision}); rec.Code != http.StatusOK {
		t.Fatalf("start failed: %d %s", rec.Code, rec.Body.String())
	}
	assertLive("student", true)
	assertLive("student2", true)
	assertLive("foreign", false)
	if _, err := pool.Exec(ctx, `UPDATE class_memberships SET status='inactive' WHERE class_id=$1 AND user_id=$2`, classID, secondStudentID); err != nil {
		t.Fatal(err)
	}
	assertLive("student2", false)
	if _, err := pool.Exec(ctx, `UPDATE class_memberships SET status='active' WHERE class_id=$1 AND user_id=$2`, classID, secondStudentID); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `UPDATE school_contract_modules SET enabled=false WHERE contract_id=$1`, contractID); err != nil {
		t.Fatal(err)
	}
	assertLive("student", false)
	if _, err := pool.Exec(ctx, `UPDATE school_contract_modules SET enabled=true WHERE contract_id=$1`, contractID); err != nil {
		t.Fatal(err)
	}
	assertLive("student", true)
	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/join", "student", "valid-csrf", nil); rec.Code != http.StatusOK {
		t.Fatalf("join failed: %d %s", rec.Code, rec.Body.String())
	}

	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/join", "student2", "valid-csrf", nil); rec.Code != http.StatusOK {
		t.Fatalf("second student join failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/batches", "teacher", "valid-csrf", map[string]any{"label": "الدفعة الأولى", "questionIds": []string{questionID}}); rec.Code != http.StatusCreated {
		t.Fatalf("append after start failed: %d %s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/publish/0", "teacher", "valid-csrf", nil); rec.Code != http.StatusOK {
		t.Fatalf("publish failed: %d %s", rec.Code, rec.Body.String())
	}
	studentState := doReq(h, http.MethodGet, "/sessions/"+sid+"/state", "student", "", nil)
	if studentState.Code != http.StatusOK || !bytes.Contains(studentState.Body.Bytes(), []byte(`"pathCode":"TAH-`+pathID[:8]+`"`)) || bytes.Contains(studentState.Body.Bytes(), []byte(`"correctOptionIndex"`)) {
		t.Fatalf("live question path policy or reveal boundary: %d %s", studentState.Code, studentState.Body.String())
	}
	if rec := doReq(h, http.MethodPut, "/sessions/"+sid+"/answers/0", "student", "valid-csrf", map[string]any{"selectedOptionIndex": 1}); rec.Code != http.StatusOK {
		t.Fatalf("answer failed: %d %s", rec.Code, rec.Body.String())
	}
	// Private click-through must reveal only this participant's recorded
	// answer, and never be available to a learner or board-only director.
	detailURL := "/sessions/" + sid + "/presentation?view=student&studentId=" + studentID
	detail := doReq(h, http.MethodGet, detailURL, "teacher", "", nil)
	if detail.Code != http.StatusOK || !bytes.Contains(detail.Body.Bytes(), []byte(`"selectedOptionIndex":1`)) || !bytes.Contains(detail.Body.Bytes(), []byte(`"correct":true`)) {
		t.Fatalf("private live student response missing: %d %s", detail.Code, detail.Body.String())
	}
	for _, viewer := range []string{"student", "admin-has-perm"} {
		if rec := doReq(h, http.MethodGet, detailURL, viewer, "", nil); rec.Code != http.StatusForbidden {
			t.Fatalf("unauthorized live student detail %s %d", viewer, rec.Code)
		}
	}
	// The public board is a staff-only progress projection, no options or correctness.
	rec := doReq(h, http.MethodGet, "/sessions/"+sid+"/presentation?view=projector", "teacher", "", nil)
	if rec.Code != http.StatusOK {
		t.Fatalf("projector view failed: %d %s", rec.Code, rec.Body.String())
	}
	var progress struct {
		Progress []map[string]any `json:"progress"`
		Status   string           `json:"status"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &progress); err != nil || len(progress.Progress) != 2 || progress.Status != "live" {
		t.Fatalf("invalid progress: %v %s", err, rec.Body.String())
	}
	for _, key := range []string{"correct", "selectedOptionIndex", "accuracy", "score", "distribution"} {
		if _, ok := progress.Progress[0][key]; ok {
			t.Fatalf("private field %s on board", key)
		}
	}
	if rec := doReq(h, http.MethodGet, "/sessions/"+sid+"/presentation?view=projector", "student", "", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("learner must not receive classroom roster: %d", rec.Code)
	}

	// 1. PUT /whiteboard with [null] returns 400
	if rec := doReq(h, http.MethodPut, "/sessions/"+sid+"/whiteboard", "teacher", "valid-csrf", map[string]any{
		"theme": "white", "elements": []any{nil},
	}); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for whiteboard [null], got %d body=%s", rec.Code, rec.Body.String())
	}

	// 2. Non-existent skillId & cross-school targetStudentIds on POST /remedial-schedule return 400
	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/remedial-schedule", "teacher", "valid-csrf", map[string]any{
		"title": "دعم مهارة وهمية", "skillId": newHTTPTestUUID(), "scheduledAt": "2026-10-05T17:00", "durationMinutes": 45, "provider": "internal",
	}); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for non-existent skillId, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/remedial-schedule", "teacher", "valid-csrf", map[string]any{
		"title": "دعم طالب خارجي", "skillId": skillID, "scheduledAt": "2026-10-05T17:00", "durationMinutes": 45, "provider": "internal",
		"targetStudentIds": []string{foreignStudentID},
	}); rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for cross-school targetStudentIds, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/remedial-schedule", "teacher", "valid-csrf", map[string]any{
		"title": "دعم صالح", "skillId": skillID, "scheduledAt": "2026-10-05T17:00", "durationMinutes": 45, "provider": "internal",
		"targetStudentIds": []string{studentID, studentID},
	}); rec.Code != http.StatusCreated {
		t.Fatalf("expected 201 for valid remedial schedule, got %d body=%s", rec.Code, rec.Body.String())
	}

	// 3. school_admin without SCHOOL_SMART_CLASSROOM_VIEW receives 200 {"schedules":[]} on GET /remedial-schedules (no ?schoolId=)
	if rec := doReq(h, http.MethodGet, "/remedial-schedules?schoolId="+schoolID, "admin-no-perm", "", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for school_admin without permission + schoolId, got %d", rec.Code)
	}
	if rec := doReq(h, http.MethodGet, "/remedial-schedules", "admin-no-perm", "", nil); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for school_admin without permission (no schoolId), got %d", rec.Code)
	} else {
		var res struct {
			Schedules []any `json:"schedules"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil || len(res.Schedules) != 0 {
			t.Fatalf("expected empty schedules for school_admin without SCHOOL_SMART_CLASSROOM_VIEW, got %s err=%v", rec.Body.String(), err)
		}
	}
	if rec := doReq(h, http.MethodGet, "/remedial-schedules", "admin-has-perm", "", nil); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 for school_admin with permission, got %d", rec.Code)
	} else {
		var res struct {
			Schedules []any `json:"schedules"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &res); err != nil || len(res.Schedules) != 1 {
			t.Fatalf("expected 1 schedule for school_admin with SCHOOL_SMART_CLASSROOM_VIEW, got %s err=%v", rec.Body.String(), err)
		}
	}

	// 4. Expired VotePoll returns 409; GET /polls/active after FinalizeSession (/end) returns {"poll":null}
	pollRec := doReq(h, http.MethodPost, "/sessions/"+sid+"/polls", "teacher", "valid-csrf", map[string]any{
		"type": "options_2", "prompt": "سؤال مؤقت", "options": []string{"نعم", "لا"}, "timeLimitSeconds": 10,
	})
	if pollRec.Code != http.StatusCreated {
		t.Fatalf("create poll failed: %d %s", pollRec.Code, pollRec.Body.String())
	}
	var pollResp struct {
		Poll struct {
			ID string `json:"id"`
		} `json:"poll"`
	}
	if err := json.Unmarshal(pollRec.Body.Bytes(), &pollResp); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `UPDATE classroom_polls SET started_at=now() - interval '30 seconds' WHERE id=$1::uuid`, pollResp.Poll.ID); err != nil {
		t.Fatal(err)
	}
	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/polls/"+pollResp.Poll.ID+"/vote", "student", "valid-csrf", map[string]any{"optionIndex": 0}); rec.Code != http.StatusConflict {
		t.Fatalf("expected 409 for expired poll vote, got %d body=%s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodPost, "/sessions/"+sid+"/end", "teacher", "valid-csrf", nil); rec.Code != http.StatusOK {
		t.Fatalf("end session failed: %d %s", rec.Code, rec.Body.String())
	} else {
		var ended struct {
			Report struct {
				Questions []struct{ Answered, Correct, Unanswered int } `json:"questions"`
			} `json:"report"`
		}
		if err = json.Unmarshal(rec.Body.Bytes(), &ended); err != nil || len(ended.Report.Questions) != 1 {
			t.Fatalf("ended report missing question %+v: %v", ended, err)
		}
		q := ended.Report.Questions[0]
		if q.Answered != 1 || q.Correct != 1 || q.Unanswered != 1 {
			t.Fatalf("student joined before publication and did not answer should count exactly one unanswered: %+v", q)
		}
	}
	assertLive("student", false) // no stale notification after finalization
	endedBoard := doReq(h, http.MethodGet, "/sessions/"+sid+"/presentation?view=projector", "teacher", "", nil)
	if endedBoard.Code != http.StatusOK || !bytes.Contains(endedBoard.Body.Bytes(), []byte(`"status":"ended"`)) || !bytes.Contains(endedBoard.Body.Bytes(), []byte(`"progress":[]`)) {
		t.Fatalf("ended projector must report terminal status, not stale roster: %d %s", endedBoard.Code, endedBoard.Body.String())
	}
	// A director with only live-classroom visibility cannot obtain individual marks.
	reportURL := "/sessions/" + sid + "/report"
	rec = doReq(h, http.MethodGet, reportURL, "admin-has-perm", "", nil)
	if rec.Code != http.StatusOK || bytes.Contains(rec.Body.Bytes(), []byte(`"studentResponses"`)) || !bytes.Contains(rec.Body.Bytes(), []byte(`"individualEvidenceRestricted":true`)) {
		t.Fatalf("smart-only director leaked individual response evidence: %d %s", rec.Code, rec.Body.String())
	}
	if rec = doReq(h, http.MethodGet, "/teacher/sessions?schoolId="+schoolID+"&reportDays=30", "admin-has-perm", "", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("smart-only director accessed student period table: %d %s", rec.Code, rec.Body.String())
	}
	if rec = doReq(h, http.MethodGet, "/sessions/"+sid+"/xapi", "admin-has-perm", "", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("smart-only director accessed xAPI answers: %d %s", rec.Code, rec.Body.String())
	}
	if _, err = pool.Exec(ctx, `INSERT INTO school_membership_permissions(membership_id,permission) VALUES($1::uuid,'SCHOOL_REPORTS_DETAILED_VIEW')`, adminWithPermMemID); err != nil {
		t.Fatal(err)
	}
	rec = doReq(h, http.MethodGet, reportURL, "admin-has-perm", "", nil)
	if rec.Code != http.StatusOK || !bytes.Contains(rec.Body.Bytes(), []byte(`"studentResponses"`)) {
		t.Fatalf("detailed director did not receive individual evidence: %d %s", rec.Code, rec.Body.String())
	}
	for _, actor := range []string{"teacher", "admin-has-perm"} {
		rec := doReq(h, http.MethodGet, "/teacher/sessions?schoolId="+schoolID+"&reportDays=30", actor, "", nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("period report %s: %d %s", actor, rec.Code, rec.Body.String())
		}
		var period struct {
			Period realtime.PeriodReport `json:"period"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &period); err != nil || len(period.Period.Rows) != 2 {
			t.Fatalf("period report did not show both students %s: %v %s", actor, err, rec.Body.String())
		}
		for _, row := range period.Period.Rows {
			if row.StudentID == secondStudentID && (row.Answered != 0 || row.Unanswered != 1) {
				t.Fatalf("period miscounted eligible unanswered student: %+v", row)
			}
		}
	}
	// Student-specific selection must happen inside the authorized period query.
	for _, actor := range []string{"teacher", "admin-has-perm"} {
		for _, student := range []string{studentID, secondStudentID, foreignStudentID} {
			rec := doReq(h, http.MethodGet, "/teacher/sessions?schoolId="+schoolID+"&reportDays=30&studentId="+student, actor, "", nil)
			var out struct {
				Period realtime.PeriodReport `json:"period"`
			}
			want := 1
			if student == foreignStudentID {
				want = 0
			}
			if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &out) != nil || len(out.Period.Rows) != want {
				t.Fatalf("individual period filter leaked or missed records actor=%s student=%s code=%d body=%s", actor, student, rec.Code, rec.Body.String())
			}
			if want == 1 && out.Period.Rows[0].StudentID != student {
				t.Fatalf("another student's evidence present: %+v", out.Period.Rows)
			}
		}
	}
	if rec := doReq(h, http.MethodGet, "/teacher/sessions?schoolId="+schoolID+"&reportDays=30&studentId=invalid", "teacher", "", nil); rec.Code != http.StatusBadRequest {
		t.Fatalf("invalid student ID accepted: %d", rec.Code)
	}
	// Use the no-permission director account solely as a separate, explicitly
	// delegated supervisor principal for this request. The same class scope
	// must restrict a filtered lookup even if another school contains history.
	if _, err = pool.Exec(ctx, `INSERT INTO school_memberships(school_id,user_id,role,status) VALUES($1,$2,'supervisor','active');`, schoolID, adminNoPermID); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `INSERT INTO school_supervisor_scopes(school_id,supervisor_user_id,scope_type,class_id,status) VALUES($1,$2,'class',$3,'active')`, schoolID, adminNoPermID, classID); err != nil {
		t.Fatal(err)
	}
	// Another active class in the same school has a real historical record for
	// the selected learner. A class-delegated supervisor must not see it.
	hiddenClassID := newHTTPTestUUID()
	if _, err = pool.Exec(ctx, `INSERT INTO classes(id,school_id,code,name,status) VALUES($1,$2,$3,'فصل غير مخول','active')`, hiddenClassID, schoolID, "HIDDEN-"+hiddenClassID[:8]); err != nil {
		t.Fatal(err)
	}
	var hiddenSessionID string
	if err = pool.QueryRow(ctx, `INSERT INTO classroom_sessions(school_id,class_id,teacher_id,subject_id,status,pin_hash,pin_expires_at,started_at,ended_at)
	VALUES($1,$2,$3,$4,'ended',repeat('b',64),now()-interval '2 days',now()-interval '2 days 1 hour',now()-interval '2 days') RETURNING id::text`, schoolID, hiddenClassID, teacherID, subjectID).Scan(&hiddenSessionID); err != nil {
		t.Fatal(err)
	}
	if _, err = pool.Exec(ctx, `INSERT INTO classroom_report_snapshots(session_id,finalized_at,snapshot)
	VALUES($1,now()-interval '2 days',jsonb_build_object('attendance',jsonb_build_array(jsonb_build_object('studentId',$2::text,'studentName','طالب HTTP','joinedAt',now()-interval '2 days 1 hour')),'questions',jsonb_build_array(jsonb_build_object('ordinal',0,'publishedAt',now()-interval '2 days')),'studentResponses',jsonb_build_array(jsonb_build_object('studentId',$2::text,'ordinal',0,'correct',false))))`, hiddenSessionID, studentID); err != nil {
		t.Fatal(err)
	}
	auth.tokens["supervisor"] = identity.User{ID: adminNoPermID, Roles: []identity.Role{identity.RoleSupervisor}}
	for _, scenario := range []struct {
		scope, student string
		want           int
	}{{schoolID, studentID, 1}, {schoolID, foreignStudentID, 0}, {schoolBID, studentID, 0}} {
		rec := doReq(h, http.MethodGet, "/teacher/sessions?schoolId="+scenario.scope+"&reportDays=60&studentId="+scenario.student, "supervisor", "", nil)
		var out struct {
			Period realtime.PeriodReport `json:"period"`
		}
		if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &out) != nil || len(out.Period.Rows) != scenario.want {
			t.Fatalf("supervisor student selection violated scope: %+v code=%d %s", scenario, rec.Code, rec.Body.String())
		}
	}
	if _, err = pool.Exec(ctx, `UPDATE school_supervisor_scopes SET status='revoked' WHERE school_id=$1 AND supervisor_user_id=$2`, schoolID, adminNoPermID); err != nil {
		t.Fatal(err)
	}
	rec = doReq(h, http.MethodGet, "/teacher/sessions?schoolId="+schoolID+"&reportDays=30&studentId="+studentID, "supervisor", "", nil)
	var revoked struct {
		Period realtime.PeriodReport `json:"period"`
	}
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &revoked) != nil || len(revoked.Period.Rows) != 0 {
		t.Fatalf("revoked supervisor retained individual records: %d %s", rec.Code, rec.Body.String())
	}
	if rec := doReq(h, http.MethodGet, "/teacher/sessions?schoolId="+schoolID+"&reportDays=30", "student", "", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("student period report status %d", rec.Code)
	}
	if rec := doReq(h, http.MethodGet, "/sessions/"+sid+"/polls/active", "teacher", "", nil); rec.Code != http.StatusOK {
		t.Fatalf("expected 200 active poll check after end, got %d", rec.Code)
	} else {
		var active struct {
			Poll any `json:"poll"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &active); err != nil || active.Poll != nil {
			t.Fatalf("expected {\"poll\":null} after FinalizeSession, got %s err=%v", rec.Body.String(), err)
		}
	}
}
