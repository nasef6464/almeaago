package contenthttp_test

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	commerceapp "github.com/nasef6464/almeaago/internal/commerce/application"
	commercepg "github.com/nasef6464/almeaago/internal/commerce/repository/postgres"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	contentpg "github.com/nasef6464/almeaago/internal/content/repository/postgres"
	contenthttp "github.com/nasef6464/almeaago/internal/content/transport/http"
	identityapp "github.com/nasef6464/almeaago/internal/identity/application"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	mediaapp "github.com/nasef6464/almeaago/internal/media/application"
	r2provider "github.com/nasef6464/almeaago/internal/media/provider/r2"
	mediapg "github.com/nasef6464/almeaago/internal/media/repository/postgres"
	mediahttp "github.com/nasef6464/almeaago/internal/media/transport/http"
	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	questionpg "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
	questionhttp "github.com/nasef6464/almeaago/internal/questionbank/transport/http"
	taxonomypg "github.com/nasef6464/almeaago/internal/taxonomy/repository/postgres"
)

type spec35AuthStub struct{}

func (spec35AuthStub) Authenticate(_ context.Context, token string) (identityapp.Authenticated, error) {
	switch token {
	case "student-unentitled":
		return identityapp.Authenticated{
			User: identity.User{
				ID:    "35000000-0000-4000-8000-000000000002",
				Email: "student-locked@test.local",
				Roles: []identity.Role{identity.RoleStudent},
			},
		}, nil
	case "student-entitled":
		return identityapp.Authenticated{
			User: identity.User{
				ID:    "35000000-0000-4000-8000-000000000003",
				Email: "student-open@test.local",
				Roles: []identity.Role{identity.RoleStudent},
			},
		}, nil
	case "admin-token":
		return identityapp.Authenticated{
			User: identity.User{
				ID:    "35000000-0000-4000-8000-000000000001",
				Email: "admin@test.local",
				Roles: []identity.Role{identity.RoleAdmin},
			},
		}, nil
	default:
		return identityapp.Authenticated{}, identityapp.ErrInvalidCredentials
	}
}

func (spec35AuthStub) VerifyCSRF(_ identityapp.Authenticated, token string) error {
	if strings.TrimSpace(token) == "" {
		return identityapp.ErrForbidden
	}
	return nil
}

