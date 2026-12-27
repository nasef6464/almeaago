package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	media "github.com/nasef6464/almeaago/internal/media/domain"
	mediarepo "github.com/nasef6464/almeaago/internal/media/repository/postgres"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestPrivateInitialQuestionReservationPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	const admin = "00000000-0000-0000-0000-000000000001"
	const other = "00000000-0000-0000-0000-000000000005"
	const path = "00000000-0000-0000-0000-000000000002"
	const subj = "00000000-0000-0000-0000-000000000003"
	const skill = "00000000-0000-0000-0000-000000000004"
	if _, err := db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash) VALUES ('00000000-0000-0000-0000-000000000001','a@example.invalid','A','test'),('00000000-0000-0000-0000-000000000005','b@example.invalid','B','test');
 INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000002','P','Path');
 INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','S','Subject');
 INSERT INTO skills(id,subject_id,code,name,kind) VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','K','Skill','main');`); err != nil {
		t.Fatal(err)
	}
	repo := New(db, sectionAudit{})
	mr := mediarepo.New(db, sectionAudit{})
	r, err := repo.ReserveCreation(ctx, admin, "Q-INITIAL")
	if err != nil {
		t.Fatal(err)
	}
	again, err := repo.ReserveCreation(ctx, admin, "Q-INITIAL")
	if err != nil || again.ID != r.ID {
		t.Fatal("retry", err)
	}
	if _, err = repo.ReserveCreation(ctx, other, "Q-INITIAL"); !errors.Is(err, question.ErrConflict) {
		t.Fatal("cross actor reservation", err)
	}
	digest := strings.Repeat("a", 64)
	req := media.ReserveRequest{ObjectKey: media.DraftFigureScope(r.ID, 1) + digest + ".webp", MimeType: "image/webp", SHA256: digest, SizeBytes: 10}
	if _, err = mr.RegisterDraftFigure(ctx, other, r.ID, 1, req); err == nil {
		t.Fatal("cross actor upload accepted")
	}
	a, err := mr.RegisterDraftFigure(ctx, admin, r.ID, 1, req)
	if err != nil || a.PublicURL != "" || a.VerifiedAt == nil {
		t.Fatal("private register", a, err)
	}
	if err = mr.CheckInitialFigureRead(ctx, other, r.ID, a.ID); !errors.Is(err, media.ErrNotFound) {
		t.Fatal("cross actor preview", err)
	}
	if err = mr.CheckInitialFigureRead(ctx, admin, r.ID, a.ID); err != nil {
		t.Fatal("owner preview", err)
	}
	expired, err := repo.ReserveCreation(ctx, admin, "EXPIRED")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE question_creation_reservations SET expires_at=now()-interval '1 second' WHERE id=$1::uuid`, expired.ID); err != nil {
		t.Fatal(err)
	}
	if err = mr.CheckCreationFigureTarget(ctx, admin, expired.ID); !errors.Is(err, media.ErrNotFound) {
		t.Fatal("expired upload", err)
	}
	renewed, err := repo.ReserveCreation(ctx, other, "EXPIRED")
	if err != nil || renewed.ID == expired.ID {
		t.Fatal("expired replacement", err)
	}
	key := 0
	v := question.VersionCommand{PathID: path, SubjectID: subj, QuestionType: question.QuestionMCQ, TextContent: "stem", CorrectOptionIndex: &key, SourceMeta: json.RawMessage("{}"), AIContext: json.RawMessage("{}"), VoiceExplanation: json.RawMessage("{}"), Options: []question.Option{{Index: 0, AssetID: a.ID}, {Index: 1, Text: "two"}}, SkillLinks: []question.SkillLink{{SkillID: skill, RelationType: question.RelationMain}}}
	c := question.CreateCommand{QuestionCode: "Q-INITIAL", OwnerType: question.OwnerPlatform, PathID: path, SubjectID: subj, SkillLinks: v.SkillLinks, Version: v}
	ordinary := c
	ordinary.Version.Options = []question.Option{{Index: 0, Text: "one"}, {Index: 1, Text: "two"}}
	if _, err = repo.Create(ctx, admin, ordinary); !errors.Is(err, question.ErrConflict) {
		t.Fatal("ordinary create during reservation", err)
	}
	if _, err = repo.Create(ctx, admin, c); !errors.Is(err, question.ErrConflict) {
		t.Fatal("unreserved create", err)
	}
	c.CreationReservationID = r.ID
	if _, err = repo.Create(ctx, other, c); !errors.Is(err, question.ErrConflict) {
		t.Fatal("cross actor create", err)
	}
	c.QuestionCode = "OTHER"
	if _, err = repo.Create(ctx, admin, c); !errors.Is(err, question.ErrConflict) {
		t.Fatal("wrong code", err)
	}
	c.QuestionCode = "Q-INITIAL"
	q, err := repo.Create(ctx, admin, c)
	if err != nil || q.ID != r.ID || q.WorkflowStatus != question.WorkflowDraft {
		t.Fatal("create", q, err)
	}
	if _, err = repo.Create(ctx, admin, c); !errors.Is(err, question.ErrConflict) {
		t.Fatal("consume once", err)
	}
	if _, err = mr.RegisterDraftFigure(ctx, admin, r.ID, 1, req); err == nil {
		t.Fatal("consumed upload accepted")
	}
	if err = mr.CheckInitialFigureRead(ctx, other, r.ID, a.ID); err != nil {
		t.Fatal("admin review after attach", err)
	}
	a, err = mr.Get(ctx, a.ID)
	if err != nil || a.PublicURL != "" {
		t.Fatal("premature public release", a, err)
	}
	if _, err = repo.SetWorkflow(ctx, admin, q.ID, 1, question.WorkflowDraft, question.WorkflowPendingReview, "fixture"); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.SetWorkflow(ctx, admin, q.ID, 1, question.WorkflowPendingReview, question.WorkflowApproved, "fixture"); err != nil {
		t.Fatal(err)
	}
	a, err = mr.Get(ctx, a.ID)
	if err != nil || !media.IsReleasedDraftFigure(a) {
		t.Fatal("approval did not release", a, err)
	}
}

func TestCreationReservationContentionPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	const admin = "00000000-0000-0000-0000-000000000001"
	const other = "00000000-0000-0000-0000-000000000005"
	const path = "00000000-0000-0000-0000-000000000002"
	const subj = "00000000-0000-0000-0000-000000000003"
	const skill = "00000000-0000-0000-0000-000000000004"
	if _, err := db.Exec(ctx, `INSERT INTO users(id,email,name,password_hash) VALUES ('00000000-0000-0000-0000-000000000001','a@example.invalid','A','test'),('00000000-0000-0000-0000-000000000005','b@example.invalid','B','test');
 INSERT INTO paths(id,code,name) VALUES ('00000000-0000-0000-0000-000000000002','P','Path');
 INSERT INTO subjects(id,path_id,code,name) VALUES ('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002','S','Subject');
 INSERT INTO skills(id,subject_id,code,name,kind) VALUES ('00000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003','K','Skill','main');`); err != nil {
		t.Fatal(err)
	}
	repo := New(db, sectionAudit{})
	mr := mediarepo.New(db, sectionAudit{})
	key := 0
	v := question.VersionCommand{PathID: path, SubjectID: subj, QuestionType: question.QuestionMCQ, TextContent: "stem", CorrectOptionIndex: &key, SourceMeta: json.RawMessage("{}"), AIContext: json.RawMessage("{}"), VoiceExplanation: json.RawMessage("{}"), Options: []question.Option{{Index: 0, Text: "one"}, {Index: 1, Text: "two"}}, SkillLinks: []question.SkillLink{{SkillID: skill, RelationType: question.RelationMain}}}
	command := question.CreateCommand{QuestionCode: "RACE", OwnerType: question.OwnerPlatform, PathID: path, SubjectID: subj, SkillLinks: v.SkillLinks, Version: v}
	// Repeated simultaneous reserve and ordinary creation must have exactly one winner.
	for i := 0; i < 8; i++ {
		command.QuestionCode = fmt.Sprintf("RACE-%d", i)
		start := make(chan struct{})
		var wg sync.WaitGroup
		wg.Add(2)
		var er, ec error
		go func() { defer wg.Done(); <-start; _, er = repo.ReserveCreation(ctx, admin, command.QuestionCode) }()
		go func() { defer wg.Done(); <-start; _, ec = repo.Create(ctx, admin, command) }()
		close(start)
		wg.Wait()
		if (er == nil) == (ec == nil) || (er != nil && !errors.Is(er, question.ErrConflict)) || (ec != nil && !errors.Is(ec, question.ErrConflict)) {
			t.Fatalf("race %d reserve=%v create=%v", i, er, ec)
		}
	}
	expired, err := repo.ReserveCreation(ctx, admin, "EXPIRED-ORDINARY")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `UPDATE question_creation_reservations SET expires_at=now()-interval '1 second' WHERE id=$1::uuid`, expired.ID); err != nil {
		t.Fatal(err)
	}
	command.QuestionCode = "EXPIRED-ORDINARY"
	created, err := repo.Create(ctx, admin, command)
	if err != nil {
		t.Fatal("ordinary after expiry", err)
	}
	if created.ID[14] != '7' {
		t.Fatalf("normal id not UUIDv7: %s", created.ID)
	}
	if _, err = repo.ReserveCreation(ctx, admin, command.QuestionCode); !errors.Is(err, question.ErrConflict) {
		t.Fatal("reserve after ordinary", err)
	}
	batchReservation, err := repo.ReserveCreation(ctx, admin, "BATCH-RESERVE")
	if err != nil {
		t.Fatal(err)
	}
	hash := strings.Repeat("b", 64)
	const batch = "RESERVE-BATCH"
	if err = repo.SaveImportPreflight(ctx, admin, batch, hash, 1, question.ImportResult{}, time.Now().Add(time.Minute)); err != nil {
		t.Fatal(err)
	}
	command.QuestionCode = "BATCH-RESERVE"
	imported := []question.ImportCommand{{Create: command, Provenance: question.ImportProvenance{DocumentCode: "RESERVE", SourceItemID: "RESERVE-ITEM-1", PDFPageIndex: 1, PrintedPageNumber: 1, PrintedQuestionNumber: 1}}}
	if _, err = repo.WriteImportBatch(ctx, admin, batch, hash, imported); !errors.Is(err, question.ErrConflict) {
		t.Fatal("batch during reservation", err)
	}
	if _, err = db.Exec(ctx, `UPDATE question_creation_reservations SET expires_at=now()-interval '1 second' WHERE id=$1::uuid`, batchReservation.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = repo.WriteImportBatch(ctx, admin, batch, hash, imported); err != nil {
		t.Fatal("batch after expiry", err)
	}
	abandoned, err := repo.ReserveCreation(ctx, other, "ABANDONED")
	if err != nil {
		t.Fatal(err)
	}
	if abandoned.ID[14] != '7' {
		t.Fatalf("reservation id not UUIDv7: %s", abandoned.ID)
	}
	digest := strings.Repeat("a", 64)
	asset, err := mr.RegisterDraftFigure(ctx, other, abandoned.ID, 1, media.ReserveRequest{ObjectKey: media.DraftFigureScope(abandoned.ID, 1) + digest + ".webp", MimeType: "image/webp", SHA256: digest, SizeBytes: 10})
	if err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `DELETE FROM users WHERE id=$1::uuid`, other); err != nil {
		t.Fatal("ephemeral reservation blocked actor deletion", err)
	}
	if err = mr.CheckInitialFigureRead(ctx, admin, abandoned.ID, asset.ID); !errors.Is(err, media.ErrNotFound) {
		t.Fatal("orphan preview", err)
	}
	stored, err := mr.Get(ctx, asset.ID)
	if err != nil || stored.PublicURL != "" {
		t.Fatal("orphan public", stored, err)
	}
	var count int
	if err = db.QueryRow(ctx, `SELECT count(*) FROM question_creation_reservations WHERE id=$1::uuid`, abandoned.ID).Scan(&count); err != nil || count != 0 {
		t.Fatal("orphan reservation", count, err)
	}
}
