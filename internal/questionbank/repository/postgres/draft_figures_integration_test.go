package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"strings"
	"testing"
	"time"

	media "github.com/nasef6464/almeaago/internal/media/domain"
	mediarepo "github.com/nasef6464/almeaago/internal/media/repository/postgres"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestDraftFigureReleaseIsAtomicAndDoesNotBreakPinnedImagesPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	const (
		admin = "00000000-0000-0000-0000-000000000001"
		path  = "00000000-0000-0000-0000-000000000002"
		subj  = "00000000-0000-0000-0000-000000000003"
		skill = "00000000-0000-0000-0000-000000000004"
		old   = "00000000-0000-0000-0000-000000000005"
	)
	if _, err := db.Exec(ctx, `
  INSERT INTO users(id,email,name,password_hash) VALUES ('00000000-0000-0000-0000-000000000001','fixture@example.invalid','Fixture Admin','test');
  INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000002','P','Path');
  INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','S','Subject');
  INSERT INTO skills(id,subject_id,code,name,kind) VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','K','Skill','main');
 `); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO assets(id,object_key,public_url,mime_type,size_bytes,status)
         VALUES ($1::uuid,'questions/v2/fixture.webp','https://existing.example/fixture.webp','image/webp',10,'active')`, old); err != nil {
		t.Fatal(err)
	}
	repo := New(db, sectionAudit{})
	key := 0
	v := question.VersionCommand{PathID: path, SubjectID: subj, QuestionType: question.QuestionMCQ, TextContent: "approved fixture", ImageAssetID: old, Explanation: "safe local fixture", CorrectOptionIndex: &key, SourceMeta: json.RawMessage(`{}`), AIContext: json.RawMessage(`{}`), VoiceExplanation: json.RawMessage(`{}`), Options: []question.Option{{Index: 0, Text: "one"}, {Index: 1, Text: "two"}}, SkillLinks: []question.SkillLink{{SkillID: skill, RelationType: question.RelationMain}}}
	q, err := repo.Create(ctx, admin, question.CreateCommand{QuestionCode: "DRAFT-FIGURE-FIXTURE", OwnerType: question.OwnerPlatform, PathID: path, SubjectID: subj, SkillLinks: v.SkillLinks, Version: v})
	if err != nil {
		t.Fatal(err)
	}
	approveBaseline := func(questionID string) {
		t.Helper()
		if _, err := repo.SetWorkflow(ctx, admin, questionID, 1, question.WorkflowDraft, question.WorkflowPendingReview, "fixture"); err != nil {
			t.Fatal(err)
		}
		if _, err := repo.SetWorkflow(ctx, admin, questionID, 1, question.WorkflowPendingReview, question.WorkflowApproved, "fixture"); err != nil {
			t.Fatal(err)
		}
	}
	approveBaseline(q.ID)
	other, e := repo.Create(ctx, admin, question.CreateCommand{QuestionCode: "OTHER-FIXTURE", OwnerType: question.OwnerPlatform, PathID: path, SubjectID: subj, SkillLinks: v.SkillLinks, Version: v})
	if e != nil {
		t.Fatal(e)
	}
	approveBaseline(other.ID)
	digest := strings.Repeat("a", 64)
	// The approved legacy image can have the same bytes as either new asset.
	if _, err := db.Exec(ctx, `UPDATE assets SET sha256=$2 WHERE id=$1::uuid`, old, digest); err != nil {
		t.Fatal(err)
	}
	mr := mediarepo.New(db, sectionAudit{})
	register := func(qid string) media.Asset {
		t.Helper()
		a, err := mr.RegisterDraftFigure(ctx, admin, qid, 2, media.ReserveRequest{ObjectKey: media.DraftFigureScope(qid, 2) + digest + ".webp", MimeType: "image/webp", SHA256: digest, SizeBytes: 10})
		if err != nil || a.VerifiedAt == nil || a.PublicURL != "" || a.SHA256 != digest {
			t.Fatalf("scoped registration: %+v %v", a, err)
		}
		return a
	}
	a := register(q.ID)
	draft := a.ID
	if again := register(q.ID); again.ID != draft {
		t.Fatal("same binding and bytes should reuse the asset")
	}
	otherAsset := register(other.ID)
	if otherAsset.ID == draft {
		t.Fatal("distinct revisions reused a release identity")
	}
	if legacy, err := mr.FindLiveBySHA(ctx, digest); err != nil || legacy.ID != old {
		t.Fatalf("new scope changed legacy dedup: %+v %v", legacy, err)
	}
	unrelated := v
	unrelated.ImageAssetID = draft
	if _, e := repo.Create(ctx, admin, question.CreateCommand{QuestionCode: "THIRD-FIXTURE", OwnerType: question.OwnerPlatform, PathID: path, SubjectID: subj, SkillLinks: v.SkillLinks, Version: unrelated}); !errors.Is(e, question.ErrConflict) {
		t.Fatalf("create must not consume a revision-scoped figure: %v", e)
	}
	if _, e := repo.AppendVersion(ctx, admin, other.ID, 1, true, unrelated); !errors.Is(e, question.ErrConflict) {
		t.Fatalf("append must not consume an unrelated figure: %v", e)
	}
	otherVersion := v
	otherVersion.ImageAssetID = otherAsset.ID
	if _, e := repo.AppendVersion(ctx, admin, other.ID, 1, true, otherVersion); e != nil {
		t.Fatal(e)
	}

	step := func(n int, from, next question.WorkflowStatus) {
		t.Helper()
		if _, e := repo.SetWorkflow(ctx, admin, q.ID, n, from, next, "synthetic"); e != nil {
			t.Fatal(e)
		}
	}
	published := func(n int, url string) {
		t.Helper()
		p, e := repo.GetPublished(ctx, q.ID)
		if e != nil || p.CurrentVersion != n || p.Version.ImageURL != url {
			t.Fatalf("published %d %q %v", p.CurrentVersion, p.Version.ImageURL, e)
		}
	}
	stored := func(expect string) {
		t.Helper()
		var actual string
		if e := db.QueryRow(ctx, `SELECT COALESCE(public_url,'') FROM assets WHERE id=$1::uuid`, draft).Scan(&actual); e != nil || actual != expect {
			t.Fatalf("asset release flag %q expected %q err %v", actual, expect, e)
		}
	}
	v.ImageAssetID = draft
	v.Options[1].AssetID = draft
	v.TextContent = "new draft fixture"
	next, err := repo.AppendVersion(ctx, admin, q.ID, 1, true, v)
	if err != nil || next.CurrentVersion != 2 || next.WorkflowStatus != question.WorkflowPendingReview || next.Version.ImageURL != media.DraftFigurePath(draft) {
		t.Fatalf("admin draft missing: %+v %v", next, err)
	}
	stored("")
	published(1, "https://existing.example/fixture.webp")
	fail := New(db, failingPublicationAudit{})
	if _, err = fail.SetWorkflow(ctx, admin, q.ID, 2, question.WorkflowPendingReview, question.WorkflowApproved, "forced rollback"); !errors.Is(err, errPublicationAuditProbe) {
		t.Fatalf("forced rollback did not fire: %v", err)
	}
	stored("")
	published(1, "https://existing.example/fixture.webp")
	step(2, question.WorkflowPendingReview, question.WorkflowApproved)
	stored(media.DraftFigurePath(draft))
	var otherURL string
	if e := db.QueryRow(ctx, `SELECT COALESCE(public_url,'') FROM assets WHERE id=$1::uuid`, otherAsset.ID).Scan(&otherURL); e != nil || otherURL != "" {
		t.Fatalf("approval released a sibling draft with an identical digest: %q, %v", otherURL, e)
	}

	published(2, media.DraftFigurePath(draft))
	v.ImageAssetID = old
	v.Options[1].AssetID = ""
	v.TextContent = "next pending"
	if _, err = repo.AppendVersion(ctx, admin, q.ID, 2, true, v); err != nil {
		t.Fatal(err)
	}
	step(3, question.WorkflowPendingReview, question.WorkflowApproved)
	published(3, "https://existing.example/fixture.webp")
	stored(media.DraftFigurePath(draft))
	var pinned string
	if err = db.QueryRow(ctx, `SELECT a.public_url FROM question_versions v JOIN assets a ON a.id=v.image_asset_id WHERE v.question_id=$1::uuid AND v.version=2`, q.ID).Scan(&pinned); err != nil || pinned != media.DraftFigurePath(draft) {
		t.Fatalf("pinned v2 lost image: %q %v", pinned, err)
	}
	// A valid admin text correction must not require deleting a verified figure
	// from the same question or publishing the older revision first.
	otherVersion.TextContent = "corrected pending figure question"
	corrected, err := repo.AppendVersion(ctx, admin, other.ID, 2, true, otherVersion)
	if err != nil || corrected.CurrentVersion != 3 || corrected.WorkflowStatus != question.WorkflowPendingReview || corrected.Version.ImageAssetID == "" {
		t.Fatalf("pending revision text correction lost its same-question figure: %v", err)
	}
	if corrected.Version.ImageAssetID == otherAsset.ID {
		t.Fatal("the corrected revision must have an independent release identity")
	}
	storedAsset := func(id string, released bool) media.Asset {
		t.Helper()
		a, e := mr.Get(ctx, id)
		if e != nil || media.IsReleasedDraftFigure(a) != released {
			t.Fatalf("unexpected release state for %s: %v", id, e)
		}
		return a
	}
	alias3 := storedAsset(corrected.Version.ImageAssetID, false)
	if backing, e := mr.ResolveDraftFigureStorageKey(ctx, alias3); e != nil || backing != otherAsset.ObjectKey {
		t.Fatalf("pending alias did not resolve original bytes: %v", e)
	}
	replace := func(rev int, digest string) media.Asset {
		t.Helper()
		if e := mr.CheckDraftFigureTarget(ctx, other.ID, rev); e != nil {
			t.Fatalf("correction target %d denied: %v", rev, e)
		}
		a, e := mr.RegisterDraftFigure(ctx, admin, other.ID, rev, media.ReserveRequest{ObjectKey: media.DraftFigureScope(other.ID, rev) + digest + ".webp", MimeType: "image/webp", SHA256: digest, SizeBytes: 12})
		if e != nil {
			t.Fatal(e)
		}
		return a
	}
	if e := mr.CheckDraftFigureTarget(ctx, other.ID, 5); !errors.Is(e, media.ErrConflict) {
		t.Fatalf("stale expected version wasn't rejected: %v", e)
	}
	// Replacing the figure can be part of the same append while pending.
	fresh4 := replace(4, strings.Repeat("b", 64))
	otherVersion.ImageAssetID = fresh4.ID
	otherVersion.Options = append([]question.Option(nil), v.Options...)
	otherVersion.Options[1].AssetID = fresh4.ID
	corrected, err = repo.AppendVersion(ctx, admin, other.ID, 3, true, otherVersion)
	if err != nil || corrected.Version.ImageAssetID != fresh4.ID || corrected.Options[1].AssetID != fresh4.ID {
		t.Fatalf("pending replacement was not attached: %v", err)
	}
	if _, e := repo.SetWorkflow(ctx, admin, other.ID, 4, question.WorkflowPendingReview, question.WorkflowRejected, "synthetic review"); e != nil {
		t.Fatal(e)
	}
	rejectedReplacement := replace(5, strings.Repeat("c", 64))
	corrected, err = repo.AppendVersion(ctx, admin, other.ID, 4, true, otherVersion)
	if err != nil || corrected.WorkflowStatus != question.WorkflowRejected || corrected.Version.ImageAssetID == fresh4.ID || corrected.Version.ImageAssetID != corrected.Options[1].AssetID {
		t.Fatalf("rejected correction did not retain figure under a distinct release ID: %v", err)
	}
	alias5 := storedAsset(corrected.Version.ImageAssetID, false)
	if _, e := repo.SetWorkflow(ctx, admin, other.ID, 5, question.WorkflowRejected, question.WorkflowPendingReview, "synthetic review"); e != nil {
		t.Fatal(e)
	}
	if _, e := repo.SetWorkflow(ctx, admin, other.ID, 5, question.WorkflowPendingReview, question.WorkflowApproved, "synthetic review"); e != nil {
		t.Fatal(e)
	}
	storedAsset(otherAsset.ID, false)
	storedAsset(alias3.ID, false)
	storedAsset(fresh4.ID, false)
	storedAsset(rejectedReplacement.ID, false)
	storedAsset(alias5.ID, true)
	if otherVersion.Options[1].AssetID != fresh4.ID {
		t.Fatal("repo mutated caller command options")
	}
	otherVersion.ImageAssetID = alias5.ID
	otherVersion.Options[1].AssetID = alias5.ID
	latest, e := repo.AppendVersion(ctx, admin, other.ID, 5, true, otherVersion)
	if e != nil || latest.WorkflowStatus != question.WorkflowPendingReview || latest.Version.ImageAssetID == alias5.ID || latest.Version.ImageAssetID != latest.Options[1].AssetID {
		t.Fatalf("approved image could not be retained on unapproved revision: %v", e)
	}
	alias6 := storedAsset(latest.Version.ImageAssetID, false)
	if backing, e := mr.ResolveDraftFigureStorageKey(ctx, alias6); e != nil || backing != fresh4.ObjectKey {
		t.Fatalf("alias chain did not resolve directly to verified bytes: %v", e)
	}
	if pp, e := repo.GetPublished(ctx, other.ID); e != nil || pp.CurrentVersion != 5 || pp.Version.ImageURL != media.DraftFigurePath(alias5.ID) {
		t.Fatalf("older published figure failed pinned continuity: %v", e)
	}
	storedAsset(alias5.ID, true)
	if _, err = repo.AppendVersion(ctx, admin, other.ID, 6, true, otherVersion); !errors.Is(err, question.ErrConflict) {
		t.Fatalf("superseded version was accepted as a current binding: %v", err)
	}
	if _, e := repo.SetWorkflow(ctx, admin, other.ID, 6, question.WorkflowPendingReview, question.WorkflowRejected, "synthetic review"); e != nil {
		t.Fatal(e)
	}
	fresh7 := replace(7, strings.Repeat("d", 64))
	otherVersion.ImageAssetID = fresh7.ID
	otherVersion.Options[1].AssetID = fresh7.ID
	replacement, e := repo.AppendVersion(ctx, admin, other.ID, 6, true, otherVersion)
	if e != nil || replacement.WorkflowStatus != question.WorkflowRejected || replacement.Version.ImageAssetID != fresh7.ID || replacement.Options[1].AssetID != fresh7.ID {
		t.Fatalf("rejected head did not attach corrective upload: %v", e)
	}
	storedAsset(fresh7.ID, false)

	migration := "../../../../migrations/000095_private_draft_figure_scope.down.sql"
	sql, e := os.ReadFile(migration)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = db.Exec(ctx, string(sql)); e == nil {
		t.Fatal("down migration must refuse while logical assets exist")
	}

}

func TestDraftFigureMigrationDownOnEmptyDraftNamespacePostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	applyPublicationTestMigration(t, ctx, db, "../../../../migrations/000095_private_draft_figure_scope.down.sql")
	var hasLegacyIndex, hasAliases bool
	if err := db.QueryRow(ctx, `SELECT to_regclass(format('%I.%I', current_schema(), 'assets_sha256_live_unique_idx')) IS NOT NULL, to_regclass(format('%I.%I', current_schema(), 'draft_figure_storage_aliases')) IS NOT NULL`).Scan(&hasLegacyIndex, &hasAliases); err != nil || !hasLegacyIndex || hasAliases {
		t.Fatalf("unsafe empty down migration: %v", err)
	}
	applyPublicationTestMigration(t, ctx, db, "../../../../migrations/000095_private_draft_figure_scope.up.sql")
}

// Prove the guard runs after the old writer has drained, not before its row
// becomes visible. The fixture uses the disposable test schema only.
func TestDraftFigureMigrationDownWaitsForWriterBeforeGuardPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	sql, err := os.ReadFile("../../../../migrations/000095_private_draft_figure_scope.down.sql")
	if err != nil {
		t.Fatal(err)
	}
	writer, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = writer.Rollback(context.Background()) }()
	key := media.DraftFigureScope("00000000-0000-0000-0000-000000000111", 2) + strings.Repeat("a", 64) + ".webp"
	if _, err = writer.Exec(ctx, `INSERT INTO assets(object_key,mime_type,size_bytes,sha256,verified_at) VALUES($1,'image/webp',12,$2,now())`, key, strings.Repeat("a", 64)); err != nil {
		t.Fatal(err)
	}
	down, err := db.Acquire(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer down.Release()
	pid := down.Conn().PgConn().PID()
	finished := make(chan error, 1)
	go func() { _, e := down.Exec(ctx, string(sql)); finished <- e }()
	ticker := time.NewTicker(10 * time.Millisecond)
	defer ticker.Stop()
	waiting := false
	for !waiting {
		select {
		case e := <-finished:
			t.Fatalf("down returned before the active writer drained: %v", e)
		case <-ctx.Done():
			t.Fatal("down never waited for active writer")
		case <-ticker.C:
			if err := db.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM pg_locks WHERE relation=to_regclass(format('%I.%I',current_schema(),'assets')) AND pid=$1 AND NOT granted)`, pid).Scan(&waiting); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := writer.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	if e := <-finished; e == nil || !strings.Contains(e.Error(), "draft figures exist") {
		t.Fatalf("down did not see the committed scoped asset: %v", e)
	}
	if _, err := down.Exec(ctx, "ROLLBACK"); err != nil {
		t.Fatal(err)
	}
	var preserved bool
	if err := db.QueryRow(ctx, `SELECT to_regclass(format('%I.%I',current_schema(),'draft_figure_storage_aliases')) IS NOT NULL AND EXISTS(SELECT 1 FROM assets WHERE object_key=$1)`, key).Scan(&preserved); err != nil || !preserved {
		t.Fatalf("guard failure did not preserve schema and scoped asset: %v", err)
	}
}
