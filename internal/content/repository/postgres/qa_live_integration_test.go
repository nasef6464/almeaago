package postgres

import (
	"context"
	"errors"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	contenthttp "github.com/nasef6464/almeaago/internal/content/transport/http"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

type qaTestSession struct{ user identity.User }

func (s qaTestSession) Authenticate(context.Context, string) (identityapp.Authenticated, error) {
	return identityapp.Authenticated{User: s.user}, nil
}
func (s qaTestSession) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "valid" {
		return identityapp.ErrCSRF
	}
	return nil
}

func TestQALiveSessionsScopeAndIdempotencyPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	for _, stmt := range []string{
		"CREATE TEMP TABLE users (LIKE public.users INCLUDING ALL)",
		"CREATE TEMP TABLE paths (LIKE public.paths INCLUDING ALL)",
		"CREATE TEMP TABLE subjects (LIKE public.subjects INCLUDING ALL)",
		"CREATE TEMP TABLE courses (LIKE public.courses INCLUDING ALL)",
		"CREATE TEMP TABLE lessons (LIKE public.lessons INCLUDING ALL)",
		"CREATE TEMP TABLE classes (LIKE public.classes INCLUDING ALL)",
		"CREATE TEMP TABLE class_memberships (LIKE public.class_memberships INCLUDING ALL)",
		"CREATE TEMP TABLE classroom_sessions (LIKE public.classroom_sessions INCLUDING ALL)",
		"CREATE TEMP TABLE commerce_products (LIKE public.commerce_products INCLUDING ALL)",
		"CREATE TEMP TABLE commerce_packages (LIKE public.commerce_packages INCLUDING ALL)",
		"CREATE TEMP TABLE commerce_package_items (LIKE public.commerce_package_items INCLUDING ALL)",
		"CREATE TEMP TABLE commerce_entitlements (LIKE public.commerce_entitlements INCLUDING ALL)",
		"CREATE TEMP TABLE course_qa_questions (LIKE public.course_qa_questions INCLUDING ALL)",
		"CREATE TEMP TABLE course_qa_replies (LIKE public.course_qa_replies INCLUDING ALL)",
		"CREATE TEMP TABLE audit_logs (LIKE public.audit_logs INCLUDING ALL)",
	} {
		if _, err := db.Exec(ctx, stmt); err != nil {
			t.Fatalf("setup %s: %v", stmt, err)
		}
	}

	const studentID = "00000000-0000-4000-8000-000000000011"
	const teacherID = "00000000-0000-4000-8000-000000000012"
	const visiblePath = "00000000-0000-4000-8000-000000000021"
	const hiddenPath = "00000000-0000-4000-8000-000000000022"
	const subjectID = "00000000-0000-4000-8000-000000000031"
	const courseID = "00000000-0000-4000-8000-000000000041"
	const freeLive = "00000000-0000-4000-8000-000000000051"
	const lockedLive = "00000000-0000-4000-8000-000000000052"
	const classID = "00000000-0000-4000-8000-000000000061"

	for _, sql := range []string{
		`INSERT INTO users(id,email,name,password_hash) VALUES
			('` + studentID + `','s@example.invalid','طالب','h'),
			('` + teacherID + `','t@example.invalid','أ. ماجد','h')`,
		`INSERT INTO paths(id,code,name,status,presentation) VALUES
			('` + visiblePath + `','P-VIS','القدرات','active','{"isVisible":true}'::jsonb),
			('` + hiddenPath + `','P-HID','مخفي','active','{"isVisible":false}'::jsonb)`,
		`INSERT INTO subjects(id,path_id,code,name,status) VALUES ('` + subjectID + `','` + visiblePath + `','S1','الكمي','active')`,
		`INSERT INTO courses(id,path_id,subject_id,title,workflow_status,is_published,is_visible) VALUES
			('` + courseID + `','` + visiblePath + `','` + subjectID + `','دورة جبر','approved',true,true)`,
		`INSERT INTO lessons(id,path_id,subject_id,title,lesson_type,meeting_url,is_locked,assigned_teacher_id,workflow_status,is_visible,duration_seconds) VALUES
			('` + freeLive + `','` + visiblePath + `','` + subjectID + `','بث مجاني','zoom','https://zoom.us/j/111',false,'` + teacherID + `','approved',true,3600),
			('` + lockedLive + `','` + visiblePath + `','` + subjectID + `','بث مقفل','zoom','https://zoom.us/j/secret',true,'` + teacherID + `','approved',true,3600)`,
		`INSERT INTO classes(id,school_id,code,name) VALUES ('` + classID + `','00000000-0000-0000-0000-000000000099','CL1','فصل 1')`,
		`INSERT INTO class_memberships(class_id,user_id,status) VALUES ('` + classID + `','` + studentID + `','active')`,
		`INSERT INTO classroom_sessions(school_id,class_id,subject_id,teacher_id,status,day,pin_hash,pin_expires_at,started_at) VALUES
			('00000000-0000-4000-8000-000000000099','` + classID + `','` + subjectID + `','` + teacherID + `','live','2026-11-25',repeat('a',64),now()+interval '1 hour',now())`,
	} {
		if _, err := db.Exec(ctx, sql); err != nil {
			t.Fatalf("seed (%s): %v", sql, err)
		}
	}

	repo := New(db, nil)
	svc := contentapp.NewService(repo)
	student := identity.User{ID: studentID, Roles: []identity.Role{identity.RoleStudent}}
	teacher := identity.User{ID: teacherID, Roles: []identity.Role{identity.RoleTeacher}}

	// Hidden-path question must not be visible to students.
	if _, err := svc.CreateQAQuestion(ctx, student, "", hiddenPath, "", "", "hidden path", "qa-hidden-03"); !errors.Is(err, content.ErrNotFound) {
		t.Errorf("hidden question should be denied: %v", err)
	}
	hidden, err := svc.CreateQAQuestion(ctx, teacher, "", hiddenPath, "", "عام", "سؤال من مسار مخفي", "qa-req-hidden-01")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := svc.CreateQAReply(ctx, teacher, hidden.ID, "staff reply", "qa-hidden-01"); err != nil {
		t.Fatal(err)
	}
	if rows, _, err := svc.ListQAReplies(ctx, student, hidden.ID, 1, 100); err != nil || len(rows) != 0 {
		t.Errorf("student read hidden replies: count=%d err=%v", len(rows), err)
	}
	if _, err := svc.CreateQAReply(ctx, student, hidden.ID, "student reply", "qa-hidden-02"); !errors.Is(err, content.ErrNotFound) {
		t.Errorf("hidden reply should be denied: %v", err)
	}
	if rows, _, err := svc.ListQAReplies(ctx, teacher, hidden.ID, 1, 100); err != nil || len(rows) != 1 {
		t.Errorf("staff should see exactly one reply: count=%d err=%v", len(rows), err)
	}
	q1, err := svc.CreateQAQuestion(ctx, student, courseID, visiblePath, subjectID, "الكمي", "كيف أحل المعادلات التربيعية؟", "qa-req-vis-001")
	if err != nil {
		t.Fatal(err)
	}
	// Duplicate requestId must be idempotent.
	q1Dup, err := svc.CreateQAQuestion(ctx, student, courseID, visiblePath, subjectID, "الكمي", "كيف أحل المعادلات التربيعية؟", "qa-req-vis-001")
	if err != nil || q1Dup.ID != q1.ID {
		t.Fatalf("QA question idempotency failed: %+v vs %+v err=%v", q1Dup, q1, err)
	}

	if _, err := svc.CreateQAQuestion(ctx, student, courseID, visiblePath, subjectID, "changed", "new question", "qa-req-vis-001"); !errors.Is(err, content.ErrConflict) {
		t.Errorf("changed question should conflict: %v", err)
	}
	studentFeed, err := svc.ListQAQuestions(ctx, student, "", "all", "", 1, 50)
	if err != nil || len(studentFeed.Items) != 1 || studentFeed.Items[0].ID != q1.ID {
		t.Fatalf("student QA feed must exclude hidden path: %+v err=%v", studentFeed, err)
	}
	if studentFeed.Stats.Total != 1 || studentFeed.Stats.Pending != 1 || studentFeed.Stats.Answered != 0 {
		t.Fatalf("unexpected QA stats before reply: %+v", studentFeed.Stats)
	}

	// Teacher replies & student resolves.
	rep, err := svc.CreateQAReply(ctx, teacher, q1.ID, "استخدم القانون العام", "qa-reply-0001")
	if err != nil || !rep.IsInstructor {
		t.Fatalf("teacher reply failed: %+v err=%v", rep, err)
	}
	if duplicate, err := svc.CreateQAReply(ctx, teacher, q1.ID, rep.Body, "qa-reply-0001"); err != nil || duplicate.ID != rep.ID {
		t.Errorf("reply retry: %v", err)
	}
	if _, err := svc.CreateQAReply(ctx, teacher, q1.ID, "different reply", "qa-reply-0001"); !errors.Is(err, content.ErrConflict) {
		t.Errorf("changed reply should conflict: %v", err)
	}
	// Exercise the HTTP boundary against the same isolated data. Only the
	// authenticated session is supplied by the test.
	t.Run("HTTP reply visibility and retries", func(t *testing.T) {
		for _, tc := range []struct {
			actor                      identity.User
			method, id, token, payload string
			status                     int
			contains                   string
		}{
			{student, "GET", hidden.ID, "", "", 200, `"items":[]`},
			{teacher, "GET", hidden.ID, "", "", 200, "staff reply"},
			{student, "POST", hidden.ID, "valid", `{"body":"reply","requestId":"student-reply-01"}`, 404, ""},
			{student, "POST", q1.ID, "", `{"body":"reply","requestId":"student-reply-02"}`, 403, ""},
			{student, "POST", q1.ID, "valid", `{"body":"reply","requestId":"student-reply-02"} {}`, 400, ""},
			{teacher, "POST", q1.ID, "valid", `{"body":"changed","requestId":"qa-reply-0001"}`, 409, ""},
			{teacher, "POST", q1.ID, "valid", `{"body":"استخدم القانون العام","requestId":"qa-reply-0001"}`, 201, rep.ID},
		} {
			req := httptest.NewRequest(tc.method, "/qa/"+tc.id+"/replies", strings.NewReader(tc.payload))
			req.Header.Set("X-CSRF-Token", tc.token)
			w := httptest.NewRecorder()
			contenthttp.NewLearningSpaces(svc, qaTestSession{user: tc.actor}).ServeHTTP(w, req)
			if w.Code != tc.status || !strings.Contains(w.Body.String(), tc.contains) || w.Header().Get("Cache-Control") != "private, no-store" {
				t.Errorf("%s want %d got %d: %s", tc.method, tc.status, w.Code, w.Body.String())
			}
		}
	})
	if err := svc.ResolveQAQuestion(ctx, student, q1.ID); err == nil {
		t.Fatalf("student must not be able to resolve QA question directly")
	}
	if err := svc.ResolveQAQuestion(ctx, teacher, q1.ID); err != nil {
		t.Fatalf("resolve failed: %v", err)
	}
	if rows, _, err := svc.ListQAReplies(ctx, student, q1.ID, 1, 100); err != nil || len(rows) != 1 || rows[0].ID != rep.ID {
		t.Errorf("visible reply missing: %v", err)
	}
	if _, err := db.Exec(ctx, "UPDATE courses SET is_visible=false WHERE id=$1", courseID); err != nil {
		t.Fatal(err)
	}
	if rows, _, err := svc.ListQAReplies(ctx, student, q1.ID, 1, 100); err != nil || len(rows) != 0 {
		t.Errorf("hidden course replies: %v", err)
	}
	if _, err := svc.CreateQAReply(ctx, student, q1.ID, "new reply", "qa-course-hidden"); !errors.Is(err, content.ErrNotFound) {
		t.Errorf("reply after hiding course: %v", err)
	}
	if _, err := db.Exec(ctx, "UPDATE courses SET is_visible=true WHERE id=$1", courseID); err != nil {
		t.Fatal(err)
	}
	afterReply, err := svc.ListQAQuestions(ctx, student, courseID, "answered", "القانون", 1, 50)
	if err != nil || len(afterReply.Items) != 1 || !afterReply.Items[0].HasAnswer || !afterReply.Items[0].IsResolved {
		t.Fatalf("after reply/resolve feed unexpected: %+v err=%v", afterReply, err)
	}

	// Stats must count the whole matching set, not the truncated page, and
	// keep both buckets while the pending filter is selected.
	for _, req := range []string{"qa-req-vis-002", "qa-req-vis-003"} {
		if _, err := svc.CreateQAQuestion(ctx, student, courseID, visiblePath, subjectID, "الكمي", "سؤال إضافي "+req, req); err != nil {
			t.Fatal(err)
		}
	}
	pendingPage, err := svc.ListQAQuestions(ctx, student, courseID, "pending", "", 1, 1)
	if err != nil || len(pendingPage.Items) != 1 {
		t.Fatalf("pending page unexpected: %+v err=%v", pendingPage, err)
	}
	if pendingPage.Stats.Total != 3 || pendingPage.Stats.Answered != 1 || pendingPage.Stats.Pending != 2 {
		t.Fatalf("QA stats must exceed the page limit: %+v", pendingPage.Stats)
	}
	if !pendingPage.HasMore || pendingPage.Page != 1 || pendingPage.Limit != 1 {
		t.Fatalf("QA first page must report hasMore exactly: %+v", pendingPage)
	}
	pendingSecond, err := svc.ListQAQuestions(ctx, student, courseID, "pending", "", 2, 1)
	if err != nil || len(pendingSecond.Items) != 1 || pendingSecond.HasMore || pendingSecond.Items[0].ID == pendingPage.Items[0].ID {
		t.Fatalf("QA second page must be the remaining row without hasMore: %+v err=%v", pendingSecond, err)
	}
	if _, err := svc.CreateQAReply(ctx, teacher, q1.ID, "رد ثانٍ", "qa-reply-0002"); err != nil {
		t.Fatal(err)
	}
	replyPage, replyHasMore, err := svc.ListQAReplies(ctx, student, q1.ID, 1, 1)
	if err != nil || len(replyPage) != 1 || !replyHasMore {
		t.Fatalf("QA replies first page must report hasMore: %d %v %v", len(replyPage), replyHasMore, err)
	}
	replySecond, replyHasMore, err := svc.ListQAReplies(ctx, student, q1.ID, 2, 1)
	if err != nil || len(replySecond) != 1 || replyHasMore || replySecond[0].ID == replyPage[0].ID {
		t.Fatalf("QA replies second page unexpected: %+v %v %v", replySecond, replyHasMore, err)
	}

	// Live sessions: locked meeting URL must be redacted for unenrolled student, visible for free/teacher.
	liveFeed, err := svc.ListLearnerLiveSessions(ctx, student)
	if err != nil || len(liveFeed.Lessons) != 2 || len(liveFeed.ClassroomSessions) != 1 {
		t.Fatalf("live sessions feed unexpected: %+v err=%v", liveFeed, err)
	}
	for _, lesson := range liveFeed.Lessons {
		if lesson.ID == lockedLive && (!lesson.IsLocked || lesson.MeetingURL != "") {
			t.Fatalf("locked live lesson leaked meeting URL: %+v", lesson)
		}
		if lesson.ID == freeLive && (lesson.IsLocked || lesson.MeetingURL == "") {
			t.Fatalf("free live lesson missing meeting URL: %+v", lesson)
		}
	}
}
