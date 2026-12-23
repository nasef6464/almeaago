package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	media "github.com/nasef6464/almeaago/internal/media/domain"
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
		draft = "00000000-0000-0000-0000-000000000006"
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
 VALUES ($1::uuid,'questions/v2/fixture.webp','https://existing.example/fixture.webp','image/webp',10,'active'),($2::uuid,$3,NULL,'image/webp',10,'active')`, old, draft, media.DraftFigurePrefix+"fixture.webp"); err != nil {
		t.Fatal(err)
	}
	repo := New(db, sectionAudit{})
	key := 0
	v := question.VersionCommand{PathID: path, SubjectID: subj, QuestionType: question.QuestionMCQ, TextContent: "approved fixture", ImageAssetID: old, Explanation: "safe local fixture", CorrectOptionIndex: &key, SourceMeta: json.RawMessage(`{}`), AIContext: json.RawMessage(`{}`), VoiceExplanation: json.RawMessage(`{}`), Options: []question.Option{{Index: 0, Text: "one"}, {Index: 1, Text: "two"}}, SkillLinks: []question.SkillLink{{SkillID: skill, RelationType: question.RelationMain}}}
	q, err := repo.Create(ctx, admin, question.CreateCommand{QuestionCode: "DRAFT-FIGURE-FIXTURE", OwnerType: question.OwnerPlatform, PathID: path, SubjectID: subj, SkillLinks: v.SkillLinks, Version: v})
	if err != nil {
		t.Fatal(err)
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
	step(1, question.WorkflowDraft, question.WorkflowPendingReview)
	step(1, question.WorkflowPendingReview, question.WorkflowApproved)
	v.ImageAssetID = draft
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
	published(2, media.DraftFigurePath(draft))
	v.ImageAssetID = old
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
}
