package questionhttp_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	contentpg "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	mediaapp "github.com/nasef6464/almeaago/internal/media/application"
	mediadomain "github.com/nasef6464/almeaago/internal/media/domain"
	mediapg "github.com/nasef6464/almeaago/internal/media/repository/postgres"
	mediahttp "github.com/nasef6464/almeaago/internal/media/transport/http"
	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	questionpg "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
	questionhttp "github.com/nasef6464/almeaago/internal/questionbank/transport/http"
)

type roleAuthStub struct{}

func (roleAuthStub) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	if token == "teacher-token" {
		return identityapp.Authenticated{User: identity.User{ID: "10000000-0000-4000-8000-000000000003", Roles: []identity.Role{identity.RoleTeacher}}}, nil
	}
	if token == "student-token" {
		return identityapp.Authenticated{
			User: identity.User{
				ID:    "10000000-0000-4000-8000-000000000002",
				Email: "student@test.local",
				Roles: []identity.Role{identity.RoleStudent},
			},
		}, nil
	}
	return identityapp.Authenticated{
		User: identity.User{
			ID:    "10000000-0000-4000-8000-000000000001",
			Email: "admin@test.local",
			Roles: []identity.Role{identity.RoleAdmin},
		},
	}, nil
}

func (roleAuthStub) VerifyCSRF(identityapp.Authenticated, string) error { return nil }

type localObjectStoreStub struct {
	server  *httptest.Server
	mu      sync.Mutex
	objects map[string][]byte
	mimes   map[string]string
}

func newLocalObjectStoreStub() *localObjectStoreStub {
	s := &localObjectStoreStub{
		objects: map[string][]byte{},
		mimes:   map[string]string{},
	}
	s.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := r.URL.Path[1:]
		switch r.Method {
		case http.MethodPut:
			body, err := io.ReadAll(r.Body)
			if err != nil {
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			s.mu.Lock()
			s.objects[key] = body
			s.mimes[key] = r.Header.Get("Content-Type")
			s.mu.Unlock()
			w.WriteHeader(http.StatusOK)
		case http.MethodHead, http.MethodGet:
			s.mu.Lock()
			data, ok := s.objects[key]
			mime := s.mimes[key]
			s.mu.Unlock()
			if !ok {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			w.Header().Set("Content-Type", mime)
			w.Header().Set("Content-Length", fmt.Sprintf("%d", len(data)))
			w.WriteHeader(http.StatusOK)
			if r.Method == http.MethodGet {
				_, _ = w.Write(data)
			}
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	}))
	return s
}

func (s *localObjectStoreStub) Available() bool { return true }

func (s *localObjectStoreStub) PresignPut(objectKey, mimeType, _ string, _ time.Duration) (mediadomain.UploadTarget, error) {
	return mediadomain.UploadTarget{
		URL:     s.server.URL + "/" + objectKey,
		Method:  http.MethodPut,
		Headers: map[string]string{"Content-Type": mimeType},
	}, nil
}

func (s *localObjectStoreStub) Head(_ context.Context, objectKey string) (mediadomain.ObjectInfo, error) {
	s.mu.Lock()
	data, ok := s.objects[objectKey]
	mime := s.mimes[objectKey]
	s.mu.Unlock()
	if !ok {
		return mediadomain.ObjectInfo{}, mediadomain.ErrNotFound
	}
	sum := sha256.Sum256(data)
	return mediadomain.ObjectInfo{
		Exists:    true,
		MimeType:  mime,
		SizeBytes: int64(len(data)),
		SHA256:    hex.EncodeToString(sum[:]),
	}, nil
}

// Quarantine capability: presigned PUTs land in the same in-memory map
// under their quarantine key; completion streams them back, stages the
// verified bytes, and promotes the staged copy to the final key.
func (s *localObjectStoreStub) PresignQuarantinePut(objectKey, mimeType, _ string, _ int64, _ time.Duration) (mediadomain.UploadTarget, error) {
	return mediadomain.UploadTarget{
		URL:     s.server.URL + "/" + objectKey,
		Method:  http.MethodPut,
		Headers: map[string]string{"Content-Type": mimeType},
	}, nil
}

