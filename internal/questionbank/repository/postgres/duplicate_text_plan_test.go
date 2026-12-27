package postgres

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestDuplicateStemQueryPlanPostgres(t *testing.T) {
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	db := openPublicationTestSchema(t, ctx)
	const path = "10000000-0000-4000-8000-000000000001"
	const subject = "10000000-0000-4000-8000-000000000002"
	if _, err := db.Exec(ctx, `
 INSERT INTO paths(id,code,name) VALUES('10000000-0000-4000-8000-000000000001','P','Path');
 INSERT INTO subjects(id,path_id,code,name) VALUES('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000001','S','Subject');
 BEGIN;
 WITH new_questions AS (
 INSERT INTO questions(question_code,current_version,workflow_status,path_id,subject_id)
 SELECT 'Q-'||i,1,'approved','10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002' FROM generate_series(1,12000) i
 RETURNING id,question_code
 )
 INSERT INTO question_versions(question_id,version,question_type,text_content)
 SELECT id,1,'mcq',md5(question_code)||' representative written question' FROM new_questions;
 COMMIT;
 ANALYZE questions; ANALYZE question_versions;`); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, "VACUUM ANALYZE question_versions"); err != nil {
		t.Fatal(err)
	}
	items := []question.StemDuplicateInput{{PathID: path, SubjectID: subject, Text: "absent uniquely identifiable stem"}}
	encoded, _ := json.Marshal(items)
	rows, err := db.Query(ctx, "EXPLAIN (ANALYZE, BUFFERS) "+duplicateStemQuery, string(encoded), "")
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var lines []string
	for rows.Next() {
		var line string
		if err = rows.Scan(&line); err != nil {
			t.Fatal(err)
		}
		lines = append(lines, line)
	}
	if err = rows.Err(); err != nil {
		t.Fatal(err)
	}
	plan := strings.Join(lines, "\n")
	t.Log(plan)
	if !strings.Contains(plan, "question_versions_text_trgm_idx") {
		t.Fatalf("expected indexed normal stem lookup")
	}
}
