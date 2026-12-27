package postgres

import (
	"context"
	"encoding/json"
	"errors"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	"testing"
	"time"
)

func TestWrittenFigureRemovalConflictProbe(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	const admin = "00000000-0000-4000-8000-000000000011"
	const path = "00000000-0000-4000-8000-000000000012"
	const subject = "00000000-0000-4000-8000-000000000013"
	const main = "00000000-0000-4000-8000-000000000014"
	const sub = "00000000-0000-4000-8000-000000000015"
	const asset = "00000000-0000-4000-8000-000000000016"
	_, err := db.Exec(ctx, `
 INSERT INTO users(id,email,name,password_hash) VALUES ('00000000-0000-4000-8000-000000000011','fixture@example.invalid','Synthetic','test');
 INSERT INTO paths(id,code,name) VALUES ('00000000-0000-4000-8000-000000000012','P','Path');
 INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000012','S','Subject');
 INSERT INTO skills(id,subject_id,code,name,kind) VALUES ('00000000-0000-4000-8000-000000000014','00000000-0000-4000-8000-000000000013','M','Main','main');
 INSERT INTO assets(id,object_key,mime_type,size_bytes,status,public_url) VALUES ('00000000-0000-4000-8000-000000000016','fixture/old.webp','image/webp',1,'active','https://example.invalid/old.webp');`)
	if err != nil {
		t.Fatal(err)
	}
	key := 0
	v1 := question.VersionCommand{PathID: path, SubjectID: subject, QuestionType: question.QuestionMCQ, TextContent: "old synthetic image", ImageAssetID: asset, ImageAlt: "old fixture", OptionsEmbeddedInImage: true, CorrectOptionIndex: &key, SourceMeta: json.RawMessage("{}"), AIContext: json.RawMessage("{}"), VoiceExplanation: json.RawMessage("{}"), Options: []question.Option{{Index: 0, Text: "A"}, {Index: 1, Text: "B"}}, SkillLinks: []question.SkillLink{{SkillID: main, RelationType: question.RelationMain}}}
	v2 := v1
	v2.TextContent = "corrected text fixture"
	v2.ImageAssetID = ""
	v2.ImageAlt = ""
	v2.OptionsEmbeddedInImage = false
	repo := New(db, sectionAudit{})
	create := func(code string, approve bool) question.Question {
		t.Helper()
		q, e := repo.Create(ctx, admin, question.CreateCommand{QuestionCode: code, OwnerType: question.OwnerPlatform, PathID: path, SubjectID: subject, Version: v1, SkillLinks: v1.SkillLinks})
		if e != nil {
			t.Fatal(e)
		}
		q, e = repo.SetWorkflow(ctx, admin, q.ID, 1, question.WorkflowDraft, question.WorkflowPendingReview, "")
		if e != nil {
			t.Fatal(e)
		}
		if approve {
			q, e = repo.SetWorkflow(ctx, admin, q.ID, 1, question.WorkflowPendingReview, question.WorkflowApproved, "")
			if e != nil {
				t.Fatal(e)
			}
		}
		return q
	}
	approved := create("SYNTH-APPROVED", true)
	pending := create("SYNTH-PENDING", false)
	invalid := create("SYNTH-STALE-SKILL", true)
	for _, q := range []question.Question{approved, pending} {
		got, e := repo.AppendVersion(ctx, admin, q.ID, 1, true, v2)
		if e != nil {
			t.Fatal(e)
		}
		if got.CurrentVersion != 2 || got.WorkflowStatus != question.WorkflowPendingReview || got.Version.ImageAssetID != "" || got.Version.ImageURL != "" {
			t.Fatalf("new pending revision incorrect: %+v", got)
		}
		if q.ID == approved.ID {
			old, e := repo.GetPublished(ctx, q.ID)
			if e != nil || old.CurrentVersion != 1 || old.Version.ImageAssetID != asset {
				t.Fatalf("old publication changed: %+v %v", old, e)
			}
		}
		_, e = repo.SetWorkflow(ctx, admin, q.ID, 2, question.WorkflowPendingReview, question.WorkflowApproved, "")
		if e != nil {
			t.Fatal(e)
		}
		pub, e := repo.GetPublished(ctx, q.ID)
		if e != nil || pub.CurrentVersion != 2 || pub.Version.ImageAssetID != "" || pub.Version.ImageURL != "" {
			t.Fatalf("new publication still old image: %+v %v", pub, e)
		}
		t.Logf("figure:null actual old %s -> v2 pending -> approved, image removed", q.WorkflowStatus)
	}
	_, err = db.Exec(ctx, `INSERT INTO skills(id,subject_id,parent_skill_id,code,name,kind) VALUES ('00000000-0000-4000-8000-000000000015','00000000-0000-4000-8000-000000000013','00000000-0000-4000-8000-000000000014','SUB','New required skill','sub')`)
	if err != nil {
		t.Fatal(err)
	}
	_, err = repo.AppendVersion(ctx, admin, invalid.ID, 1, true, v2)
	if !errors.Is(err, question.ErrInvalidTaxonomy) {
		t.Fatalf("expected taxonomy conflict, got %v", err)
	}
	current, e := repo.Get(ctx, invalid.ID)
	if e != nil || current.CurrentVersion != 1 || current.Version.ImageAssetID != asset {
		t.Fatalf("failed revision mutated head %+v %v", current, e)
	}
	v2.SkillLinks = append(v2.SkillLinks, question.SkillLink{SkillID: sub, RelationType: question.RelationSub})
	if _, e = repo.AppendVersion(ctx, admin, invalid.ID, 1, true, v2); e != nil {
		t.Fatal(e)
	}
	t.Log("same figure:null succeeds after explicit valid classification; original failure ErrInvalidTaxonomy")
}