func (s *localObjectStoreStub) OpenQuarantineObject(_ context.Context, objectKey string) (io.ReadCloser, mediadomain.ObjectInfo, error) {
	s.mu.Lock()
	data, ok := s.objects[objectKey]
	mime := s.mimes[objectKey]
	s.mu.Unlock()
	if !ok {
		return nil, mediadomain.ObjectInfo{}, mediadomain.ErrNotFound
	}
	sum := sha256.Sum256(data)
	return io.NopCloser(bytes.NewReader(data)), mediadomain.ObjectInfo{
		Exists: true, MimeType: mime, SizeBytes: int64(len(data)), SHA256: hex.EncodeToString(sum[:]),
	}, nil
}

type localStagedWriter struct {
	store *localObjectStoreStub
	key   string
	mime  string
	buf   bytes.Buffer
}

func (w *localStagedWriter) Write(p []byte) (int, error) { return w.buf.Write(p) }
func (w *localStagedWriter) Commit() error {
	w.store.mu.Lock()
	defer w.store.mu.Unlock()
	w.store.objects[w.key] = append([]byte{}, w.buf.Bytes()...)
	w.store.mimes[w.key] = w.mime
	return nil
}
func (w *localStagedWriter) Abort() error { w.buf.Reset(); return nil }

func (s *localObjectStoreStub) BeginStagedObject(_ context.Context, stagedKey, mimeType, _ string, _ int64) (mediadomain.StagedObjectWriter, error) {
	return &localStagedWriter{store: s, key: stagedKey, mime: mimeType}, nil
}

func (s *localObjectStoreStub) PromoteStagedObject(_ context.Context, stagedKey, finalKey, mimeType, _ string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	data, ok := s.objects[stagedKey]
	if !ok {
		return mediadomain.ErrNotFound
	}
	s.objects[finalKey] = data
	s.mimes[finalKey] = mimeType
	return nil
}

func (s *localObjectStoreStub) DeleteQuarantineObject(_ context.Context, objectKey string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.objects, objectKey)
	delete(s.mimes, objectKey)
	return nil
}

func (s *localObjectStoreStub) DeleteStagedObject(ctx context.Context, objectKey string) error {
	return s.DeleteQuarantineObject(ctx, objectKey)
}

func (s *localObjectStoreStub) PublicURL(objectKey string) string {
	if len(objectKey) >= 17 && objectKey[:17] == "question-sources/" || len(objectKey) >= 18 && objectKey[:18] == "library/documents/" {
		return ""
	}
	return s.server.URL + "/" + objectKey
}

