package postgres

import (
	"context"
	"crypto/rand"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func classroomReaderUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

// The classroom picker returns each question's skills and can be narrowed
// to one skill, staying inside the subject and approved workflow.
func TestClassroomListSkillFilterPostgresIntegration(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()

	pathID, subjectID := classroomReaderUUID(), classroomReaderUUID()
	skillA, skillB := classroomReaderUUID(), classroomReaderUUID()
	qA1, qA2, qB, qDraft := classroomReaderUUID(), classroomReaderUUID(), classroomReaderUUID(), classroomReaderUUID()
	questionIDs := []string{qA1, qA2, qB, qDraft}

	t.Cleanup(func() {
		cleanCtx, cleanCancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cleanCancel()
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_skill_links WHERE question_id=ANY($1::uuid[])`, questionIDs)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM question_options WHERE question_id=ANY($1::uuid[])`, questionIDs)
		if cleanTx, err := pool.Begin(cleanCtx); err == nil {
			_, _ = cleanTx.Exec(cleanCtx, `DELETE FROM question_versions WHERE question_id=ANY($1::uuid[])`, questionIDs)
			_, _ = cleanTx.Exec(cleanCtx, `DELETE FROM questions WHERE id=ANY($1::uuid[])`, questionIDs)
			_ = cleanTx.Commit(cleanCtx)
		}
		_, _ = pool.Exec(cleanCtx, `DELETE FROM skills WHERE id IN ($1::uuid,$2::uuid)`, skillA, skillB)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM subjects WHERE id=$1::uuid`, subjectID)
		_, _ = pool.Exec(cleanCtx, `DELETE FROM paths WHERE id=$1::uuid`, pathID)
	})

	seed := []struct {
		sql  string
		args []any
	}{
		{`INSERT INTO paths(id,code,name,status) VALUES($1::uuid,$2,'مسار','active')`, []any{pathID, "CRP-" + pathID[:8]}},
		{`INSERT INTO subjects(id,path_id,code,name,status) VALUES($1::uuid,$2::uuid,$3,'رياضيات','active')`, []any{subjectID, pathID, "CRS-" + subjectID[:8]}},
		{`INSERT INTO skills(id,subject_id,code,name,kind,sort_order) VALUES($1::uuid,$2::uuid,$3,'الأعداد والعمليات','main',1)`, []any{skillA, subjectID, "CRA-" + skillA[:8]}},
		{`INSERT INTO skills(id,subject_id,code,name,kind,sort_order) VALUES($1::uuid,$2::uuid,$3,'الهندسة','main',2)`, []any{skillB, subjectID, "CRB-" + skillB[:8]}},
	}
	for i, spec := range []struct {
		id     string
		status string
		skill  string
	}{{qA1, "approved", skillA}, {qA2, "approved", skillA}, {qB, "approved", skillB}, {qDraft, "draft", skillA}} {
		seed = append(seed,
			struct {
				sql  string
				args []any
			}{`INSERT INTO questions(id,question_code,current_version,workflow_status,subject_id) VALUES($1::uuid,$2,1,$3,$4::uuid)`,
				[]any{spec.id, fmt.Sprintf("CRQ-%s-%d", spec.id[:8], i), spec.status, subjectID}},
			struct {
				sql  string
				args []any
			}{`INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index,explanation) VALUES($1::uuid,1,'mcq','سؤال',1,'شرح')`,
				[]any{spec.id}},
			struct {
				sql  string
				args []any
			}{`INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES($1::uuid,$2::uuid,'main')`,
				[]any{spec.id, spec.skill}},
		)
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	for _, step := range seed {
		if _, err := tx.Exec(ctx, step.sql, step.args...); err != nil {
			_ = tx.Rollback(ctx)
			t.Fatalf("seed failed (%s): %v", step.sql, err)
		}
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}

	repo := New(pool, nil)
	page, err := repo.ClassroomList(ctx, subjectID, "", skillA, 1, 50)
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Items) != 2 {
		t.Fatalf("skill-filtered items = %d, want 2 approved skill-A questions: %+v", len(page.Items), page.Items)
	}
	for _, item := range page.Items {
		if len(item.Skills) != 1 || item.Skills[0].ID != skillA || item.Skills[0].Name != "الأعداد والعمليات" {
			t.Fatalf("item skills not returned: %+v", item)
		}
	}
	all, err := repo.ClassroomList(ctx, subjectID, "", "", 1, 50)
	if err != nil {
		t.Fatal(err)
	}
	if len(all.Items) != 3 {
		t.Fatalf("unfiltered items = %d, want 3 approved", len(all.Items))
	}
	limited, err := repo.ClassroomList(ctx, subjectID, "", "", 1, 2)
	if err != nil {
		t.Fatal(err)
	}
	if len(limited.Items) != 2 || !limited.HasMore {
		t.Fatalf("bounded page = %d hasMore=%v, want 2/true", len(limited.Items), limited.HasMore)
	}
}
