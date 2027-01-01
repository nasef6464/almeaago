package application

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	media "github.com/nasef6464/almeaago/internal/media/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type importRepoStub struct {
	conflicts      []question.ImportConflict
	issues         []question.ImportIssue
	written        []question.ImportCommand
	preflightHash  string
	preflightSaved bool
}

func (r *importRepoStub) ImportConflicts(context.Context, []string, []string, []string) ([]question.ImportConflict, error) {
	return r.conflicts, nil
}

func (r *importRepoStub) ValidateImportBatch(context.Context, []question.ImportCommand) ([]question.ImportIssue, error) {
	return r.issues, nil
}

func (r *importRepoStub) SaveImportPreflight(
	_ context.Context,
	_ string,
	_ string,
	manifestHash string,
	_ int,
	_ question.ImportResult,
	_ time.Time,
) error {
	r.preflightHash = manifestHash
	r.preflightSaved = true
	return nil
}

func (r *importRepoStub) WriteImportBatch(
	_ context.Context,
	actor, batchID, manifestHash string,
	commands []question.ImportCommand,
) (question.ImportBatch, error) {
	if !r.preflightSaved || r.preflightHash != manifestHash {
		return question.ImportBatch{}, question.ErrImportPreflight
	}
	r.preflightSaved = false
	r.written = append([]question.ImportCommand(nil), commands...)
	items := make([]question.ImportedQuestion, 0, len(commands))
	for index, command := range commands {
		items = append(items, question.ImportedQuestion{
			ID:             "question-" + string(rune('1'+index)),
			QuestionCode:   command.Create.QuestionCode,
			WorkflowStatus: question.WorkflowDraft,
		})
	}
	return question.ImportBatch{
		BatchID:        batchID,
		Status:         "imported",
		RequestedCount: len(commands),
		InsertedCount:  len(commands),
		CreatedBy:      actor,
		ManifestHash:   manifestHash,
		Questions:      items,
	}, nil
}

func (r *importRepoStub) GetImportBatch(context.Context, string) (question.ImportBatch, error) {
	return question.ImportBatch{}, nil
}

func (r *importRepoStub) RollbackImportBatch(context.Context, string, string) (question.ImportBatch, error) {
	return question.ImportBatch{}, nil
}

type importMediaStub struct {
	assets map[string]media.Asset
}

func (m importMediaStub) Get(_ context.Context, _ identity.User, assetID string) (media.Asset, error) {
	asset, ok := m.assets[assetID]
	if !ok {
		return media.Asset{}, media.ErrNotFound
	}
	return asset, nil
}

func importAdmin() identity.User {
	return identity.User{ID: "11111111-1111-7111-8111-111111111111", Roles: []identity.Role{identity.RoleAdmin}}
}

