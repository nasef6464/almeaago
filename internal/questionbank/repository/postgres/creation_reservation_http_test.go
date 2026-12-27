package postgres

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	mediaapp "github.com/nasef6464/almeaago/internal/media/application"
	media "github.com/nasef6464/almeaago/internal/media/domain"
	mediarepo "github.com/nasef6464/almeaago/internal/media/repository/postgres"
	mediahttp "github.com/nasef6464/almeaago/internal/media/transport/http"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	questionhttp "github.com/nasef6464/almeaago/internal/questionbank/transport/http"
)

type creationHTTPAuth struct{}

func (creationHTTPAuth) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	switch token {
	case "admin":
		return identityapp.Authenticated{User: identity.User{ID: "00000000-0000-0000-0000-000000000001", Roles: []identity.Role{identity.RoleAdmin}}}, nil
	case "other":
		return identityapp.Authenticated{User: identity.User{ID: "00000000-0000-0000-0000-000000000005", Roles: []identity.Role{identity.RoleAdmin}}}, nil
	case "student":
		return identityapp.Authenticated{User: identity.User{ID: "00000000-0000-0000-0000-000000000006", Roles: []identity.Role{identity.RoleStudent}}}, nil
	}
	return identityapp.Authenticated{}, errors.New("test auth")
}
func (creationHTTPAuth) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if token != "valid" {
		return errors.New("test csrf")
	}
	return nil
}

type creationPrivateStorage struct{ objects map[string][]byte }

func (*creationPrivateStorage) Available() bool { return true }
func (*creationPrivateStorage) PresignPut(string, string, string, time.Duration) (media.UploadTarget, error) {
	return media.UploadTarget{}, media.ErrUnavailable
}
func (*creationPrivateStorage) Head(context.Context, string) (media.ObjectInfo, error) {
	return media.ObjectInfo{}, media.ErrUnavailable
}
func (*creationPrivateStorage) PublicURL(string) string { return "" }
func (s *creationPrivateStorage) PutDraftFigureOnce(_ context.Context, key string, b []byte) error {
	if _, ok := s.objects[key]; ok {
		return media.ErrConflict
	}
	s.objects[key] = append([]byte(nil), b...)
	return nil
}
func (s *creationPrivateStorage) ReadDraftFigure(_ context.Context, key string, _ int64) ([]byte, error) {
	b, ok := s.objects[key]
	if !ok {
		return nil, media.ErrNotFound
	}
	return b, nil
}

func TestPrivateInitialQuestionHTTPPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	if _, err := db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash) VALUES ('00000000-0000-0000-0000-000000000001','a@example.invalid','A','test'),('00000000-0000-0000-0000-000000000005','b@example.invalid','B','test'),('00000000-0000-0000-0000-000000000006','s@example.invalid','S','test');
 INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000002','P','Path');
 INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','S','Subject');
 INSERT INTO skills(id,subject_id,code,name,kind) VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','K','Skill','main');`); err != nil {
		t.Fatal(err)
	}
	repo := New(db, sectionAudit{})
	mr := mediarepo.New(db, sectionAudit{})
	m := mediahttp.New(mediaapp.NewService(mr, &creationPrivateStorage{objects: map[string][]byte{}}, 1024, time.Minute), creationHTTPAuth{})
	q := questionhttp.New(questionapp.NewService(repo), creationHTTPAuth{})
	call := func(h http.Handler, method, path, actor, csrf, mime, digest string, body []byte, want int) *httptest.ResponseRecorder {
		t.Helper()
		req := httptest.NewRequest(method, path, bytes.NewReader(body)).WithContext(ctx)
		if actor != "" {
			req.AddCookie(&http.Cookie{Name: "almeaa_access_token", Value: actor})
		}
		req.Header.Set("Content-Type", mime)
		req.Header.Set("X-CSRF-Token", csrf)
		req.Header.Set("X-Content-SHA256", digest)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s %s %s want %d got %d: %s", actor, method, path, want, w.Code, w.Body.String())
		}
		return w
	}
	jsonCall := func(h http.Handler, method, path, actor string, input any, want int) *httptest.ResponseRecorder {
		b, _ := json.Marshal(input)
		return call(h, method, path, actor, "valid", "application/json", "", b, want)
	}
	reserve := map[string]string{"questionCode": "HTTP-PRIVATE-INITIAL"}
	jsonCall(q, "POST", "/create-reservations", "student", reserve, 403)
	call(q, "POST", "/create-reservations", "admin", "wrong", "application/json", "", []byte(`{"questionCode":"HTTP-PRIVATE-INITIAL"}`), 403)
	rr := jsonCall(q, "POST", "/create-reservations", "admin", reserve, 201)
	var response struct {
		Reservation question.CreationReservation `json:"reservation"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &response); err != nil || response.Reservation.ID == "" {
		t.Fatal("reservation", err)
	}
	id := response.Reservation.ID
	data, _ := base64.StdEncoding.DecodeString("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA")
	digest := fmt.Sprintf("%x", sha256.Sum256(data))
	call(m, "PUT", "/question-figures/"+id+"/1", "other", "valid", "image/webp", digest, data, 404)
	call(m, "PUT", "/question-figures/"+id+"/1", "student", "valid", "image/webp", digest, data, 403)
	upload := call(m, "PUT", "/question-figures/"+id+"/1", "admin", "valid", "image/webp", digest, data, 200)
	var a struct {
		Asset struct {
			ID string `json:"id"`
		} `json:"asset"`
	}
	if err := json.Unmarshal(upload.Body.Bytes(), &a); err != nil || a.Asset.ID == "" {
		t.Fatal("asset", err)
	}
	url := "/question-figures/" + a.Asset.ID
	call(m, "GET", url, "", "", "", "", nil, 404)
	call(m, "GET", url, "other", "", "", "", nil, 404)
	call(m, "GET", url, "admin", "", "", "", nil, 200)
	index := 0
	input := questionapp.CreateInput{QuestionCode: reserve["questionCode"], CreationReservationID: id, OwnerType: question.OwnerPlatform, Version: questionapp.VersionInput{PathID: "00000000-0000-0000-0000-000000000002", SubjectID: "00000000-0000-0000-0000-000000000003", QuestionType: question.QuestionMCQ, TextContent: "stem", CorrectOptionIndex: &index, Options: []questionapp.OptionInput{{AssetID: a.Asset.ID}, {Text: "other"}}, SkillLinks: []questionapp.SkillLinkInput{{SkillID: "00000000-0000-0000-0000-000000000004", RelationType: question.RelationMain}}}}
	jsonCall(q, "POST", "/", "other", input, 409)
	jsonCall(q, "POST", "/", "admin", input, 201)
	jsonCall(q, "POST", "/", "admin", input, 409)
	call(m, "GET", url, "student", "", "", "", nil, 404)
	call(m, "GET", url, "other", "", "", "", nil, 200)
	jsonCall(q, "PATCH", "/"+id+"/workflow", "admin", map[string]any{"expectedCurrentVersion": 1, "status": "pending_review", "reviewerNotes": "test"}, 200)
	call(m, "GET", url, "", "", "", "", nil, 404)
	jsonCall(q, "PATCH", "/"+id+"/workflow", "admin", map[string]any{"expectedCurrentVersion": 1, "status": "approved", "reviewerNotes": "test"}, 200)
	w := call(m, "GET", url, "", "", "", "", nil, 200)
	if !bytes.Equal(w.Body.Bytes(), data) {
		t.Fatal("released bytes differ")
	}
}

// Real migrated PostgreSQL and HTTP question handler; synthetic auth fixture.
// Old JSONB text is inserted directly to model a historical question.
func TestLegacyTextAIContextRepairHTTPPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	if _, err := db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash) VALUES ('00000000-0000-0000-0000-000000000001','legacy@example.invalid','Legacy','test');
 INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000002','P','Path');
 INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','S','Subject');
 INSERT INTO skills(id,subject_id,code,name,kind) VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','K','Skill','main');`); err != nil {
		t.Fatal(err)
	}
	repo := New(db, sectionAudit{})
	handler := questionhttp.New(questionapp.NewService(repo), creationHTTPAuth{})
	call := func(method, path, actor string, body any, want int) *httptest.ResponseRecorder {
		t.Helper()
		raw, _ := json.Marshal(body)
		req := httptest.NewRequest(method, path, bytes.NewReader(raw)).WithContext(ctx)
		req.AddCookie(&http.Cookie{Name: "almeaa_access_token", Value: actor})
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-CSRF-Token", "valid")
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s %s status=%d want=%d body=%s", method, path, w.Code, want, w.Body.String())
		}
		return w
	}
	index := 0
	input := questionapp.VersionInput{PathID: "00000000-0000-0000-0000-000000000002", SubjectID: "00000000-0000-0000-0000-000000000003", QuestionType: question.QuestionMCQ, TextContent: "stem", CorrectOptionIndex: &index, Options: []questionapp.OptionInput{{Text: "yes"}, {Text: "no"}}, SkillLinks: []questionapp.SkillLinkInput{{SkillID: "00000000-0000-0000-0000-000000000004", RelationType: question.RelationMain}}}
	created := call("POST", "/", "admin", questionapp.CreateInput{QuestionCode: "LEGACY-CONTEXT-HTTP", OwnerType: question.OwnerPlatform, Version: input}, 201)
	var result struct {
		Question struct {
			ID string `json:"id"`
		} `json:"question"`
	}
	if err := json.Unmarshal(created.Body.Bytes(), &result); err != nil || result.Question.ID == "" {
		t.Fatal("create response", err)
	}
	id := result.Question.ID
	call("PATCH", "/"+id+"/workflow", "admin", map[string]any{"expectedCurrentVersion": 1, "status": "pending_review", "reviewerNotes": "test"}, 200)
	call("PATCH", "/"+id+"/workflow", "admin", map[string]any{"expectedCurrentVersion": 1, "status": "approved", "reviewerNotes": "test"}, 200)
	const legacy = "  سياق نصي قديم لرسم السؤال PRIVATE_SENTINEL  "
	if _, err := db.Exec(ctx, "UPDATE question_versions SET ai_context=to_jsonb($2::text) WHERE question_id=$1::uuid AND version=1", id, legacy); err != nil {
		t.Fatal(err)
	}
	denied := call("GET", "/"+id+"/staff", "student", nil, 403)
	learner := call("GET", "/"+id, "student", nil, 200)
	if strings.Contains(denied.Body.String(), "PRIVATE_SENTINEL") || strings.Contains(learner.Body.String(), "PRIVATE_SENTINEL") || strings.Contains(learner.Body.String(), "aiContext") {
		t.Fatal("learner received unclassified historical context")
	}
	before := call("GET", "/"+id+"/staff", "admin", nil, 200)
	var stored struct {
		Question struct {
			Version struct {
				AIContext json.RawMessage `json:"aiContext"`
			} `json:"version"`
		} `json:"question"`
	}
	if err := json.Unmarshal(before.Body.Bytes(), &stored); err != nil {
		t.Fatal(err)
	}
	var read string
	if err := json.Unmarshal(stored.Question.Version.AIContext, &read); err != nil || read != legacy {
		t.Fatalf("staff legacy read %q err=%v", read, err)
	}
	// Explicit staff classification: do not transfer the private portion.
	const approvedText = "  سياق نصي قديم لرسم السؤال  "
	input.AIContext, _ = json.Marshal(map[string]string{"readableText": approvedText})
	call("POST", "/"+id+"/versions", "admin", map[string]any{"expectedCurrentVersion": 1, "version": input}, 200)
	var oldType, newType, oldText, newText string
	if err := db.QueryRow(ctx, `SELECT jsonb_typeof(a.ai_context), a.ai_context#>>'{}',jsonb_typeof(b.ai_context),b.ai_context->>'readableText' FROM question_versions a JOIN question_versions b ON b.question_id=a.question_id AND b.version=2 WHERE a.question_id=$1::uuid AND a.version=1`, id).Scan(&oldType, &oldText, &newType, &newText); err != nil {
		t.Fatal(err)
	}
	if oldType != "string" || newType != "object" || oldText != legacy || newText != approvedText {
		t.Fatalf("repair did not preserve immutable prior text: %s %q %s %q", oldType, oldText, newType, newText)
	}
}
