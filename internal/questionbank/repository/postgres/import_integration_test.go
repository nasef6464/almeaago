package postgres_test

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	mediaapp "github.com/nasef6464/almeaago/internal/media/application"
	mediadomain "github.com/nasef6464/almeaago/internal/media/domain"
	mediapg "github.com/nasef6464/almeaago/internal/media/repository/postgres"
	operationsrepo "github.com/nasef6464/almeaago/internal/operations/repository/postgres"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	questionpg "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
)

type noopMediaProvider struct{}

func (noopMediaProvider) Available() bool { return true }
func (noopMediaProvider) PresignPut(string, string, string, time.Duration) (mediadomain.UploadTarget, error) {
	return mediadomain.UploadTarget{}, nil
}
func (noopMediaProvider) Head(context.Context, string) (mediadomain.ObjectInfo, error) {
	return mediadomain.ObjectInfo{}, nil
}
func (noopMediaProvider) PublicURL(key string) string {
	return "https://cdn.example.test/" + key
}

func TestImportServiceWebPBatchPostgresRoundTrip(t *testing.T) {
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

	schema := fmt.Sprintf("import_test_%d", time.Now().UnixNano())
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
		pathID    = "20000000-0000-4000-8000-000000000001"
		subjectID = "20000000-0000-4000-8000-000000000002"
		skillID   = "20000000-0000-4000-8000-000000000003"
		assetID   = "30000000-0000-4000-8000-000000000001"
	)
	sum := sha256.Sum256([]byte("webp-binary-fixture"))
	imgHash := hex.EncodeToString(sum[:])
	objectKey := "questions/v2/QDR-QNT-BANK01-P004-Q07/" + imgHash + ".webp"

	if _, err = db.Exec(ctx, `
		INSERT INTO users (id, email, name, password_hash, status)
		VALUES ($1, 'import-admin@test.local', 'Import Admin', 'hash', 'active')
	`, adminID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `
		INSERT INTO paths (id, code, name)
		VALUES ($1, 'QDR', 'القدرات')
	`, pathID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `
		INSERT INTO subjects (id, path_id, code, name)
		VALUES ($1, $2, 'QNT', 'الكمي')
	`, subjectID, pathID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `
		INSERT INTO skills (id, subject_id, code, name, kind, status)
		VALUES ($1, $2, 'SKL-MAIN-1', 'المهارة الرئيسية', 'main', 'active')
	`, skillID, subjectID); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `
		INSERT INTO assets (id, object_key, public_url, mime_type, size_bytes, sha256, status, created_by, verified_at)
		VALUES ($1, $2, $3, 'image/webp', 2048, $4, 'active', $5, now())
	`, assetID, objectKey, "https://cdn.example.test/"+objectKey, imgHash, adminID); err != nil {
		t.Fatal(err)
	}

	auditWriter := operationsrepo.NewAuditWriter()
	qRepo := questionpg.New(db, auditWriter)
	mRepo := mediapg.New(db, auditWriter)
	mSvc := mediaapp.NewService(mRepo, noopMediaProvider{}, 5*1024*1024, 15*time.Minute)
	impSvc := questionapp.NewImportService(qRepo, mSvc, 15*time.Minute)

	actor := identity.User{ID: adminID, Email: "import-admin@test.local", Roles: []identity.Role{identity.RoleAdmin}}
	correctIdx := 2
	metaBytes, err := json.Marshal(map[string]any{
		"documentCode":          "BANK01",
		"sourceItemId":          "BANK01-PDF002-P004-N07",
		"imageHash":             imgHash,
		"pdfPageIndex":          2,
		"printedPageNumber":     4,
		"printedQuestionNumber": 7,
	})
	if err != nil {
		t.Fatal(err)
	}
	batchInput := questionapp.ImportBatchInput{
		BatchID: "BANK01-P004-BATCH-01",
		DryRun:  true,
		Items: []questionapp.ImportItemInput{
			{
				QuestionCode: "QDR-QNT-BANK01-P004-Q07",
				Version: questionapp.VersionInput{
					PathID:                 pathID,
					SubjectID:              subjectID,
					QuestionType:           "mcq",
					TextContent:            "سؤال مرفوع بصيغة WebP",
					ImageAssetID:           assetID,
					OptionsEmbeddedInImage: true,
					CorrectOptionIndex:     &correctIdx,
					Explanation:            "شرح سؤال الاستيراد",
					Difficulty:             "medium",
					SourceMeta:             metaBytes,
					SkillLinks: []questionapp.SkillLinkInput{
						{SkillID: skillID, RelationType: "main"},
					},
					Options: []questionapp.OptionInput{
						{Text: "أ"},
						{Text: "ب"},
						{Text: "ج"},
						{Text: "د"},
					},
				},
			},
		},
	}

	dryRes, err := impSvc.Import(ctx, actor, batchInput)
	if err != nil {
		t.Fatalf("dry-run import failed: %v", err)
	}
	if len(dryRes.Issues) != 0 || len(dryRes.Conflicts) != 0 || dryRes.Prepared != 1 || dryRes.Inserted != 0 {
		t.Fatalf("expected valid dry-run with 1 prepared and 0 issues/inserted, got %#v", dryRes)
	}

	batchInput.DryRun = false
	writeRes, err := impSvc.Import(ctx, actor, batchInput)
	if err != nil {
		t.Fatalf("write import failed: %v", err)
	}
	if writeRes.Status != "IMPORTED" || writeRes.Inserted != 1 {
		t.Fatalf("expected imported batch with 1 item, got %#v", writeRes)
	}

	var storedCode string
	var storedCorrect int
	var storedOptCount int
	var storedBatchStatus string
	var storedWorkflow string
	err = db.QueryRow(ctx, `
		SELECT q.question_code, v.correct_option_index,
		       (SELECT count(*) FROM question_options o WHERE o.question_id = q.id AND o.version = v.version),
		       b.status, q.workflow_status
		FROM questions q
		JOIN question_versions v ON v.question_id = q.id AND v.version = q.current_version
		JOIN question_import_batches b ON b.batch_id = $1
		WHERE q.question_code = 'QDR-QNT-BANK01-P004-Q07'
	`, batchInput.BatchID).Scan(&storedCode, &storedCorrect, &storedOptCount, &storedBatchStatus, &storedWorkflow)
	if err != nil {
		t.Fatal(err)
	}
	if storedCode != "QDR-QNT-BANK01-P004-Q07" || storedCorrect != 2 || storedOptCount != 4 || storedBatchStatus != "imported" || storedWorkflow != "pending_review" {
		t.Fatalf("unexpected persisted state: code=%s correct=%d opts=%d batch=%s workflow=%s", storedCode, storedCorrect, storedOptCount, storedBatchStatus, storedWorkflow)
	}

	textMeta, err := json.Marshal(map[string]any{
		"documentCode":          "BANK01",
		"sourceItemId":          "BANK01-TEXT-008",
		"printedPageNumber":     4,
		"printedQuestionNumber": 8,
	})
	if err != nil {
		t.Fatal(err)
	}
	textCorrect := 1
	textBatch := questionapp.ImportBatchInput{
		BatchID: "BANK01-P004-BATCH-02",
		DryRun:  true,
		Items: []questionapp.ImportItemInput{
			{
				QuestionCode: "QDR-QNT-BANK01-P004-Q08",
				Version: questionapp.VersionInput{
					PathID:             pathID,
					SubjectID:          subjectID,
					QuestionType:       "mcq",
					TextContent:        "سؤال نصي مستورد بدون صورة",
					CorrectOptionIndex: &textCorrect,
					Explanation:        "شرح السؤال النصي",
					Difficulty:         "medium",
					SourceMeta:         textMeta,
					SkillLinks:         []questionapp.SkillLinkInput{{SkillID: skillID, RelationType: "main"}},
					Options: []questionapp.OptionInput{
						{Text: "أ"}, {Text: "ب"}, {Text: "ج"}, {Text: "د"},
					},
				},
			},
		},
	}
	dryText, err := impSvc.Import(ctx, actor, textBatch)
	if err != nil || dryText.Status != "PASS" || dryText.Prepared != 1 || len(dryText.Issues) != 0 || len(dryText.Conflicts) != 0 {
		t.Fatalf("text-only dry-run failed: result=%#v err=%v", dryText, err)
	}
	textBatch.DryRun = false
	writeText, err := impSvc.Import(ctx, actor, textBatch)
	if err != nil || writeText.Status != "IMPORTED" || writeText.Inserted != 1 {
		t.Fatalf("text-only write failed: result=%#v err=%v", writeText, err)
	}
	var textHashNull bool
	var textPdfPageNull bool
	var textWorkflow string
	err = db.QueryRow(ctx, `
		SELECT q.image_hash IS NULL, q.source_pdf_page_index IS NULL, q.workflow_status
		FROM questions q WHERE q.question_code = 'QDR-QNT-BANK01-P004-Q08'
	`).Scan(&textHashNull, &textPdfPageNull, &textWorkflow)
	if err != nil {
		t.Fatal(err)
	}
	if !textHashNull || !textPdfPageNull || textWorkflow != "pending_review" {
		t.Fatalf("text-only import must store NULL image_hash/source_pdf_page_index and pending_review, got null=%v pdfNull=%v workflow=%s", textHashNull, textPdfPageNull, textWorkflow)
	}
}