func validImportItem(hash string) ImportItemInput {
	correct := 1
	source, _ := json.Marshal(map[string]any{
		"documentCode":          "DOC1",
		"sourceItemId":          "DOC1-PDF004-P012-N03",
		"imageHash":             hash,
		"pdfPageIndex":          4,
		"printedPageNumber":     12,
		"printedQuestionNumber": 3,
	})
	return ImportItemInput{
		QuestionCode: "QDR-QNT-DOC1-P012-Q03",
		Version: VersionInput{
			PathID:             "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
			SubjectID:          "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
			QuestionType:       question.QuestionMCQ,
			ImageAssetID:       "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
			ImageAlt:           "صورة السؤال",
			CorrectOptionIndex: &correct,
			Explanation:        "شرح",
			SourceMeta:         source,
			Options:            []OptionInput{{Text: "A"}, {Text: "B"}},
			SkillLinks:         []SkillLinkInput{{SkillID: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", RelationType: question.RelationMain}},
		},
	}
}

func importServiceFixture(hash string) (*ImportService, *importRepoStub) {
	repo := &importRepoStub{}
	mediaResolver := importMediaStub{assets: map[string]media.Asset{
		"dddddddd-dddd-4ddd-8ddd-dddddddddddd": {
			ID: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", Status: media.StatusActive, MimeType: "image/webp",
			SHA256: hash, ObjectKey: "questions/v2/QDR-QNT-DOC1-P012-Q03/" + hash + ".webp",
		},
	}}
	return NewImportService(repo, mediaResolver, 30*time.Minute), repo
}

func TestImportRequiresSuccessfulMatchingDryRunBeforeWrite(t *testing.T) {
	hash := strings.Repeat("a", 64)
	service, repo := importServiceFixture(hash)
	input := ImportBatchInput{BatchID: "BATCH-001", Items: []ImportItemInput{validImportItem(hash)}}

	if _, err := service.Import(context.Background(), importAdmin(), input); !errors.Is(err, ErrDryRunRequired) {
		t.Fatalf("expected dry-run requirement, got %v", err)
	}
	if len(repo.written) != 0 {
		t.Fatal("write must not happen before matching dry run")
	}

	input.DryRun = true
	result, err := service.Import(context.Background(), importAdmin(), input)
	if err != nil || result.Status != "PASS" || !repo.preflightSaved {
		t.Fatalf("expected durable PASS dry run, result=%#v err=%v", result, err)
	}

	input.DryRun = false
	result, err = service.Import(context.Background(), importAdmin(), input)
	if err != nil {
		t.Fatalf("unexpected write error: %v", err)
	}
	if result.Status != "IMPORTED" || len(repo.written) != 1 {
		t.Fatalf("unexpected import result=%#v written=%d", result, len(repo.written))
	}
	if repo.written[0].Create.Version.Source != "imported" || repo.written[0].Create.OwnerType != question.OwnerPlatform {
		t.Fatalf("import must force platform draft/imported semantics: %#v", repo.written[0])
	}
}

func TestImportDryRunRejectsQuestionNotReadyForReview(t *testing.T) {
	hash := strings.Repeat("a", 64)
	service, repo := importServiceFixture(hash)
	item := validImportItem(hash)
	item.Version.Explanation = ""
	result, err := service.Import(context.Background(), importAdmin(), ImportBatchInput{
		BatchID: "BATCH-READY-001", DryRun: true, Items: []ImportItemInput{item},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Status != "INVALID" || len(result.Issues) != 1 || result.Issues[0].Code != "NOT_READY_FOR_REVIEW" {
		t.Fatalf("expected NOT_READY_FOR_REVIEW before review, got %#v", result)
	}
	if repo.preflightSaved || len(repo.written) != 0 {
		t.Fatal("a question missing the required image explanation must not be saved or written")
	}
}

func TestImportAcceptsGeneralSubjectPrefixAndTextOnlyQuestion(t *testing.T) {
	hash := strings.Repeat("a", 64)
	service, repo := importServiceFixture(hash)
	item := validImportItem(hash)
	var sourceMeta map[string]any
	if err := json.Unmarshal(item.Version.SourceMeta, &sourceMeta); err != nil {
		t.Fatalf("unmarshal source metadata: %v", err)
	}
	delete(sourceMeta, "imageHash")
	delete(sourceMeta, "pdfPageIndex")
	sourceMeta["sourceItemId"] = "TEXT-SOURCE-001"
	item.Version.SourceMeta, _ = json.Marshal(sourceMeta)
	item.QuestionCode = "VRB-ENG-DOC1-P012-Q03"
	item.Version.TextContent = "ما ناتج ٢ + ٢؟"
	item.Version.ImageAssetID = ""
	input := ImportBatchInput{BatchID: "BATCH-TEXT-001", DryRun: true, Items: []ImportItemInput{item}}
	result, err := service.Import(context.Background(), importAdmin(), input)
	if err != nil || result.Status != "PASS" || result.Prepared != 1 || !repo.preflightSaved {
		t.Fatalf("text-only import dry run: result=%#v err=%v", result, err)
	}
	input.DryRun = false
	result, err = service.Import(context.Background(), importAdmin(), input)
	if err != nil || result.Status != "IMPORTED" || len(repo.written) != 1 {
		t.Fatalf("text-only import write: result=%#v err=%v written=%d", result, err, len(repo.written))
	}
	if got := repo.written[0].Create; got.QuestionCode != item.QuestionCode || got.Version.TextContent != item.Version.TextContent || got.Version.ImageAssetID != "" {
		t.Fatalf("unexpected written text-only command: %#v", got)
	}
	if got := repo.written[0].Provenance.ImageHash; got != "" {
		t.Fatalf("text-only import must not require or invent imageHash, got %q", got)
	}
	if got := repo.written[0].Provenance; got.PDFPageIndex != 0 || got.SourceItemID != "TEXT-SOURCE-001" {
		t.Fatalf("text-only import must keep PDF coordinates optional and preserve sourceItemId, got %#v", got)
	}
}

func TestImportRequiresImageHashForImageQuestion(t *testing.T) {
	hash := strings.Repeat("d", 64)
	service, _ := importServiceFixture(hash)
	item := validImportItem(hash)
	var sourceMeta map[string]any
	if err := json.Unmarshal(item.Version.SourceMeta, &sourceMeta); err != nil {
		t.Fatalf("unmarshal source metadata: %v", err)
	}
	delete(sourceMeta, "imageHash")
	item.Version.SourceMeta, _ = json.Marshal(sourceMeta)
	result, err := service.Import(context.Background(), importAdmin(), ImportBatchInput{
		BatchID: "BATCH-IMAGE-NOHASH", DryRun: true, Items: []ImportItemInput{item},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Status != "INVALID" || len(result.Issues) != 1 || result.Issues[0].Code != "INVALID_SOURCE_IDENTITY" {
		t.Fatalf("image question without imageHash must be rejected: %#v", result)
	}
}

func TestImportDryRunDigestRejectsChangedPayload(t *testing.T) {
	hash := strings.Repeat("b", 64)
	service, _ := importServiceFixture(hash)
	input := ImportBatchInput{BatchID: "BATCH-002", DryRun: true, Items: []ImportItemInput{validImportItem(hash)}}
	if _, err := service.Import(context.Background(), importAdmin(), input); err != nil {
		t.Fatalf("dry run failed: %v", err)
	}
	input.DryRun = false
	input.Items[0].Version.Explanation = "changed after dry run"
	if _, err := service.Import(context.Background(), importAdmin(), input); !errors.Is(err, ErrDryRunRequired) {
		t.Fatalf("expected changed payload to require a new dry run, got %v", err)
	}
}

func TestImportRejectsCanonicalIdentityMismatch(t *testing.T) {
	hash := strings.Repeat("c", 64)
	service, _ := importServiceFixture(hash)
	item := validImportItem(hash)
	item.QuestionCode = "QDR-QNT-DOC1-P012-Q04"
	result, err := service.Import(context.Background(), importAdmin(), ImportBatchInput{
		BatchID: "BATCH-003", DryRun: true, Items: []ImportItemInput{item},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Status != "INVALID" || len(result.Issues) != 1 || result.Issues[0].Code != "QUESTION_CODE_MISMATCH" {
		t.Fatalf("unexpected result: %#v", result)
	}
}

func TestImportRejectsUnverifiedOrMismatchedImageAsset(t *testing.T) {
	hash := strings.Repeat("d", 64)
	service, _ := importServiceFixture(hash)
	item := validImportItem(hash)
	item.Version.ImageAssetID = "missing"
	result, err := service.Import(context.Background(), importAdmin(), ImportBatchInput{
		BatchID: "BATCH-004", DryRun: true, Items: []ImportItemInput{item},
	})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if result.Status != "INVALID" || len(result.Issues) != 1 || result.Issues[0].Code != "MEDIA_NOT_VERIFIED" {
		t.Fatalf("unexpected result: %#v", result)
	}
}

func TestImportRejectsNonAdmin(t *testing.T) {
	hash := strings.Repeat("e", 64)
	service, _ := importServiceFixture(hash)
	_, err := service.Import(context.Background(), identity.User{ID: "teacher-1", Roles: []identity.Role{identity.RoleTeacher}}, ImportBatchInput{
		BatchID: "BATCH-005", DryRun: true, Items: []ImportItemInput{validImportItem(hash)},
	})
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}
}

func TestImportValidatesSourcePageProvenanceAndCropBounds(t *testing.T) {
	hash := strings.Repeat("f", 64)
	pdfHash := strings.Repeat("a", 64)
	pageHash := strings.Repeat("b", 64)
	mediaStub := importMediaStub{assets: map[string]media.Asset{
		"dddddddd-dddd-4ddd-8ddd-dddddddddddd": {
			ID:        "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
			Status:    media.StatusActive,
			MimeType:  "image/webp",
			SHA256:    hash,
			ObjectKey: "questions/v2/QDR-QNT-DOC1-P012-Q03/" + hash + ".webp",
		},
		"eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee": {
			ID:        "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
			Status:    media.StatusActive,
			MimeType:  "application/pdf",
			SHA256:    pdfHash,
			ObjectKey: "question-sources/v2/SRC-PAGE-DOC1-P012/" + pdfHash + ".pdf",
			PublicURL: "",
		},
		"ffffffff-ffff-4fff-8fff-ffffffffffff": {
			ID:        "ffffffff-ffff-4fff-8fff-ffffffffffff",
			Status:    media.StatusActive,
			MimeType:  "application/pdf",
			SHA256:    pdfHash,
			ObjectKey: "question-sources/v2/SRC-PAGE-DOC1-P012/" + pdfHash + ".pdf",
			PublicURL: "https://cdn.example.test/leaked.pdf",
		},
	}}
	service := NewImportService(&importRepoStub{}, mediaStub, time.Hour)

	buildItem := func(extra map[string]any) ImportItemInput {
		item := validImportItem(hash)
		meta := map[string]any{
			"documentCode":            "DOC1",
			"sourceItemId":            "DOC1-PDF004-P012-N03",
			"imageHash":               hash,
			"pdfPageIndex":            4,
			"printedPageNumber":       12,
			"printedQuestionNumber":   3,
			"sourcePageAssetId":       "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
			"sourcePageArchiveSha256": pdfHash,
			"sourcePdfSha256":         pdfHash,
			"sourcePageSha256":        pageHash,
			"pdfPageNumber":           2,
			"pdfPageCount":            2,
			"sourcePageWidth":         400,
			"sourcePageHeight":        280,
			"cropRect":                map[string]int{"x": 10, "y": 10, "w": 120, "h": 80},
		}
		for k, v := range extra {
			meta[k] = v
		}
		item.Version.SourceMeta, _ = json.Marshal(meta)
		return item
	}

	// Valid provenance passes
	passRes, err := service.Import(context.Background(), importAdmin(), ImportBatchInput{
		BatchID: "BATCH-PROV-OK", DryRun: true, Items: []ImportItemInput{buildItem(nil)},
	})
	if err != nil || passRes.Status != "PASS" {
		t.Fatalf("expected PASS with valid provenance, got err=%v res=%#v", err, passRes)
	}

	// Out-of-bounds cropRect fails
	oobRes, _ := service.Import(context.Background(), importAdmin(), ImportBatchInput{
		BatchID: "BATCH-PROV-OOB", DryRun: true, Items: []ImportItemInput{
			buildItem(map[string]any{"cropRect": map[string]int{"x": 350, "y": 10, "w": 100, "h": 80}}),
		},
	})
	if len(oobRes.Issues) != 1 || oobRes.Issues[0].Code != "CROP_RECT_OUT_OF_BOUNDS" {
		t.Fatalf("expected CROP_RECT_OUT_OF_BOUNDS, got %#v", oobRes)
	}

	// Public sourcePageAssetId fails closed
	pubRes, _ := service.Import(context.Background(), importAdmin(), ImportBatchInput{
		BatchID: "BATCH-PROV-PUB", DryRun: true, Items: []ImportItemInput{
			buildItem(map[string]any{"sourcePageAssetId": "ffffffff-ffff-4fff-8fff-ffffffffffff"}),
		},
	})
	if len(pubRes.Issues) != 1 || pubRes.Issues[0].Code != "SOURCE_PAGE_MEDIA_INVALID" {
		t.Fatalf("expected SOURCE_PAGE_MEDIA_INVALID, got %#v", pubRes)
	}

	// Mismatched archive sha256 fails closed
	shaRes, _ := service.Import(context.Background(), importAdmin(), ImportBatchInput{
		BatchID: "BATCH-PROV-SHA", DryRun: true, Items: []ImportItemInput{
			buildItem(map[string]any{"sourcePageArchiveSha256": strings.Repeat("c", 64)}),
		},
	})
	if len(shaRes.Issues) != 1 || shaRes.Issues[0].Code != "SOURCE_ARCHIVE_HASH_CONFLICT" {
		t.Fatalf("expected SOURCE_ARCHIVE_HASH_CONFLICT, got %#v", shaRes)
	}

	// Mismatched cropWidth/cropHeight vs cropRect fails closed
	dimRes, _ := service.Import(context.Background(), importAdmin(), ImportBatchInput{
		BatchID: "BATCH-PROV-DIM", DryRun: true, Items: []ImportItemInput{
			buildItem(map[string]any{"cropWidth": 999, "cropHeight": 80}),
		},
	})
	if len(dimRes.Issues) != 1 || dimRes.Issues[0].Code != "CROP_DIMENSIONS_MISMATCH" {
		t.Fatalf("expected CROP_DIMENSIONS_MISMATCH, got %#v", dimRes)
	}
}

type importSnapshotStub struct {
	value string
	calls int
	err   error
}

func (s *importSnapshotStub) AdminSnapshot(context.Context) (string, error) {
	s.calls++
	return s.value, s.err
}

func TestImportRequiresCurrentTaxonomySnapshotAndBindsItToDryRun(t *testing.T) {
	hash := strings.Repeat("a", 64)
	service, repo := importServiceFixture(hash)
	snapshot := &importSnapshotStub{value: "tax-v1-current"}
	service.SetTaxonomySnapshotter(snapshot)
	item := validImportItem(hash)
	base := ImportBatchInput{BatchID: "BATCH-SNAPSHOT-001", DryRun: true, Items: []ImportItemInput{item}}

	res, err := service.Import(context.Background(), importAdmin(), base)
	if err != nil || res.Status != "INVALID" || len(res.Issues) != 1 || res.Issues[0].Code != "TAXONOMY_SNAPSHOT_MISMATCH" || res.Issues[0].Index != -1 {
		t.Fatalf("missing snapshot must be rejected: result=%#v err=%v", res, err)
	}
	if repo.preflightSaved {
		t.Fatal("missing snapshot must not save a preflight")
	}

	stale := base
	stale.TaxonomySnapshot = "tax-v1-old"
	res, err = service.Import(context.Background(), importAdmin(), stale)
	if err != nil || res.Status != "INVALID" || len(res.Issues) != 1 || res.Issues[0].Code != "TAXONOMY_SNAPSHOT_MISMATCH" {
		t.Fatalf("stale snapshot must be rejected: result=%#v err=%v", res, err)
	}
	if snapshot.calls != 2 {
		t.Fatalf("expected one server snapshot lookup per import attempt, got %d", snapshot.calls)
	}

	valid := base
	valid.TaxonomySnapshot = "tax-v1-current"
	res, err = service.Import(context.Background(), importAdmin(), valid)
	if err != nil || res.Status != "PASS" || !repo.preflightSaved {
		t.Fatalf("matching snapshot should dry-run pass: result=%#v err=%v", res, err)
	}

	// A taxonomy edit invalidates the preflight even when the same manifest is sent.
	snapshot.value = "tax-v1-next"
	write := valid
	write.DryRun = false
	res, err = service.Import(context.Background(), importAdmin(), write)
	if err != nil || res.Status != "INVALID" || len(res.Issues) != 1 || res.Issues[0].Code != "TAXONOMY_SNAPSHOT_MISMATCH" {
		t.Fatalf("taxonomy change must block write: result=%#v err=%v", res, err)
	}
	if len(repo.written) != 0 {
		t.Fatal("snapshot mismatch must not write")
	}
}

func TestImportDigestBindsTaxonomySnapshot(t *testing.T) {
	hash := strings.Repeat("a", 64)
	service, repo := importServiceFixture(hash)
	input := ImportBatchInput{BatchID: "BATCH-SNAPSHOT-DIGEST", DryRun: true, TaxonomySnapshot: "tax-v1-a", Items: []ImportItemInput{validImportItem(hash)}}
	if result, err := service.Import(context.Background(), importAdmin(), input); err != nil || result.Status != "PASS" {
		t.Fatalf("dry run with snapshot should pass: result=%#v err=%v", result, err)
	}
	write := input
	write.DryRun = false
	write.TaxonomySnapshot = "tax-v1-b"
	if _, err := service.Import(context.Background(), importAdmin(), write); !errors.Is(err, ErrDryRunRequired) {
		t.Fatalf("changed snapshot must require a new dry run, got %v", err)
	}
	if len(repo.written) != 0 {
		t.Fatal("changed snapshot must not write")
	}
	write.TaxonomySnapshot = "tax-v1-a"
	if result, err := service.Import(context.Background(), importAdmin(), write); err != nil || result.Status != "IMPORTED" {
		t.Fatalf("matching snapshot should write: result=%#v err=%v", result, err)
	}
}

func TestRepeatedImagesPolicyAndIdentity(t *testing.T) {
	hash := strings.Repeat("a", 64)
	svc, repo := importServiceFixture(hash)
	first, second := validImportItem(hash), validImportItem(hash)
	second.QuestionCode = "QDR-QNT-DOC1-P012-Q04"
	second.Version.ImageAssetID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
	second.Version.SourceMeta = json.RawMessage(strings.NewReplacer("N03", "N04", "Number\":3", "Number\":4").Replace(string(second.Version.SourceMeta)))
	svc.media.(importMediaStub).assets[second.Version.ImageAssetID] = media.Asset{ID: second.Version.ImageAssetID, Status: media.StatusActive, MimeType: "image/webp", SHA256: hash, ObjectKey: "questions/v2/" + second.QuestionCode + "/" + hash + ".webp"}
	in := ImportBatchInput{BatchID: "BATCH-001", DryRun: true, Items: []ImportItemInput{first, second}}
	check := func(code string) {
		t.Helper()
		got, err := svc.Import(context.Background(), importAdmin(), in)
		if err != nil || (code != "" && (len(got.Issues) == 0 || got.Issues[0].Code != code)) || (code == "" && len(got.Issues) != 0) {
			t.Fatalf("want %s: %#v %v", code, got, err)
		}
	}
	check("DUPLICATE_IMAGE_HASH")
	in.AllowRepeatedImages = true
	check("")
	in.DryRun = false
	check("")
	if len(repo.written) != 2 {
		t.Fatal("expected both rows")
	}
	in.DryRun = true
	in.Items[1] = first
	check("DUPLICATE_QUESTION_CODE")
}
func TestOptionByteLimit(t *testing.T) {
	for _, unit := range []string{"a", "س"} {
		for _, n := range []int{19999, 20000, 20001} {
			v := validImportItem(strings.Repeat("a", 64)).Version
			v.Options[0].Text = strings.Repeat(unit, n/len(unit)) + strings.Repeat("a", n%len(unit))
			_, err := normalizeVersion(v)
			if n <= 20000 && err != nil || n > 20000 && !errors.Is(err, ErrOptionTooLong) {
				t.Fatalf("%s %d: %v", unit, n, err)
			}
		}
	}
}