func TestImportHTTPMediaEndToEndPostgres(t *testing.T) {
	dsn := os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL")
	if dsn == "" {
		dsn = os.Getenv("DATABASE_URL")
	}
	if dsn == "" {
		t.Skip("requires isolated PostgreSQL")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	root, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer root.Close()

	schema := fmt.Sprintf("import_http_test_%d", time.Now().UnixNano())
	quoted := pgx.Identifier{schema}.Sanitize()
	if _, err = root.Exec(ctx, "CREATE SCHEMA "+quoted); err != nil {
		t.Fatal(err)
	}
	defer root.Exec(context.Background(), "DROP SCHEMA "+quoted+" CASCADE")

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
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range files {
		body, e := os.ReadFile(file)
		if e != nil {
			t.Fatal(e)
		}
		if _, e = db.Exec(ctx, string(body)); e != nil {
			t.Fatalf("%s: %v", file, e)
		}
	}

	const (
		adminID   = "10000000-0000-4000-8000-000000000001"
		studentID = "10000000-0000-4000-8000-000000000002"
		pathID    = "20000000-0000-4000-8000-000000000001"
		subjectID = "20000000-0000-4000-8000-000000000002"
		skillID   = "20000000-0000-4000-8000-000000000003"
	)
	if _, err = db.Exec(ctx, `INSERT INTO users (id, email, name, password_hash, status) VALUES ($1, 'admin@test.local', 'Admin', 'h', 'active')`, adminID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO users (id, email, name, password_hash, status) VALUES ($1, 'student@test.local', 'Student', 'h', 'active')`, studentID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO paths (id, code, name) VALUES ($1, 'QDR', 'القدرات')`, pathID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO subjects (id, path_id, code, name) VALUES ($1, $2, 'QNT', 'الكمي')`, subjectID, pathID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO skills (id, subject_id, code, name, kind, status) VALUES ($1, $2, 'SKL-1', 'المهارة 1', 'main', 'active')`, skillID, subjectID); err != nil {
		t.Fatal(err)
	}

	store := newLocalObjectStoreStub()
	defer store.server.Close()

	auditWriter := operationsrepo.NewAuditWriter()
	mRepo := mediapg.New(db, auditWriter)
	mSvc := mediaapp.NewService(mRepo, store, 5*1024*1024, 15*time.Minute)
	qRepo := questionpg.New(db, auditWriter)
	qSvc := questionapp.NewServiceWithAuthorScope(qRepo, contentpg.New(db, auditWriter))
	impSvc := questionapp.NewImportService(qRepo, mSvc, 15*time.Minute)

	router := chi.NewRouter()
	router.Mount("/api/v1/media", mediahttp.New(mSvc, roleAuthStub{}))
	router.Mount("/api/v1/questions", questionhttp.New(qSvc, roleAuthStub{}, questionhttp.Options{Import: impSvc}))

	// 0. Archive original PDF via question_source_page (private asset, publicUrl="")
	srcPageBytes := []byte("%PDF-1.4\n%spec35-t5-pdf\n%%EOF\n")
	srcSum := sha256.Sum256(srcPageBytes)
	srcHash := hex.EncodeToString(srcSum[:])
	srcPresignPayload, _ := json.Marshal(map[string]any{
		"kind":         "question_source_page",
		"questionCode": "SRC-PAGE-BANK01-P004",
		"sha256":       srcHash,
		"mimeType":     "application/pdf",
		"sizeBytes":    len(srcPageBytes),
	})
	srcPresignReq := httptest.NewRequest(http.MethodPost, "/api/v1/media/uploads/presign", bytes.NewReader(srcPresignPayload))
	srcPresignReq.Header.Set("Content-Type", "application/json")
	srcPresignRec := httptest.NewRecorder()
	router.ServeHTTP(srcPresignRec, srcPresignReq)
	if srcPresignRec.Code != http.StatusCreated && srcPresignRec.Code != http.StatusOK {
		t.Fatalf("source presign failed: %d %s", srcPresignRec.Code, srcPresignRec.Body.String())
	}
	var srcPresignOut struct {
		Asset struct {
			ID        string `json:"id"`
			PublicURL string `json:"publicUrl"`
		} `json:"asset"`
		Upload struct {
			URL string `json:"url"`
		} `json:"upload"`
	}
	if err := json.Unmarshal(srcPresignRec.Body.Bytes(), &srcPresignOut); err != nil {
		t.Fatal(err)
	}
	if srcPresignOut.Asset.PublicURL != "" {
		t.Fatalf("expected empty publicUrl for private question_source_page, got %q", srcPresignOut.Asset.PublicURL)
	}
	srcPutReq, _ := http.NewRequest(http.MethodPut, srcPresignOut.Upload.URL, bytes.NewReader(srcPageBytes))
	srcPutReq.Header.Set("Content-Type", "application/pdf")
	srcPutResp, err := http.DefaultClient.Do(srcPutReq)
	if err != nil || srcPutResp.StatusCode != http.StatusOK {
		t.Fatalf("source PUT failed: err=%v resp=%v", err, srcPutResp)
	}
	srcPutResp.Body.Close()
	srcCompRec := httptest.NewRecorder()
	router.ServeHTTP(srcCompRec, httptest.NewRequest(http.MethodPost, "/api/v1/media/uploads/"+srcPresignOut.Asset.ID+"/complete", nil))
	if srcCompRec.Code != http.StatusOK {
		t.Fatalf("source complete failed: %d %s", srcCompRec.Code, srcCompRec.Body.String())
	}

	webpBytes := []byte("RIFF\x18\x00\x00\x00WEBPVP8 \x0c\x00\x00\x00\x30\x01\x00\x9d\x01\x2a\x01\x00\x01\x00\x00\x00")
	sum := sha256.Sum256(webpBytes)
	imgHash := hex.EncodeToString(sum[:])

	// 1. Presign upload
	presignPayload, _ := json.Marshal(map[string]any{
		"kind":         "question_import_image",
		"questionCode": "QDR-QNT-BANK01-P004-Q07",
		"sha256":       imgHash,
		"mimeType":     "image/webp",
		"sizeBytes":    len(webpBytes),
	})
	presignReq := httptest.NewRequest(http.MethodPost, "/api/v1/media/uploads/presign", bytes.NewReader(presignPayload))
	presignReq.Header.Set("Content-Type", "application/json")
	presignRec := httptest.NewRecorder()
	router.ServeHTTP(presignRec, presignReq)
	if presignRec.Code != http.StatusCreated && presignRec.Code != http.StatusOK {
		t.Fatalf("presign failed: %d %s", presignRec.Code, presignRec.Body.String())
	}
	var presignOut struct {
		Asset struct {
			ID string `json:"id"`
		} `json:"asset"`
		UploadRequired bool `json:"uploadRequired"`
		Upload         struct {
			URL string `json:"url"`
		} `json:"upload"`
	}
	if err := json.Unmarshal(presignRec.Body.Bytes(), &presignOut); err != nil {
		t.Fatal(err)
	}
	if !presignOut.UploadRequired || presignOut.Upload.URL == "" {
		t.Fatalf("expected presigned PUT url, got %s", presignRec.Body.String())
	}

	// 2. Upload WebP bytes directly to local S3/R2 stub
	putReq, _ := http.NewRequest(http.MethodPut, presignOut.Upload.URL, bytes.NewReader(webpBytes))
	putReq.Header.Set("Content-Type", "image/webp")
	putResp, err := http.DefaultClient.Do(putReq)
	if err != nil {
		t.Fatal(err)
	}
	putResp.Body.Close()
	if putResp.StatusCode != http.StatusOK {
		t.Fatalf("object PUT failed: %d", putResp.StatusCode)
	}

	// 3. Complete upload -> verifies HEAD against local S3/R2 stub and activates asset in Postgres
	completeRec := httptest.NewRecorder()
	router.ServeHTTP(completeRec, httptest.NewRequest(http.MethodPost, "/api/v1/media/uploads/"+presignOut.Asset.ID+"/complete", nil))
	if completeRec.Code != http.StatusOK {
		t.Fatalf("complete failed: %d %s", completeRec.Code, completeRec.Body.String())
	}

	// 4. Exact UI-shaped manifest (with allowRepeatedImages, skillLinks, correctOptionIndex, options, sourceMeta)
	manifestBody := map[string]any{
		"allowRepeatedImages": true,
		"batchId":             "BATCH_BANK01_P004",
		"dryRun":              true,
		"items": []map[string]any{
			{
				"questionCode": "QDR-QNT-BANK01-P004-Q07",
				"version": map[string]any{
					"pathId":                 pathID,
					"subjectId":              subjectID,
					"type":                   "mcq",
					"difficulty":             "medium",
					"text":                   "",
					"optionsEmbeddedInImage": true,
					"correctOptionIndex":     1,
					"options": []map[string]string{
						{"text": "أ", "assetId": ""},
						{"text": "ب", "assetId": ""},
						{"text": "ج", "assetId": ""},
						{"text": "د", "assetId": ""},
					},
					"imageAssetId": presignOut.Asset.ID,
					"explanation":  "شرح سؤال الاستيراد",
					"skillLinks": []map[string]string{
						{"skillId": skillID, "relationType": "main"},
					},
					"sourceMeta": map[string]any{
						"documentCode":            "BANK01",
						"sourceItemId":            "BANK01-PDF002-P004-N07",
						"imageHash":               imgHash,
						"pdfPageIndex":            2,
						"printedPageNumber":       4,
						"printedQuestionNumber":   7,
						"sourcePdfSha256":         srcHash,
						"sourcePageArchiveSha256": srcHash,
						"sourcePageSha256":        srcHash,
						"sourcePageAssetId":       srcPresignOut.Asset.ID,
						"pdfPageNumber":           2,
						"pdfPageCount":            2,
						"sourcePageWidth":         120,
						"sourcePageHeight":        80,
						"cropWidth":               60,
						"cropHeight":              40,
						"cropRect":                map[string]int{"x": 10, "y": 10, "w": 60, "h": 40},
						"cropEncoding":            "webp_lossless",
						"dhash":                   "0123456789abcdef",
					},
				},
			},
		},
	}

	// Student must be rejected (403)
	rawDry, _ := json.Marshal(manifestBody)
	forbiddenReq := httptest.NewRequest(http.MethodPost, "/api/v1/questions/import-batches", bytes.NewReader(rawDry))
	forbiddenReq.Header.Set("Authorization", "Bearer student-token")
	forbiddenRec := httptest.NewRecorder()
	router.ServeHTTP(forbiddenRec, forbiddenReq)
	if forbiddenRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for student, got %d", forbiddenRec.Code)
	}

	// Admin dry-run -> PASS
	dryReq := httptest.NewRequest(http.MethodPost, "/api/v1/questions/import-batches", bytes.NewReader(rawDry))
	dryRec := httptest.NewRecorder()
	router.ServeHTTP(dryRec, dryReq)
	if dryRec.Code != http.StatusOK {
		t.Fatalf("dry-run failed: %d %s", dryRec.Code, dryRec.Body.String())
	}
	var dryOut struct {
		Status   string `json:"status"`
		Prepared int    `json:"prepared"`
	}
	if err := json.Unmarshal(dryRec.Body.Bytes(), &dryOut); err != nil {
		t.Fatal(err)
	}
	if dryOut.Status != "PASS" || dryOut.Prepared != 1 {
		t.Fatalf("expected PASS with 1 prepared, got %s", dryRec.Body.String())
	}

	// Admin write -> IMPORTED
	manifestBody["dryRun"] = false
	rawWrite, _ := json.Marshal(manifestBody)
	writeReq := httptest.NewRequest(http.MethodPost, "/api/v1/questions/import-batches", bytes.NewReader(rawWrite))
	writeRec := httptest.NewRecorder()
	router.ServeHTTP(writeRec, writeReq)
	if writeRec.Code != http.StatusCreated && writeRec.Code != http.StatusOK {
		t.Fatalf("write failed: %d %s", writeRec.Code, writeRec.Body.String())
	}
	var writeOut struct {
		Status   string `json:"status"`
		Inserted int    `json:"inserted"`
	}
	if err := json.Unmarshal(writeRec.Body.Bytes(), &writeOut); err != nil {
		t.Fatal(err)
	}
	if writeOut.Status != "IMPORTED" || writeOut.Inserted != 1 {
		t.Fatalf("expected IMPORTED with 1 inserted, got %s", writeRec.Body.String())
	}

	// Verify persisted sourceMeta (cropRect + sourcePageSha256) directly in PostgreSQL
	var persistedSourceMeta []byte
	if err := db.QueryRow(ctx, `
		SELECT v.source_meta
		FROM questions q
		JOIN question_versions v ON v.question_id = q.id AND v.version = q.current_version
		WHERE q.question_code = 'QDR-QNT-BANK01-P004-Q07'
	`).Scan(&persistedSourceMeta); err != nil {
		t.Fatal(err)
	}
	var parsedMeta map[string]any
	if err := json.Unmarshal(persistedSourceMeta, &parsedMeta); err != nil {
		t.Fatal(err)
	}
	if parsedMeta["sourcePageSha256"] != srcHash || parsedMeta["sourcePageSha256"] == imgHash || parsedMeta["sourcePageAssetId"] != srcPresignOut.Asset.ID || srcPresignOut.Asset.ID == presignOut.Asset.ID || parsedMeta["cropEncoding"] != "webp_lossless" || parsedMeta["cropRect"] == nil {
		t.Fatalf("expected persisted crop provenance metadata with distinct source/crop assets in Postgres, got %s", string(persistedSourceMeta))
	}
	var distinctActive int
	if err := db.QueryRow(ctx, `SELECT COUNT(*) FROM assets WHERE id IN ($1::uuid, $2::uuid) AND status = 'active'`, srcPresignOut.Asset.ID, presignOut.Asset.ID).Scan(&distinctActive); err != nil || distinctActive != 2 {
		t.Fatalf("expected 2 distinct active assets (source + crop) in Postgres, got count=%d err=%v", distinctActive, err)
	}

	// Duplicate sourceItemId on a new batch must report CONFLICT
	manifestBody["batchId"] = "BATCH_BANK01_P004_DUP"
	manifestBody["dryRun"] = true
	rawDup, _ := json.Marshal(manifestBody)
	dupRec := httptest.NewRecorder()
	router.ServeHTTP(dupRec, httptest.NewRequest(http.MethodPost, "/api/v1/questions/import-batches", bytes.NewReader(rawDup)))
	if dupRec.Code != http.StatusConflict {
		t.Fatalf("expected 409 conflict on duplicate source item, got %d %s", dupRec.Code, dupRec.Body.String())
	}

	// Lookup imported batch
	getRec := httptest.NewRecorder()
	router.ServeHTTP(getRec, httptest.NewRequest(http.MethodGet, "/api/v1/questions/import-batches/BATCH_BANK01_P004", nil))
	if getRec.Code != http.StatusOK {
		t.Fatalf("get batch failed: %d %s", getRec.Code, getRec.Body.String())
	}
	var getOut struct {
		Batch struct {
			BatchID string `json:"batchId"`
			Status  string `json:"status"`
		} `json:"batch"`
	}
	if err := json.Unmarshal(getRec.Body.Bytes(), &getOut); err != nil {
		t.Fatal(err)
	}
	if getOut.Batch.BatchID != "BATCH_BANK01_P004" || getOut.Batch.Status != "imported" {
		t.Fatalf("expected imported batch lookup, got %s", getRec.Body.String())
	}

	// Similarity candidates endpoint: student forbidden (403), admin sees imported candidate
	simForbidReq := httptest.NewRequest(http.MethodGet, "/api/v1/questions/import-similarity-candidates?pathId="+pathID+"&subjectId="+subjectID, nil)
	simForbidReq.Header.Set("Authorization", "Bearer student-token")
	simForbidRec := httptest.NewRecorder()
	router.ServeHTTP(simForbidRec, simForbidReq)
	if simForbidRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for student similarity candidates, got %d", simForbidRec.Code)
	}
	simRec := httptest.NewRecorder()
	router.ServeHTTP(simRec, httptest.NewRequest(http.MethodGet, "/api/v1/questions/import-similarity-candidates?pathId="+pathID+"&subjectId="+subjectID+"&limit=50&offset=0", nil))
	if simRec.Code != http.StatusOK || !bytes.Contains(simRec.Body.Bytes(), []byte("QDR-QNT-BANK01-P004-Q07")) {
		t.Fatalf("expected similarity candidate for imported question, got %d %s", simRec.Code, simRec.Body.String())
	}
	var simOut struct {
		TotalQuestions    int  `json:"totalQuestions"`
		WithDHashCount    int  `json:"withDHashCount"`
		MissingDHashCount int  `json:"missingDHashCount"`
		HasMore           bool `json:"hasMore"`
	}
	if err := json.Unmarshal(simRec.Body.Bytes(), &simOut); err != nil || simOut.WithDHashCount != 1 || simOut.TotalQuestions < 1 {
		t.Fatalf("expected bounded similarity counts, got err=%v out=%+v body=%s", err, simOut, simRec.Body.String())
	}

	// Rollback: student forbidden (403), admin succeeds (rolled_back)
	rbForbidReq := httptest.NewRequest(http.MethodPost, "/api/v1/questions/import-batches/BATCH_BANK01_P004/rollback", nil)
	rbForbidReq.Header.Set("Authorization", "Bearer student-token")
	rbForbidRec := httptest.NewRecorder()
	router.ServeHTTP(rbForbidRec, rbForbidReq)
	if rbForbidRec.Code != http.StatusForbidden {
		t.Fatalf("expected 403 for student rollback, got %d", rbForbidRec.Code)
	}

	rbRec := httptest.NewRecorder()
	router.ServeHTTP(rbRec, httptest.NewRequest(http.MethodPost, "/api/v1/questions/import-batches/BATCH_BANK01_P004/rollback", nil))
	if rbRec.Code != http.StatusOK {
		t.Fatalf("admin rollback failed: %d %s", rbRec.Code, rbRec.Body.String())
	}
	var rbOut struct {
		Batch struct {
			Status string `json:"status"`
		} `json:"batch"`
	}
	if err := json.Unmarshal(rbRec.Body.Bytes(), &rbOut); err != nil {
		t.Fatal(err)
	}
	if rbOut.Batch.Status != "rolled_back" {
		t.Fatalf("expected rolled_back status, got %s", rbRec.Body.String())
	}
	t.Run("bounded duplicate stem advice is scoped and read-only", func(t *testing.T) {
		const otherSubject = "20000000-0000-4000-8000-000000000004"
		if _, err = db.Exec(ctx, `INSERT INTO subjects(id,path_id,code,name) VALUES($1,$2,'OTHER','Other')`, otherSubject, pathID); err != nil {
			t.Fatal(err)
		}
		const teacherID = "10000000-0000-4000-8000-000000000003"
		if _, err = db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash,status) VALUES($1,'teacher@test.local','Teacher','h','active')`, teacherID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `INSERT INTO user_roles(user_id,role) VALUES($1,'teacher')`, teacherID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `INSERT INTO content_trainer_subject_scopes(user_id,subject_id) VALUES($1,$2)`, teacherID, subjectID); err != nil {
			t.Fatal(err)
		}
		for n, fixture := range []struct{ scope, stem, owner, status string }{
			{subjectID, "same text", "platform", "approved"},
			{subjectID, "archive only", "platform", "archived"},
			{subjectID, "school only", "school", "approved"},
			{otherSubject, "other only", "platform", "approved"},
			{subjectID, "own draft", "teacher", "draft"},
			{subjectID, "assigned draft", "platform", "draft"},
			{subjectID, "reviewer draft", "platform", "draft"},
			{subjectID, "foreign teacher", "teacher", "draft"},
		} {
			id := fmt.Sprintf("30000000-0000-4000-8000-%012d", n+1)
			tx, e := db.Begin(ctx)
			if e != nil {
				t.Fatal(e)
			}
			defer tx.Rollback(ctx)
			if _, e = tx.Exec(ctx, `INSERT INTO questions(id,question_code,current_version,workflow_status,owner_type,owner_id,path_id,subject_id) VALUES($1,$2,1,$3,$4,CASE WHEN $4 IN ('school','teacher') THEN $5::uuid ELSE NULL END,$6,$7)`, id, fmt.Sprintf("DUP-%d", n), fixture.status, fixture.owner, adminID, pathID, fixture.scope); e != nil {
				t.Fatal(e)
			}
			if _, e = tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES($1,1,'mcq',$2)`, id, fixture.stem); e != nil {
				t.Fatal(e)
			}
			if e = tx.Commit(ctx); e != nil {
				t.Fatal(e)
			}
		}
		if _, err = db.Exec(ctx, `UPDATE questions SET owner_id=$1 WHERE question_code='DUP-4'`, teacherID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `UPDATE questions SET assigned_teacher_id=$1 WHERE question_code='DUP-5'`, teacherID); err != nil {
			t.Fatal(err)
		}
		if _, err = db.Exec(ctx, `UPDATE questions SET assigned_reviewer_id=$1 WHERE question_code='DUP-6'`, teacherID); err != nil {
			t.Fatal(err)
		}
		inputs := []question.StemDuplicateInput{
			{PathID: pathID, SubjectID: subjectID, Text: "  same text "},
			{PathID: pathID, SubjectID: subjectID, Text: "same text"},
			{PathID: pathID, SubjectID: subjectID, Text: "archive only"},
			{PathID: pathID, SubjectID: subjectID, Text: "school only"},
			{PathID: pathID, SubjectID: subjectID, Text: "other only"},
		}
		post := func(items []question.StemDuplicateInput, token string) *httptest.ResponseRecorder {
			body, _ := json.Marshal(map[string]any{"items": items})
			req := httptest.NewRequest(http.MethodPost, "/api/v1/questions/duplicate-stem-preflight", bytes.NewReader(body))
			req.Header.Set("Authorization", "Bearer "+token)
			rec := httptest.NewRecorder()
			router.ServeHTTP(rec, req)
			return rec
		}
		rec := post(inputs, "admin-token")
		var out struct {
			Warnings []question.StemDuplicateWarning `json:"warnings"`
		}
		if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &out) != nil || len(out.Warnings) != 2 || out.Warnings[0] != (question.StemDuplicateWarning{Index: 0, Existing: true, WithinBatch: true}) || out.Warnings[1] != (question.StemDuplicateWarning{Index: 1, Existing: true, WithinBatch: true}) {
			t.Fatalf("unexpected duplicate advice %d %s", rec.Code, rec.Body.String())
		}
		inputs[0].ExcludeQuestionID = "30000000-0000-4000-8000-000000000001"
		if rec = post(inputs[:1], "admin-token"); rec.Code != 200 || !bytes.Contains(rec.Body.Bytes(), []byte(`"warnings":[]`)) {
			t.Fatalf("self match %d %s", rec.Code, rec.Body.String())
		}
		if rec = post(inputs, "student-token"); rec.Code != 403 {
			t.Fatalf("student status %d", rec.Code)
		}
		if rec = post(make([]question.StemDuplicateInput, 101), "admin-token"); rec.Code != 400 {
			t.Fatalf("oversized batch status %d", rec.Code)
		}
		teacherInputs := []question.StemDuplicateInput{
			{PathID: pathID, SubjectID: subjectID, Text: "own draft"},
			{PathID: pathID, SubjectID: subjectID, Text: "assigned draft"},
			{PathID: pathID, SubjectID: subjectID, Text: "reviewer draft"},
			{PathID: pathID, SubjectID: subjectID, Text: "foreign teacher"},
			{PathID: pathID, SubjectID: subjectID, Text: "school only"},
		}
		rec = post(teacherInputs, "teacher-token")
		if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &out) != nil || len(out.Warnings) != 2 || out.Warnings[0].Index != 0 || out.Warnings[1].Index != 1 {
			t.Fatalf("teacher scope %d %s", rec.Code, rec.Body.String())
		}
		if rec = post([]question.StemDuplicateInput{{PathID: pathID, SubjectID: otherSubject, Text: "other only"}}, "teacher-token"); rec.Code != 403 {
			t.Fatalf("other subject status %d %s", rec.Code, rec.Body.String())
		}
		if rec = post([]question.StemDuplicateInput{{PathID: pathID, SubjectID: subjectID, Text: "x"}}, "admin-token"); rec.Code != 200 || !bytes.Contains(rec.Body.Bytes(), []byte(`"warningsUnavailable":true`)) {
			t.Fatalf("short stem unreported %d %s", rec.Code, rec.Body.String())
		}
		dryRunPayload, _ := json.Marshal(map[string]any{"batchId": "BATCH-DUP-TEXT", "dryRun": true, "items": []any{map[string]any{
			"questionCode": "QDR-QNT-DUP-P001-Q01",
			"version":      map[string]any{"pathId": pathID, "subjectId": subjectID, "type": "mcq", "text": "same text", "correctOptionIndex": 0, "explanation": "explanation", "options": []any{map[string]any{"text": "A"}, map[string]any{"text": "B"}}, "skillLinks": []any{map[string]any{"skillId": skillID, "relationType": "main"}}, "sourceMeta": map[string]any{"documentCode": "DUP", "sourceItemId": "DUP-TEXT-01", "printedPageNumber": 1, "printedQuestionNumber": 1}},
		}}})
		req := httptest.NewRequest(http.MethodPost, "/api/v1/questions/import-batches", bytes.NewReader(dryRunPayload))
		rec = httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != 200 || !bytes.Contains(rec.Body.Bytes(), []byte(`"status":"PASS"`)) || !bytes.Contains(rec.Body.Bytes(), []byte(`"existing":true`)) {
			t.Fatalf("dry run advice %d %s", rec.Code, rec.Body.String())
		}

	})

}
