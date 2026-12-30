package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	contentapp "github.com/nasef6464/almeaago/internal/content/application"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	"github.com/nasef6464/almeaago/internal/platform/checkpoints"
	questionapp "github.com/nasef6464/almeaago/internal/questionbank/application"
	questionrepo "github.com/nasef6464/almeaago/internal/questionbank/repository/postgres"
)

type checkpointPinAudit struct{}

func (checkpointPinAudit) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error { return nil }

func TestLessonBankCheckpointPinsPostgres(t *testing.T) {
	dsn := strings.TrimSpace(os.Getenv("CHECKPOINT_PIN_TEST_DATABASE_URL"))
	if dsn == "" {
		t.Skip("disposable migrated PostgreSQL required")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ConnConfig.Host != "127.0.0.1" || (!strings.Contains(cfg.ConnConfig.Database, "_test") && !(os.Getenv("CI") == "true" && cfg.ConnConfig.Database == "almeaa")) || len(cfg.ConnConfig.Fallbacks) != 0 {
		t.Fatal("refusing non-disposable PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	suffix := fmt.Sprint(time.Now().UnixNano())
	id := func(sql string, args ...any) string {
		t.Helper()
		var x string
		if err := db.QueryRow(ctx, sql, args...).Scan(&x); err != nil {
			t.Fatal(err)
		}
		return x
	}
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatal(err)
		}
	}
	admin := id("INSERT INTO users(name,email,password_hash) VALUES('pin test',$1,'synthetic') RETURNING id::text", "pin-"+suffix+"@example.invalid")
	exec("INSERT INTO user_roles(user_id,role) VALUES($1::uuid,'admin')", admin)
	path := id("INSERT INTO paths(code,name) VALUES($1,'pin path') RETURNING id::text", "PIN-"+suffix)
	otherPath := id("INSERT INTO paths(code,name) VALUES($1,'other path') RETURNING id::text", "PIN-OTHER-"+suffix)
	sub := id("INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'PIN','pin subject') RETURNING id::text", path)
	skill := id("INSERT INTO skills(subject_id,code,name,kind) VALUES($1::uuid,'PIN','pin skill','main') RETURNING id::text", sub)
	newQuestion := func(label, owner, status string) string {
		tx, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer tx.Rollback(ctx)
		var q string
		if err := tx.QueryRow(ctx, `INSERT INTO questions(question_code,path_id,subject_id,owner_type,owner_id,workflow_status,created_by) VALUES($1,$2::uuid,$3::uuid,$4,CASE WHEN $4='platform' THEN NULL ELSE $5::uuid END,$6,$5::uuid) RETURNING id::text`, "PIN-"+suffix+"-"+label, path, sub, owner, admin, status).Scan(&q); err != nil {
			t.Fatal(err)
		}
		write := func(sql string, args ...any) {
			if _, err := tx.Exec(ctx, sql, args...); err != nil {
				t.Fatal(err)
			}
		}
		write("INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1::uuid,1,'mcq',$2,1)", q, label)
		write("INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'A'),($1::uuid,1,1,'B')", q)
		write("INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES($1::uuid,$2::uuid,'main')", q, skill)
		if err := tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
		return q
	}
	bank := newQuestion("canonical-v1", "platform", "approved")
	exec("UPDATE question_versions SET source_meta=$2::jsonb WHERE question_id=$1::uuid AND version=1", bank, `{"passage":"pinned passage","learnerPresentation":{"mathDirection":"rtl","numericStyle":"context"}}`)
	private := newQuestion("not-public", "teacher", "approved")
	draft := newQuestion("never-approved", "platform", "draft")
	img := id("INSERT INTO assets(object_key,mime_type,size_bytes,status) VALUES($1,'image/webp',4,'active') RETURNING id::text", "questions/v1/pin-"+suffix)
	imageQuestion := newQuestion("canonical-image", "platform", "approved")
	exec("UPDATE question_versions SET text_content='',image_asset_id=$2::uuid,options_embedded_in_image=true,correct_option_index=1 WHERE question_id=$1::uuid AND version=1", imageQuestion, img)
	exec("UPDATE question_options SET option_text='' WHERE question_id=$1::uuid AND version=1", imageQuestion)
	qrepo := questionrepo.New(db, checkpointPinAudit{})
	qsvc := questionapp.NewService(qrepo)
	actor := identity.User{ID: admin, Roles: []identity.Role{identity.RoleAdmin}}
	for _, q := range []string{private, draft} {
		if _, err := qsvc.ResolvePlatformCheckpointQuestion(ctx, actor, path, sub, q); err == nil {
			t.Fatal("private or draft bank accepted")
		}
	}
	if _, err := qsvc.ResolvePlatformCheckpointQuestion(ctx, actor, otherPath, sub, bank); err == nil {
		t.Fatal("same subject wrong path accepted")
	}
	csvc := contentapp.NewService(New(db, checkpointPinAudit{})).WithCheckpointBank(qsvc)
	body := func(checkpoint string, version int) string {
		return fmt.Sprintf(`{"interactiveQuestions":[{"id":%q,"sourceQuestionId":%q,"sourceQuestionVersion":%d,"timestamp":10,"rewatchTimestamp":0,"actionOnFail":"continue","mustPass":true,"inlineQuestion":{"text":"tampered","options":["X","Y"],"correctOptionIndex":0}}]}`, checkpoint, bank, version)
	}
	input := contentapp.LessonInput{PathID: path, SubjectID: sub, Title: "pin checkpoint", LessonType: content.LessonVideo, VideoSource: "youtube", VideoURL: "https://youtu.be/abcDE1234_-", DurationSeconds: 50, SkillIDs: []string{skill}, ContentText: body("first", 1)}
	lesson, err := csvc.CreateLesson(ctx, actor, input)
	if err != nil {
		t.Fatal(err)
	}
	assertPin := func(expected int, fingerprint string) string {
		t.Helper()
		row, err := New(db, checkpointPinAudit{}).GetLesson(ctx, lesson.ID)
		if err != nil {
			t.Fatal(err)
		}
		defs, err := checkpoints.Parse(row.ContentText)
		if err != nil || len(defs) != 1 {
			t.Fatalf("invalid checkpoint %+v %v", defs, err)
		}
		var version int
		if err := db.QueryRow(ctx, `SELECT question_version FROM lesson_checkpoint_question_pins WHERE lesson_id=$1::uuid AND question_id=$2::uuid`, lesson.ID, bank).Scan(&version); err != nil {
			t.Fatal(err)
		}
		if version != expected || defs[0].SourceQuestionVersion != expected || (expected == 1 && !defs[0].Correct(1)) || (expected == 2 && !defs[0].Correct(0)) {
			t.Fatalf("unexpected pin %d %+v", version, defs[0])
		}
		if defs[0].InlineQuestion.PathCode != "PIN-"+suffix || (expected == 1 && defs[0].InlineQuestion.Passage != "pinned passage") {
			t.Fatalf("pinned display data lost: %+v", defs[0].InlineQuestion)
		}
		if fingerprint != "" && defs[0].Fingerprint != fingerprint {
			t.Fatal("immutable pin changed")
		}
		return defs[0].Fingerprint
	}
	imageInput := input
	imageInput.ContentText = fmt.Sprintf(`{"interactiveQuestions":[{"id":"image-only","sourceQuestionId":%q,"sourceQuestionVersion":1,"timestamp":12,"rewatchTimestamp":0,"actionOnFail":"continue","mustPass":true}]}`, imageQuestion)
	imageLesson, err := csvc.CreateLesson(ctx, actor, imageInput)
	if err != nil {
		t.Fatal(err)
	}
	imageDefs, err := checkpoints.Parse(imageLesson.ContentText)
	if err != nil || len(imageDefs) != 1 || imageDefs[0].InlineQuestion.ImageAssetID != img ||
		!imageDefs[0].InlineQuestion.OptionsEmbeddedInImage || !imageDefs[0].Correct(1) ||
		len(imageDefs[0].InlineQuestion.Options) != 2 {
		t.Fatalf("image-only source lost: %+v %v", imageDefs, err)
	}
	public := checkpoints.PublicContent(imageLesson.ContentText)
	if strings.Contains(public, "correctOptionIndex") || !strings.Contains(public, img) {
		t.Fatal("image projection leaked key or lost asset")
	}
	first := assertPin(1, "")
	exec("INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1::uuid,2,'mcq','canonical-v2',0)", bank)
	exec("INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,2,0,'A2'),($1::uuid,2,1,'B2')", bank)
	exec("UPDATE questions SET current_version=2,published_version=2 WHERE id=$1::uuid", bank)
	input.Title = "metadata edit"
	lesson, err = csvc.UpdateLesson(ctx, actor, lesson.ID, contentapp.UpdateLessonInput{LessonInput: input, ExpectedRevision: lesson.Revision})
	if err != nil {
		t.Fatal(err)
	}
	assertPin(1, first)
	if _, err := db.Exec(ctx, "DELETE FROM question_versions WHERE question_id=$1::uuid AND version=1", bank); err == nil {
		t.Fatal("pinned revision deletion allowed")
	}
	input.ContentText = body("reselected", 1)
	if _, err := csvc.UpdateLesson(ctx, actor, lesson.ID, contentapp.UpdateLessonInput{LessonInput: input, ExpectedRevision: lesson.Revision}); !errors.Is(err, content.ErrVersionConflict) {
		t.Fatalf("stale displayed version accepted: %v", err)
	}
	assertPin(1, first)
	input.ContentText = body("reselected", 2)
	lesson, err = csvc.UpdateLesson(ctx, actor, lesson.ID, contentapp.UpdateLessonInput{LessonInput: input, ExpectedRevision: lesson.Revision})
	if err != nil {
		t.Fatal(err)
	}
	if changed := assertPin(2, ""); changed == first {
		t.Fatal("old result fingerprint reused")
	}
}
