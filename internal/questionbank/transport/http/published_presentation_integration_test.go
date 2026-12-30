package questionhttp

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	identitypg "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	identityhttp "github.com/nasef6464/almeaago/internal/identity/transport/http"
	operationspg "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	"github.com/nasef6464/almeaago/internal/platform/security"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	questionpg "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
	questionformula "github.com/nasef6464/almeaago/internal/questionbank/validation/formula"
)

func TestPublishedLearnerPresentationHTTPPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("isolated PostgreSQL required")
	}
	parsed, err := url.Parse(dsn)
	if err != nil || parsed.Hostname() != "127.0.0.1" || parsed.Port() == "" || strings.Contains(strings.ToLower(parsed.Path), "prod") {
		t.Fatal("disposable loopback PostgreSQL required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()
	schema := fmt.Sprintf("published_presentation_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, e := root.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE"); e != nil {
			t.Errorf("cleanup: %v", e)
		}
	}()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConnConfig.RuntimeParams["search_path"] = schema + ",public"
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	files, err := filepath.Glob("../../../../migrations/*.up.sql")
	if err != nil || len(files) == 0 {
		t.Fatalf("migrations: %v", err)
	}
	sort.Strings(files)
	for _, file := range files {
		data, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(data)); e != nil {
			t.Fatalf("migration %s: %v", filepath.Base(file), e)
		}
	}
	users := identitypg.New(db)
	password := rand.Text() + "Aa9!"
	hash, err := security.HashPassword(password)
	if err != nil {
		t.Fatal(err)
	}
	admin, err := users.CreateUser(ctx, "Published fixture admin", "published-admin@example.invalid", hash, identity.RoleAdmin)
	if err != nil {
		t.Fatal(err)
	}
	for _, person := range []struct {
		email string
		role  identity.Role
	}{{"published-student@example.invalid", identity.RoleStudent}, {"published-teacher@example.invalid", identity.RoleTeacher}} {
		if _, e := users.CreateUser(ctx, "Published fixture learner", person.email, hash, person.role); e != nil {
			t.Fatal(e)
		}
	}
	const path = "00000000-0000-4000-8000-000000000001"
	const subject = "00000000-0000-4000-8000-000000000002"
	const skill = "00000000-0000-4000-8000-000000000003"
	for _, statement := range []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO paths(id,code,name) VALUES($1::uuid,'P-TAHSILI','التحصيلي التجريبي')`, []any{path}},
		{`INSERT INTO subjects(id,path_id,code,name) VALUES($1::uuid,$2::uuid,'MATH','الرياضيات')`, []any{subject, path}},
		{`INSERT INTO skills(id,subject_id,code,name,kind) VALUES($1::uuid,$2::uuid,'SK','مهارة تجريبية','main')`, []any{skill, subject}},
	} {
		if _, err = db.Exec(ctx, statement.sql, statement.args...); err != nil {
			t.Fatal(err)
		}
	}
	// The two source versions have deliberately different explicit presentation,
	// plus private authoring fields which the published detail must not return.
	meta1 := json.RawMessage(`{"private":"PRIVATE-SOURCE-V1","learnerPresentation":{"questionNumber":"١٢","showQuestionNumber":false,"showOptionLabels":true,"showOptionText":false,"optionLabelStyle":"latin","optionLabels":["A","Beta"],"mathDirection":"ltr"}}`)
	meta2 := json.RawMessage(`{"private":"PRIVATE-SOURCE-V2","learnerPresentation":{"questionNumber":"١٣","showQuestionNumber":true,"showOptionLabels":false,"showOptionText":true,"optionLabelStyle":"arabic","optionLabels":["ألف","باء"],"mathDirection":"rtl"}}`)
	repo := questionpg.New(db, operationspg.NewAuditWriter())
	key := 0
	version := func(meta json.RawMessage, text string) question.VersionCommand {
		return question.VersionCommand{PathID: path, SubjectID: subject, QuestionType: question.QuestionMCQ, TextContent: text, CorrectOptionIndex: &key, Explanation: "PRIVATE-EXPLANATION", Hint: "PRIVATE-HINT", SolvingStrategy: "PRIVATE-STRATEGY", SourceMeta: meta, AIContext: json.RawMessage(`{"private":"PRIVATE-AI"}`), VoiceExplanation: json.RawMessage(`{}`), Options: []question.Option{{Index: 0, Text: "الخيار الأول"}, {Index: 1, Text: "الخيار الثاني"}}, SkillLinks: []question.SkillLink{{SkillID: skill, RelationType: question.RelationMain}}}
	}
	v1, v2 := version(meta1, "السؤال المنشور"), version(meta2, "مسودة بديلة")
	row, err := repo.Create(ctx, admin.ID, question.CreateCommand{QuestionCode: "PUBLISHED-TYPED-PREVIEW", OwnerType: question.OwnerPlatform, PathID: path, SubjectID: subject, SkillLinks: v1.SkillLinks, Version: v1})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = repo.SetWorkflow(ctx, admin.ID, row.ID, 1, question.WorkflowDraft, question.WorkflowPendingReview, ""); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.SetWorkflow(ctx, admin.ID, row.ID, 1, question.WorkflowPendingReview, question.WorkflowApproved, ""); err != nil {
		t.Fatal(err)
	}
	auth := identityapp.NewService(users)
	router := chi.NewRouter()
	router.Mount("/api/v1/auth", identityhttp.New(auth, false))
	qService := questionapp.NewService(repo)
	if worker := os.Getenv("FORMULA_WORKER"); worker != "" {
		validator, e := questionformula.NewApprovalValidator(worker, 2*time.Second)
		if e != nil {
			t.Fatal(e)
		}
		qService.WithApprovalMathValidator(validator)
	}
	router.Mount("/api/v1/questions", New(qService, auth))
	server := httptest.NewServer(router)
	defer server.Close()
	login := func(email string) *http.Client {
		t.Helper()
		jar, e := cookiejar.New(nil)
		if e != nil {
			t.Fatal(e)
		}
		client := &http.Client{Jar: jar, Timeout: 5 * time.Second}
		payload, _ := json.Marshal(map[string]string{"email": email, "password": password})
		r, e := client.Post(server.URL+"/api/v1/auth/login", "application/json", bytes.NewReader(payload))
		if e != nil {
			t.Fatal(e)
		}
		defer r.Body.Close()
		if r.StatusCode != 200 {
			t.Fatalf("synthetic login denied (%d)", r.StatusCode)
		}
		return client
	}
	staff := login("published-admin@example.invalid")
	staffResponse, err := staff.Get(server.URL + "/api/v1/questions/" + row.ID + "/staff")
	if err != nil {
		t.Fatal(err)
	}
	var staffPayload struct {
		Question map[string]any `json:"question"`
	}
	decodeErr := json.NewDecoder(staffResponse.Body).Decode(&staffPayload)
	staffResponse.Body.Close()
	if staffResponse.StatusCode != http.StatusOK || decodeErr != nil || staffPayload.Question["pathCode"] != "P-TAHSILI" {
		t.Fatalf("staff detail missing authoritative path code: status=%d err=%v code=%v", staffResponse.StatusCode, decodeErr, staffPayload.Question["pathCode"])
	}
	student := login("published-student@example.invalid")
	teacher := login("published-teacher@example.invalid")
	check := func(client *http.Client, wantVersion int, meta json.RawMessage, text string) {
		t.Helper()
		response, e := client.Get(server.URL + "/api/v1/questions/" + row.ID)
		if e != nil {
			t.Fatal(e)
		}
		defer response.Body.Close()
		if response.StatusCode != 200 {
			t.Fatalf("approved preview status=%d", response.StatusCode)
		}
		var body struct {
			Question map[string]json.RawMessage `json:"question"`
		}
		if e = json.NewDecoder(response.Body).Decode(&body); e != nil {
			t.Fatal(e)
		}
		for _, field := range []string{"sourceMeta", "aiContext", "correctOptionIndex", "explanation", "hint", "solvingStrategy", "voiceExplanation", "reviewerNotes"} {
			if _, ok := body.Question[field]; ok {
				t.Fatalf("private field leaked: %s", field)
			}
		}
		raw, _ := json.Marshal(body)
		if bytes.Contains(raw, []byte("PRIVATE-")) {
			t.Fatal("private context leaked")
		}
		var v int
		var actualText string
		if e = json.Unmarshal(body.Question["version"], &v); e != nil || v != wantVersion {
			t.Fatalf("published version=%d want=%d", v, wantVersion)
		}
		if e = json.Unmarshal(body.Question["text"], &actualText); e != nil || actualText != text {
			t.Fatalf("published text=%q want=%q", actualText, text)
		}
		want, e := question.ParseLearnerPresentation(meta)
		if e != nil {
			t.Fatal(e)
		}
		var got *question.LearnerPresentation
		if e = json.Unmarshal(body.Question["learnerPresentation"], &got); e != nil || !reflect.DeepEqual(got, want) {
			t.Fatalf("RED published detail lost typed learnerPresentation: got=%+v expected=%+v err=%v", got, want, e)
		}
	}
	for _, client := range []*http.Client{student, teacher} {
		r, e := client.Get(server.URL + "/api/v1/questions/" + row.ID + "/staff")
		if e != nil {
			t.Fatal(e)
		}
		r.Body.Close()
		if r.StatusCode != http.StatusForbidden {
			t.Fatalf("staff detail unexpectedly visible: %d", r.StatusCode)
		}
		check(client, 1, meta1, v1.TextContent)
	}
	if _, err = repo.AppendVersion(ctx, admin.ID, row.ID, 1, true, v2); err != nil {
		t.Fatal(err)
	}
	check(student, 1, meta1, v1.TextContent)
	check(teacher, 1, meta1, v1.TextContent)
	if _, err = repo.SetWorkflow(ctx, admin.ID, row.ID, 2, question.WorkflowPendingReview, question.WorkflowApproved, ""); err != nil {
		t.Fatal(err)
	}
	check(student, 2, meta2, v2.TextContent)
	check(teacher, 2, meta2, v2.TextContent)
	if os.Getenv("FORMULA_WORKER") != "" {
		t.Run("actual_worker_rejects_direct_invalid_approval_and_publishes_corrected_revision", func(t *testing.T) {
			bad := version(meta2, `$\frac{1}$`)
			if _, e := repo.AppendVersion(ctx, admin.ID, row.ID, 2, true, bad); e != nil {
				t.Fatal(e)
			}
			csrfResponse, e := staff.Get(server.URL + "/api/v1/auth/csrf")
			if e != nil {
				t.Fatal(e)
			}
			var csrf struct {
				Token string `json:"csrfToken"`
			}
			if e = json.NewDecoder(csrfResponse.Body).Decode(&csrf); e != nil || csrf.Token == "" {
				t.Fatal("CSRF unavailable", e)
			}
			csrfResponse.Body.Close()
			approve := func(rev int, want int) {
				data, _ := json.Marshal(map[string]any{"expectedCurrentVersion": rev, "status": "approved", "reviewerNotes": ""})
				req, e := http.NewRequest(http.MethodPatch, server.URL+"/api/v1/questions/"+row.ID+"/workflow", bytes.NewReader(data))
				if e != nil {
					t.Fatal(e)
				}
				req.Header.Set("Content-Type", "application/json")
				req.Header.Set("X-CSRF-Token", csrf.Token)
				res, e := staff.Do(req)
				if e != nil {
					t.Fatal(e)
				}
				defer res.Body.Close()
				if res.StatusCode != want {
					var body any
					_ = json.NewDecoder(res.Body).Decode(&body)
					t.Fatalf("direct approval status %d want %d: %v", res.StatusCode, want, body)
				}
			}
			approve(3, http.StatusUnprocessableEntity)
			check(student, 2, meta2, v2.TextContent)
			goodMeta := json.RawMessage(`{"learnerPresentation":{"mathDirection":"ltr","numericStyle":"western","optionLabelStyle":"latin"}}`)
			good := version(goodMeta, `$\frac{1}{2}+\sqrt{9}$`)
			if _, e := repo.AppendVersion(ctx, admin.ID, row.ID, 3, true, good); e != nil {
				t.Fatal(e)
			}
			approve(4, http.StatusOK)
			check(student, 4, goodMeta, good.TextContent)
		})
	}
	t.Log("published learner detail HTTP: actual student/teacher login, safe typed explicit A/B and Arabic/RTL from pinned revision, pending draft hidden, private authoring fields absent")
}