func TestSharedLibraryCollectionsPostgresIntegration(t *testing.T) {
	dsn := strings.TrimSpace(os.Getenv("ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL"))
	if dsn == "" {
		t.Skip("set ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL to run Spec 35 PostgreSQL integration test")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()

	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatalf("connect db: %v", err)
	}
	defer db.Close()

	var (
		pathA   = "35100000-0000-4000-8000-000000000001"
		subjA   = "35200000-0000-4000-8000-000000000001"
		subjB   = "35200000-0000-4000-8000-000000000002"
		skillA  = "35300000-0000-4000-8000-000000000001"
		adminID = "35000000-0000-4000-8000-000000000001"
		stud1ID = "35000000-0000-4000-8000-000000000002"
		stud2ID = "35000000-0000-4000-8000-000000000003"
	)

	// Cleanup any prior run & seed minimal isolated fixture
	_, _ = db.Exec(ctx, `DELETE FROM commerce_entitlements WHERE user_id IN ($1::uuid,$2::uuid)`, stud1ID, stud2ID)
	_, _ = db.Exec(ctx, `DELETE FROM commerce_package_items WHERE subject_id IN ($1::uuid,$2::uuid)`, subjA, subjB)
	_, _ = db.Exec(ctx, `DELETE FROM library_collection_members WHERE path_id=$1::uuid`, pathA)
	_, _ = db.Exec(ctx, `DELETE FROM library_item_assets WHERE library_item_id IN (SELECT id FROM library_items WHERE path_id=$1::uuid)`, pathA)
	_, _ = db.Exec(ctx, `DELETE FROM library_skill_links WHERE library_item_id IN (SELECT id FROM library_items WHERE path_id=$1::uuid)`, pathA)
	_, _ = db.Exec(ctx, `DELETE FROM library_items WHERE path_id=$1::uuid`, pathA)
	_, _ = db.Exec(ctx, `DELETE FROM assets WHERE created_by=$1::uuid`, adminID)
	_, _ = db.Exec(ctx, `DELETE FROM question_collections WHERE path_id=$1::uuid`, pathA)
	_, _ = db.Exec(ctx, `DELETE FROM skills WHERE id=$1::uuid`, skillA)
	_, _ = db.Exec(ctx, `DELETE FROM subjects WHERE id IN ($1::uuid,$2::uuid)`, subjA, subjB)
	_, _ = db.Exec(ctx, `DELETE FROM paths WHERE id=$1::uuid`, pathA)

	for _, u := range []struct{ id, email, role string }{
		{adminID, "spec35-admin@test.local", "admin"},
		{stud1ID, "spec35-stud1@test.local", "student"},
		{stud2ID, "spec35-stud2@test.local", "student"},
	} {
		if _, err := db.Exec(ctx, `
			INSERT INTO users (id, email, name, status, email_verified_at)
			VALUES ($1::uuid, $2, $2, 'active', now())
			ON CONFLICT (id) DO NOTHING
		`, u.id, u.email); err != nil {
			t.Fatalf("seed user %s: %v", u.email, err)
		}
		if _, err := db.Exec(ctx, `
			INSERT INTO user_roles (user_id, role) VALUES ($1::uuid, $2)
			ON CONFLICT (user_id, role) DO NOTHING
		`, u.id, u.role); err != nil {
			t.Fatalf("seed role %s: %v", u.role, err)
		}
	}
	if _, err := db.Exec(ctx, `INSERT INTO paths (id, code, name, status, sort_order) VALUES ($1::uuid, 'SPEC35', 'مسار 35', 'active', 1)`, pathA); err != nil {
		t.Fatalf("seed path: %v", err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO subjects (id, path_id, code, name, status, sort_order) VALUES ($1::uuid, $3::uuid, 'S35A', 'كمي 35', 'active', 1), ($2::uuid, $3::uuid, 'S35B', 'لفظي 35', 'active', 2)`, subjA, subjB, pathA); err != nil {
		t.Fatalf("seed subjects: %v", err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO skills (id, subject_id, code, name, kind, status, sort_order) VALUES ($1::uuid, $2::uuid, 'SK35', 'مهارة 35', 'main', 'active', 1)`, skillA, subjA); err != nil {
		t.Fatalf("seed skill: %v", err)
	}
	defer func() {
		_, _ = db.Exec(context.Background(), `DELETE FROM library_collection_members WHERE path_id=$1::uuid`, pathA)
		_, _ = db.Exec(context.Background(), `DELETE FROM library_item_assets WHERE library_item_id IN (SELECT id FROM library_items WHERE path_id=$1::uuid)`, pathA)
		_, _ = db.Exec(context.Background(), `DELETE FROM library_skill_links WHERE library_item_id IN (SELECT id FROM library_items WHERE path_id=$1::uuid)`, pathA)
		_, _ = db.Exec(context.Background(), `DELETE FROM library_items WHERE path_id=$1::uuid`, pathA)
		_, _ = db.Exec(context.Background(), `DELETE FROM assets WHERE created_by=$1::uuid`, adminID)
		_, _ = db.Exec(context.Background(), `DELETE FROM question_collections WHERE path_id=$1::uuid`, pathA)
		_, _ = db.Exec(context.Background(), `DELETE FROM skills WHERE id=$1::uuid`, skillA)
		_, _ = db.Exec(context.Background(), `DELETE FROM subjects WHERE id IN ($1::uuid,$2::uuid)`, subjA, subjB)
		_, _ = db.Exec(context.Background(), `DELETE FROM paths WHERE id=$1::uuid`, pathA)
	}()

	// Local isolated R2-compatible test server for PDF upload & verification
	var mu sync.Mutex
	objects := map[string][]byte{}
	r2Srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := strings.TrimLeft(r.URL.Path, "/")
		switch r.Method {
		case http.MethodPut:
			if source := r.Header.Get("X-Amz-Copy-Source"); source != "" {
				// PromoteStagedObject: copy staged bytes to the final key.
				srcKey := strings.TrimPrefix(source, "/")
				mu.Lock()
				data, ok := objects[srcKey]
				if !ok {
					if i := strings.Index(srcKey, "/"); i >= 0 {
						data, ok = objects[srcKey[i+1:]]
					}
				}
				if ok {
					objects[key] = data
				}
				mu.Unlock()
				if !ok {
					w.WriteHeader(http.StatusNotFound)
					return
				}
				w.Header().Set("Content-Type", "application/xml")
				_, _ = w.Write([]byte(`<?xml version="1.0" encoding="UTF-8"?><CopyObjectResult><ETag>"spec35"</ETag></CopyObjectResult>`))
				return
			}
			body, _ := io.ReadAll(r.Body)
			mu.Lock()
			objects[key] = body
			mu.Unlock()
			w.WriteHeader(http.StatusOK)
		case http.MethodDelete:
			mu.Lock()
			delete(objects, key)
			mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
		case http.MethodHead:
			mu.Lock()
			data, ok := objects[key]
			mu.Unlock()
			if !ok {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			sum := sha256.Sum256(data)
			w.Header().Set("Content-Length", itoa(len(data)))
			w.Header().Set("Content-Type", "application/pdf")
			w.Header().Set("X-Amz-Meta-Sha256", hex.EncodeToString(sum[:]))
			w.WriteHeader(http.StatusOK)
		case http.MethodGet:
			// Quarantine reads are header-signed; library downloads are
			// query-presigned and verified strictly.
			if r.Header.Get("Authorization") == "" && !verifySigV4Get(r, "test-key", "test-secret", time.Now().UTC()) {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			mu.Lock()
			data, ok := objects[key]
			mu.Unlock()
			if !ok {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			sum := sha256.Sum256(data)
			w.Header().Set("Content-Type", "application/pdf")
			w.Header().Set("Content-Length", itoa(len(data)))
			w.Header().Set("X-Amz-Meta-Sha256", hex.EncodeToString(sum[:]))
			_, _ = w.Write(data)
		}
	}))
	defer r2Srv.Close()

	// Seed real Commerce product + package + entitlement for stud2ID (stud1ID has NO entitlement)
	const (
		prodID = "35400000-0000-4000-8000-000000000001"
		pkgID  = "35400000-0000-4000-8000-000000000002"
		entID  = "35400000-0000-4000-8000-000000000003"
	)
	_, _ = db.Exec(ctx, `DELETE FROM commerce_entitlements WHERE id=$1::uuid`, entID)
	_, _ = db.Exec(ctx, `DELETE FROM commerce_package_items WHERE package_id=$1::uuid`, pkgID)
	_, _ = db.Exec(ctx, `DELETE FROM commerce_packages WHERE id=$1::uuid`, pkgID)
	_, _ = db.Exec(ctx, `DELETE FROM commerce_products WHERE id=$1::uuid`, prodID)
	if _, err := db.Exec(ctx, `
		INSERT INTO commerce_products (id, code, name, product_type, access_mode, price_minor, currency, status, is_visible)
		VALUES ($1::uuid, 'SPEC35-PKG', 'باقة مكتبة 35', 'package', 'paid', 10000, 'SAR', 'active', true)
	`, prodID); err != nil {
		t.Fatalf("seed commerce product: %v", err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO commerce_packages (id, product_id, package_kind) VALUES ($1::uuid, $2::uuid, 'bundle')`, pkgID, prodID); err != nil {
		t.Fatalf("seed commerce package: %v", err)
	}
	if _, err := db.Exec(ctx, `
		INSERT INTO commerce_package_items (package_id, scope_type, subject_id, content_type)
		VALUES ($1::uuid, 'subject', $2::uuid, 'library')
	`, pkgID, subjA); err != nil {
		t.Fatalf("seed commerce package item: %v", err)
	}
	if _, err := db.Exec(ctx, `
		INSERT INTO commerce_entitlements (id, subject_type, user_id, product_id, source_type, source_id, idempotency_key, status, starts_at)
		VALUES ($1::uuid, 'user', $2::uuid, $3::uuid, 'admin_manual', 'spec35-grant', 'spec35-grant-1', 'active', now() - interval '1 minute')
	`, entID, stud2ID, prodID); err != nil {
		t.Fatalf("seed commerce entitlement: %v", err)
	}
	defer func() {
		_, _ = db.Exec(context.Background(), `DELETE FROM commerce_entitlements WHERE id=$1::uuid`, entID)
		_, _ = db.Exec(context.Background(), `DELETE FROM commerce_package_items WHERE package_id=$1::uuid`, pkgID)
		_, _ = db.Exec(context.Background(), `DELETE FROM commerce_packages WHERE id=$1::uuid`, pkgID)
		_, _ = db.Exec(context.Background(), `DELETE FROM commerce_products WHERE id=$1::uuid`, prodID)
	}()

	audit := operationsrepo.NewAuditWriter()
	mediaRepo := mediapg.New(db, audit)
	r2Client := r2provider.New(r2provider.Config{
		AccountID:       "local",
		Bucket:          "public-media",
		PrivateBucket:   "private-docs",
		PublicBaseURL:   r2Srv.URL + "/public-media",
		Endpoint:        r2Srv.URL,
		AccessKeyID:     "test-key",
		SecretAccessKey: "test-secret",
	})
	mediaSvc := mediaapp.NewService(mediaRepo, r2Client, 10<<20, 15*time.Minute)
	qRepo := questionpg.New(db, audit)
	qSvc := questionapp.NewService(qRepo)
	cRepo := contentpg.New(db, audit)
	tRepo := taxonomypg.New(db, nil)
	commerceRepo := commercepg.New(db, audit)
	commerceSvc := commerceapp.NewService(commerceRepo, cRepo, tRepo, nil)
	cSvc := contentapp.NewServiceWithAuthorScope(cRepo, cRepo, commerceSvc).WithMediaPresigner(mediaSvc)

	router := chi.NewRouter()
	router.Mount("/api/v1/media", mediahttp.New(mediaSvc, spec35AuthStub{}))
	router.Mount("/api/v1/questions", questionhttp.New(qSvc, spec35AuthStub{}))
	router.Mount("/api/v1/library", contenthttp.NewLibrary(cSvc, spec35AuthStub{}))
	router.Mount("/api/v1/learning-spaces", contenthttp.NewLearningSpaces(cSvc, spec35AuthStub{}))
	apiSrv := httptest.NewServer(router)
	defer apiSrv.Close()

	call := func(method, url, token string, body any) (int, map[string]any) {
		var rdr io.Reader
		if body != nil {
			b, _ := json.Marshal(body)
			rdr = bytes.NewReader(b)
		}
		req, _ := http.NewRequest(method, apiSrv.URL+url, rdr)
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
			req.Header.Set("X-CSRF-Token", "csrf-ok")
		}
		res, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatalf("%s %s: %v", method, url, err)
		}
		defer res.Body.Close()
		var out map[string]any
		_ = json.NewDecoder(res.Body).Decode(&out)
		return res.StatusCode, out
	}

	// 1. Create Blue & Red shared collections (Blue enabled on training, exams, library; NOT mocks)
	st, blueRes := call(http.MethodPost, "/api/v1/questions/collections", "admin-token", map[string]any{
		"pathId": pathA, "subjectId": subjA, "name": "الأقسام الزرقاء", "color": "blue",
		"showPractice": true, "showSkills": false, "showExams": true, "showMocks": false, "showLibrary": true,
	})
	if st != http.StatusOK {
		t.Fatalf("create blue collection: status=%d body=%v", st, blueRes)
	}
	blueID := blueRes["item"].(map[string]any)["id"].(string)

	st, redRes := call(http.MethodPost, "/api/v1/questions/collections", "admin-token", map[string]any{
		"pathId": pathA, "subjectId": subjA, "name": "الأقسام الحمراء", "color": "red",
		"showPractice": false, "showSkills": false, "showExams": false, "showMocks": false, "showLibrary": true,
	})
	if st != http.StatusOK {
		t.Fatalf("create red collection: status=%d body=%v", st, redRes)
	}
	redID := redRes["item"].(map[string]any)["id"].(string)

	// Backward compatibility: PUT omitting showLibrary must preserve showLibrary=true
	st, updCol := call(http.MethodPut, "/api/v1/questions/collections/"+blueID, "admin-token", map[string]any{
		"pathId": pathA, "subjectId": subjA, "name": "الأقسام الزرقاء المحدثة", "color": "blue",
		"showPractice": true, "showSkills": false, "showExams": true, "showMocks": false,
	})
	if st != http.StatusOK || updCol["item"].(map[string]any)["showLibrary"] != true {
		t.Fatalf("omitted showLibrary should preserve true: status=%d body=%v", st, updCol)
	}

	// Cross-subject collection test (subject B collection)
	st, subjBColRes := call(http.MethodPost, "/api/v1/questions/collections", "admin-token", map[string]any{
		"pathId": pathA, "subjectId": subjB, "name": "قسم لفظي", "color": "green", "showLibrary": true,
	})
	if st != http.StatusOK {
		t.Fatalf("create subjB collection: %d", st)
	}
	subjBColID := subjBColRes["item"].(map[string]any)["id"].(string)

	// 2. Upload TWO real PDF bytes via presign -> PUT -> complete (PDF1 unlocked, PDF3 LOCKED)
	uploadPDF := func(code string, payload []byte) string {
		sum := sha256.Sum256(payload)
		st, preRes := call(http.MethodPost, "/api/v1/media/uploads/presign", "admin-token", map[string]any{
			"kind": "library_document", "questionCode": code,
			"mimeType": "application/pdf", "sizeBytes": len(payload), "sha256": hex.EncodeToString(sum[:]),
		})
		if st != http.StatusOK || preRes["uploadRequired"] != true {
			t.Fatalf("presign pdf %s failed: status=%d body=%v", code, st, preRes)
		}
		a := preRes["asset"].(map[string]any)
		if a["publicUrl"] != "" {
			t.Fatalf("expected empty publicUrl for private library_document, got %v", a["publicUrl"])
		}
		aID := a["id"].(string)
		uploadInfo := preRes["upload"].(map[string]any)
		if !strings.Contains(uploadInfo["url"].(string), "/private-docs/") {
			t.Fatalf("expected presign PUT URL to route to private-docs bucket, got %v", uploadInfo["url"])
		}
		hdrs := uploadInfo["headers"].(map[string]any)
		if hdrs["Cache-Control"] != "private, no-store" {
			t.Fatalf("expected private, no-store Cache-Control for library_document, got %v", hdrs["Cache-Control"])
		}
		putReq, _ := http.NewRequest(http.MethodPut, uploadInfo["url"].(string), bytes.NewReader(payload))
		for k, v := range hdrs {
			putReq.Header.Set(k, v.(string))
		}
		putResp, err := http.DefaultClient.Do(putReq)
		if err != nil || putResp.StatusCode != http.StatusOK {
			t.Fatalf("PUT pdf %s failed: err=%v resp=%v", code, err, putResp)
		}
		_ = putResp.Body.Close()

		st, compRes := call(http.MethodPost, "/api/v1/media/uploads/"+aID+"/complete", "admin-token", map[string]any{})
		if st != http.StatusOK || compRes["asset"].(map[string]any)["status"] != "active" {
			t.Fatalf("complete pdf %s failed: status=%d body=%v", code, st, compRes)
		}
		if compRes["asset"].(map[string]any)["publicUrl"] != "" {
			t.Fatalf("expected empty publicUrl after complete, got %v", compRes["asset"].(map[string]any)["publicUrl"])
		}
		return aID
	}

	pdf1Bytes := []byte("%PDF-1.4\n% Spec35 Unlocked 1\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n")
	pdf3Bytes := []byte("%PDF-1.4\n% Spec35 Locked 3\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n")
	assetID := uploadPDF("LIB-SPEC35-1", pdf1Bytes)
	lockedAssetID := uploadPDF("LIB-SPEC35-3", pdf3Bytes)

	// 3. Create 3 PDF library items (item 1 uses uploaded PDF asset, item 2 unlocked URL, item 3 LOCKED URL)
	createApprove := func(title, url, pAsset string, locked bool, cols []string) string {
		st, res := call(http.MethodPost, "/api/v1/library", "admin-token", map[string]any{
			"pathId": pathA, "subjectId": subjA, "title": title, "description": title,
			"type": "pdf", "externalUrl": url, "isVisible": true, "isLocked": locked,
			"skillIds": []string{skillA}, "collectionIds": cols, "primaryAssetId": pAsset,
		})
		if st != http.StatusCreated {
			t.Fatalf("create %s: status=%d body=%v", title, st, res)
		}
		item := res["item"].(map[string]any)
		id := item["id"].(string)
		rev := int(item["revision"].(float64))
		st, res = call(http.MethodPatch, "/api/v1/library/"+id+"/workflow", "admin-token", map[string]any{
			"expectedRevision": rev, "status": "pending_review", "reviewerNotes": "",
		})
		if st != http.StatusOK {
			t.Fatalf("submit %s: %d", title, st)
		}
		rev = int(res["item"].(map[string]any)["revision"].(float64))
		st, res = call(http.MethodPatch, "/api/v1/library/"+id+"/workflow", "admin-token", map[string]any{
			"expectedRevision": rev, "status": "approved", "reviewerNotes": "ok",
		})
		if st != http.StatusOK {
			t.Fatalf("approve %s: %d", title, st)
		}
		return id
	}

	pdf1ID := createApprove("الملف الأول", "", assetID, false, []string{blueID, redID})
	pdf2ID := createApprove("الملف الثاني", "https://example.com/file2.pdf", "", false, []string{blueID})
	pdf3ID := createApprove("الملف الثالث المقفل", "", lockedAssetID, true, []string{blueID})

	// Negative cross-scope test: linking subject A library item to subject B collection must fail 409
	st, _ = call(http.MethodPost, "/api/v1/library", "admin-token", map[string]any{
		"pathId": pathA, "subjectId": subjA, "title": "cross-scope", "type": "pdf",
		"externalUrl": "https://example.com/x.pdf", "isVisible": true, "isLocked": false,
		"skillIds": []string{skillA}, "collectionIds": []string{subjBColID}, "primaryAssetId": "",
	})
	if st != http.StatusConflict {
		t.Fatalf("expected 409 for cross-scope collection, got %d", st)
	}

	// Backward compatibility: PUT library item omitting collectionIds must preserve memberships!
	st, draftRes := call(http.MethodPost, "/api/v1/library", "admin-token", map[string]any{
		"pathId": pathA, "subjectId": subjA, "title": "مسودة مؤقتة", "type": "pdf",
		"externalUrl": "https://example.com/draft.pdf", "isVisible": true, "isLocked": false,
		"skillIds": []string{skillA}, "collectionIds": []string{redID}, "primaryAssetId": "",
	})
	if st != http.StatusCreated {
		t.Fatalf("create draft: %d", st)
	}
	draftID := draftRes["item"].(map[string]any)["id"].(string)
	draftRev := int(draftRes["item"].(map[string]any)["revision"].(float64))
	st, updDraft := call(http.MethodPut, "/api/v1/library/"+draftID, "admin-token", map[string]any{
		"expectedRevision": draftRev, "pathId": pathA, "subjectId": subjA, "title": "مسودة محدثة",
		"description": "", "type": "pdf", "externalUrl": "https://example.com/draft.pdf",
		"isVisible": true, "isLocked": false, "skillIds": []string{skillA}, "primaryAssetId": "",
		"ownerType": "platform", "ownerUserId": "", "ownerSchoolId": "", "assignedTeacherId": "", "revenueSharePercentage": nil,
	})
	if st != http.StatusOK {
		t.Fatalf("update draft omitting collectionIds: status=%d body=%v", st, updDraft)
	}
	colsAfterOmit := updDraft["item"].(map[string]any)["collectionIds"].([]any)
	if len(colsAfterOmit) != 1 || colsAfterOmit[0].(string) != redID {
		t.Fatalf("expected omitted collectionIds to preserve [%s], got %v", redID, colsAfterOmit)
	}

	// #440: the exact data-linking payload used by the admin library editor must work.
	st, linkRes := call(http.MethodPost, "/api/v1/library", "admin-token", map[string]any{
		"pathId": pathA, "subjectId": subjA, "title": "رابط تحقق 440", "description": "",
		"type": "link", "externalUrl": "https://example.com/440", "isVisible": false, "isLocked": false,
		"skillIds": []string{skillA}, "collectionIds": []string{}, "primaryAssetId": "",
	})
	if st != http.StatusCreated {
		t.Fatalf("issue 440 link payload: status=%d body=%v", st, linkRes)
	}

	// 4. Reorder [الملف الثالث المقفل, الملف الأول, الملف الثاني] inside Blue collection
	st, _ = call(http.MethodPut, "/api/v1/library/collections/"+blueID+"/items", "admin-token", map[string]any{
		"orders": []map[string]any{
			{"itemId": pdf3ID, "sortOrder": 0},
			{"itemId": pdf1ID, "sortOrder": 1},
			{"itemId": pdf2ID, "sortOrder": 2},
		},
	})
	if st != http.StatusOK {
		t.Fatalf("reorder collection items failed: %d", st)
	}

	// Unentitled student reads Blue collection -> exact order [pdf3, pdf1, pdf2], pdf3 URL stripped, pdf1 uses protected download endpoint (never publicUrl)
	st, unentitledRes := call(http.MethodGet, "/api/v1/learning-spaces/"+pathA+"/subjects/"+subjA+"/resources/library?collectionId="+blueID, "student-unentitled", nil)
	if st != http.StatusOK {
		t.Fatalf("unentitled learner fetch: %d", st)
	}
	items := unentitledRes["items"].([]any)
	if len(items) != 3 {
		t.Fatalf("expected 3 ordered items, got %d", len(items))
	}
	if items[0].(map[string]any)["id"] != pdf3ID || items[0].(map[string]any)["externalUrl"] != "" || items[0].(map[string]any)["isLocked"] != true {
		t.Fatalf("locked item 0 leaked or wrong order: %v", items[0])
	}
	expectedDownloadPath := "/api/v1/learning-spaces/library/" + pdf1ID + "/download"
	if items[1].(map[string]any)["id"] != pdf1ID || items[1].(map[string]any)["externalUrl"] != expectedDownloadPath {
		t.Fatalf("uploaded asset item 1 should return %s, got: %v", expectedDownloadPath, items[1])
	}
	if items[2].(map[string]any)["id"] != pdf2ID {
		t.Fatalf("expected item 2 to be pdf2ID, got %v", items[2])
	}

	// Protected PDF storage & download endpoint checks
	noRedirectClient := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	// Anonymous cannot download locked item -> 401
	anonReq, _ := http.NewRequest(http.MethodGet, apiSrv.URL+"/api/v1/learning-spaces/library/"+pdf3ID+"/download", nil)
	if res, err := noRedirectClient.Do(anonReq); err != nil || res.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 for anonymous download, got err=%v status=%v", err, res)
	} else {
		_ = res.Body.Close()
	}
	// Unentitled student cannot download locked item -> 403
	unentReq, _ := http.NewRequest(http.MethodGet, apiSrv.URL+"/api/v1/learning-spaces/library/"+pdf3ID+"/download", nil)
	unentReq.Header.Set("Authorization", "Bearer student-unentitled")
	if res, err := noRedirectClient.Do(unentReq); err != nil || res.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for unentitled locked download, got err=%v status=%v", err, res)
	} else {
		_ = res.Body.Close()
	}
	// Direct unsigned R2 GET -> 403
	var objKey string
	if err := db.QueryRow(ctx, `SELECT a.object_key FROM library_item_assets lia JOIN assets a ON a.id=lia.asset_id WHERE lia.library_item_id=$1::uuid`, pdf3ID).Scan(&objKey); err != nil {
		t.Fatalf("lookup object_key: %v", err)
	}
	if res, err := http.Get(r2Srv.URL + "/private-docs/" + objKey); err != nil || res.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for direct unsigned R2 GET, got err=%v status=%v", err, res)
	} else {
		_ = res.Body.Close()
	}
	if res, err := http.Get(r2Srv.URL + "/public-media/" + objKey); err != nil || res.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for direct public-media GET of library doc, got err=%v status=%v", err, res)
	} else {
		_ = res.Body.Close()
	}
	// Entitled student downloads LOCKED uploaded PDF -> 302 to presigned private-docs URL -> 200 PDF bytes
	dlLockedReq, _ := http.NewRequest(http.MethodGet, apiSrv.URL+"/api/v1/learning-spaces/library/"+pdf3ID+"/download", nil)
	dlLockedReq.Header.Set("Authorization", "Bearer student-entitled")
	res, err := noRedirectClient.Do(dlLockedReq)
	if err != nil || res.StatusCode != http.StatusFound {
		t.Fatalf("expected 302 from locked download endpoint for entitled student, got err=%v status=%v", err, res)
	}
	presignedLoc := res.Header.Get("Location")
	_ = res.Body.Close()
	if !strings.Contains(presignedLoc, "/private-docs/") || !strings.Contains(presignedLoc, "X-Amz-Signature=") {
		t.Fatalf("expected presigned private-docs redirect location, got %q", presignedLoc)
	}
	// Negative SigV4 tamper & expiry checks
	tamperedSig := strings.Replace(presignedLoc, "X-Amz-Signature=", "X-Amz-Signature=deadbeef", 1)
	if res, err := http.Get(tamperedSig); err != nil || res.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for tampered SigV4 signature, got err=%v status=%v", err, res)
	} else {
		_ = res.Body.Close()
	}
	expiredURL := strings.Replace(presignedLoc, "X-Amz-Expires=300", "X-Amz-Expires=0", 1)
	if res, err := http.Get(expiredURL); err != nil || res.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for expired/modified SigV4 expiry, got err=%v status=%v", err, res)
	} else {
		_ = res.Body.Close()
	}
	signedRes, err := http.Get(presignedLoc)
	if err != nil || signedRes.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 from presigned R2 URL, got err=%v status=%v", err, signedRes)
	}
	signedBytes, _ := io.ReadAll(signedRes.Body)
	_ = signedRes.Body.Close()
	if !bytes.Contains(signedBytes, []byte("Spec35 Locked 3")) {
		t.Fatalf("expected locked PDF bytes from presigned URL, got %q", string(signedBytes))
	}

	// Entitled student reads Blue collection -> locked item 3 unlocks and exposes protected download path
	st, entitledRes := call(http.MethodGet, "/api/v1/learning-spaces/"+pathA+"/subjects/"+subjA+"/resources/library?collectionId="+blueID, "student-entitled", nil)
	if st != http.StatusOK {
		t.Fatalf("entitled learner fetch: %d", st)
	}
	entitledItems := entitledRes["items"].([]any)
	expectedLockedDownloadPath := "/api/v1/learning-spaces/library/" + pdf3ID + "/download"
	if entitledItems[0].(map[string]any)["isLocked"] != false || entitledItems[0].(map[string]any)["externalUrl"] != expectedLockedDownloadPath {
		t.Fatalf("entitled student should unlock item 0 with %s: %v", expectedLockedDownloadPath, entitledItems[0])
	}

	// Revocation check: revoking entitlement must immediately deny locked PDF download with 403
	if _, err := db.Exec(ctx, `UPDATE commerce_entitlements SET status='revoked', revoked_at=now() WHERE id=$1::uuid`, entID); err != nil {
		t.Fatalf("revoke entitlement: %v", err)
	}
	revReq, _ := http.NewRequest(http.MethodGet, apiSrv.URL+expectedLockedDownloadPath, nil)
	revReq.Header.Set("Authorization", "Bearer student-entitled")
	if res, err := noRedirectClient.Do(revReq); err != nil || res.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 after entitlement revocation, got err=%v status=%v", err, res)
	} else {
		_ = res.Body.Close()
	}
	if _, err := db.Exec(ctx, `UPDATE commerce_entitlements SET status='active', revoked_at=NULL WHERE id=$1::uuid`, entID); err != nil {
		t.Fatalf("restore entitlement: %v", err)
	}

	// 4b. Non-destructive >50 items reorder + explicit member add/remove
	var extraIDs []string
	for i := 4; i <= 60; i++ {
		st, extraRes := call(http.MethodPost, "/api/v1/library", "admin-token", map[string]any{
			"pathId": pathA, "subjectId": subjA, "title": "ملف إضافي " + itoa(i), "description": "", "type": "pdf",
			"externalUrl": "https://example.com/extra-" + itoa(i) + ".pdf", "isVisible": true, "isLocked": false,
			"skillIds": []string{skillA}, "collectionIds": []string{blueID}, "primaryAssetId": "",
		})
		if st != http.StatusCreated {
			t.Fatalf("seed extra item %d: %d", i, st)
		}
		extraIDs = append(extraIDs, extraRes["item"].(map[string]any)["id"].(string))
	}
	// Reorder ONLY page 1 (50 items) via PUT -> total 60 memberships must stay intact!
	page1Orders := make([]map[string]any, 0, 50)
	page1Orders = append(page1Orders,
		map[string]any{"itemId": pdf1ID, "sortOrder": 0},
		map[string]any{"itemId": pdf3ID, "sortOrder": 1},
		map[string]any{"itemId": pdf2ID, "sortOrder": 2},
	)
	for i := 0; i < 47; i++ {
		page1Orders = append(page1Orders, map[string]any{"itemId": extraIDs[i], "sortOrder": 3 + i})
	}
	st, _ = call(http.MethodPut, "/api/v1/library/collections/"+blueID+"/items", "admin-token", map[string]any{
		"orders": page1Orders,
	})
	if st != http.StatusOK {
		t.Fatalf("page 1 reorder failed: %d", st)
	}
	var memberCount int
	if err := db.QueryRow(ctx, `SELECT COUNT(*) FROM library_collection_members WHERE collection_id=$1::uuid`, blueID).Scan(&memberCount); err != nil {
		t.Fatalf("count members: %v", err)
	}
	if memberCount != 60 {
		t.Fatalf("expected all 60 memberships preserved after page 1 reorder, got %d", memberCount)
	}
	// Explicit bulk remove & re-add
	st, remRes := call(http.MethodPost, "/api/v1/library/collections/"+blueID+"/members", "admin-token", map[string]any{
		"action": "remove", "itemIds": []string{extraIDs[len(extraIDs)-1]},
	})
	if st != http.StatusOK || int(remRes["updated"].(float64)) != 1 {
		t.Fatalf("explicit member remove failed: %d %v", st, remRes)
	}
	st, addRes := call(http.MethodPost, "/api/v1/library/collections/"+blueID+"/members", "admin-token", map[string]any{
		"action": "add", "itemIds": []string{extraIDs[len(extraIDs)-1]},
	})
	if st != http.StatusOK || int(addRes["updated"].(float64)) != 1 {
		t.Fatalf("explicit member add failed: %d %v", st, addRes)
	}

	// 5. Toggle ONLY showLibrary=false on Blue collection -> library catalog hides it, training catalog keeps it!
	st, _ = call(http.MethodPut, "/api/v1/questions/collections/"+blueID, "admin-token", map[string]any{
		"pathId": pathA, "subjectId": subjA, "name": "الأقسام الزرقاء المحدثة", "color": "blue",
		"showPractice": true, "showSkills": false, "showExams": true, "showMocks": false, "showLibrary": false,
	})
	if st != http.StatusOK {
		t.Fatalf("disable showLibrary failed: %d", st)
	}
	st, libCat := call(http.MethodGet, "/api/v1/questions/collection-catalog?pathId="+pathA+"&subjectId="+subjA+"&surface=library", "", nil)
	if st != http.StatusOK {
		t.Fatalf("library catalog failed: %d", st)
	}
	for _, c := range libCat["items"].([]any) {
		if c.(map[string]any)["id"] == blueID {
			t.Fatalf("blueID should be hidden from library catalog when showLibrary=false")
		}
	}
	st, trainCat := call(http.MethodGet, "/api/v1/questions/collection-catalog?pathId="+pathA+"&subjectId="+subjA+"&surface=training", "", nil)
	if st != http.StatusOK || len(trainCat["items"].([]any)) == 0 {
		t.Fatalf("training catalog should still include blueID: %d %v", st, trainCat)
	}
	st, hiddenRes := call(http.MethodGet, "/api/v1/learning-spaces/"+pathA+"/subjects/"+subjA+"/resources/library?collectionId="+blueID, "student-entitled", nil)
	if st != http.StatusOK || len(hiddenRes["items"].([]any)) != 0 {
		t.Fatalf("expected 0 items when showLibrary=false, got %v", hiddenRes)
	}
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	buf := [20]byte{}
	i := len(buf)
	for n > 0 {
		i--
		buf[i] = byte('0' + n%10)
		n /= 10
	}
	return string(buf[i:])
}

func verifySigV4Get(r *http.Request, accessKey, secretKey string, now time.Time) bool {
	if r.Method != http.MethodGet {
		return false
	}
	q := r.URL.Query()
	if q.Get("X-Amz-Algorithm") != "AWS4-HMAC-SHA256" || q.Get("X-Amz-SignedHeaders") != "host" {
		return false
	}
	cred := q.Get("X-Amz-Credential")
	amzDate := q.Get("X-Amz-Date")
	expiresStr := q.Get("X-Amz-Expires")
	gotSig := q.Get("X-Amz-Signature")
	if cred == "" || amzDate == "" || expiresStr == "" || gotSig == "" {
		return false
	}
	signedAt, err := time.Parse("20060102T150405Z", amzDate)
	if err != nil {
		return false
	}
	expSec, err := strconv.ParseInt(expiresStr, 10, 64)
	if err != nil || expSec <= 0 || now.After(signedAt.Add(time.Duration(expSec)*time.Second)) {
		return false
	}
	dateStamp := signedAt.Format("20060102")
	scope := dateStamp + "/auto/s3/aws4_request"
	if cred != accessKey+"/"+scope {
		return false
	}
	unsignedQ := url.Values{}
	for k, vals := range q {
		if k == "X-Amz-Signature" {
			continue
		}
		for _, v := range vals {
			unsignedQ.Add(k, v)
		}
	}
	canonicalReq := strings.Join([]string{
		http.MethodGet,
		r.URL.EscapedPath(),
		unsignedQ.Encode(),
		"host:" + r.Host + "\n",
		"host",
		"UNSIGNED-PAYLOAD",
	}, "\n")
	sum := sha256.Sum256([]byte(canonicalReq))
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		scope,
		hex.EncodeToString(sum[:]),
	}, "\n")
	hmacStep := func(key []byte, data string) []byte {
		m := hmac.New(sha256.New, key)
		_, _ = m.Write([]byte(data))
		return m.Sum(nil)
	}
	kDate := hmacStep([]byte("AWS4"+secretKey), dateStamp)
	kRegion := hmacStep(kDate, "auto")
	kService := hmacStep(kRegion, "s3")
	kSigning := hmacStep(kService, "aws4_request")
	expectedSig := hex.EncodeToString(hmacStep(kSigning, stringToSign))
	return hmac.Equal([]byte(gotSig), []byte(expectedSig))
}
