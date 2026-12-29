package postgres

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5/pgxpool"
	reporting "github.com/nasef6464/almeaago/internal/reporting/domain"
	"os"
	"testing"
	"time"
)

func TestContentQualityPublishedVersionAndZeroSkillsPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for PostgreSQL integration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	tx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(context.Background())
	if _, err = tx.Exec(ctx, `
 INSERT INTO paths(id,code,name) VALUES('40000000-0000-4000-8000-000000000001','G4-P','Path'),('40000000-0000-4000-8000-000000000009','G4-OTHER','Other path');
 INSERT INTO subjects(id,path_id,code,name) VALUES('40000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001','G4-S','Subject'),('40000000-0000-4000-8000-000000000008','40000000-0000-4000-8000-000000000009','G4-OS','Other subject');
 INSERT INTO skills(id,subject_id,code,name,kind,sort_order) VALUES
 ('40000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000002','G4-A','Main A','main',1),
 ('40000000-0000-4000-8000-000000000004','40000000-0000-4000-8000-000000000002','G4-B','Main B','main',2);
 INSERT INTO skills(id,subject_id,parent_skill_id,code,name,kind,sort_order) VALUES
 ('40000000-0000-4000-8000-000000000005','40000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000003','G4-SUB','Sub','sub',3);
 INSERT INTO questions(id,question_code,current_version,workflow_status,owner_type,owner_id,path_id,subject_id) VALUES
 ('40000000-0000-4000-8000-000000000010','G4-Q1',1,'approved','platform',NULL,'40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002'),
 ('40000000-0000-4000-8000-000000000011','G4-Q2',2,'pending_review','platform',NULL,'40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002'),
 ('40000000-0000-4000-8000-000000000012','G4-Q3',1,'draft','platform',NULL,'40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002'),
 ('40000000-0000-4000-8000-000000000013','G4-Q4',1,'approved','school','40000000-0000-4000-8000-000000000020','40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002'),
 ('40000000-0000-4000-8000-000000000014','G4-Q5',1,'approved','platform',NULL,'40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002'),
 ('40000000-0000-4000-8000-000000000015','G4-Q6',1,'approved','platform',NULL,'40000000-0000-4000-8000-000000000009','40000000-0000-4000-8000-000000000008');
 INSERT INTO question_versions(question_id,version,question_type,text_content) SELECT id,1,'mcq','Question' FROM questions WHERE question_code LIKE 'G4-Q%';
 INSERT INTO question_versions(question_id,version,question_type,text_content) VALUES('40000000-0000-4000-8000-000000000011',2,'mcq','Unpublished edit');
 INSERT INTO question_version_taxonomy(question_id,question_version,path_id,subject_id) VALUES('40000000-0000-4000-8000-000000000011',1,'40000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002');
 INSERT INTO question_version_taxonomy_skills(question_id,question_version,skill_id,relation_type) VALUES
 ('40000000-0000-4000-8000-000000000011',1,'40000000-0000-4000-8000-000000000003','main');
 UPDATE questions SET published_version=1 WHERE id='40000000-0000-4000-8000-000000000011';
 INSERT INTO question_skill_links(question_id,skill_id,relation_type) VALUES
 ('40000000-0000-4000-8000-000000000010','40000000-0000-4000-8000-000000000003','main'),
 ('40000000-0000-4000-8000-000000000010','40000000-0000-4000-8000-000000000005','sub'),
 ('40000000-0000-4000-8000-000000000011','40000000-0000-4000-8000-000000000004','main'),
 ('40000000-0000-4000-8000-000000000012','40000000-0000-4000-8000-000000000004','main'),
 ('40000000-0000-4000-8000-000000000013','40000000-0000-4000-8000-000000000004','main');
 `); err != nil {
		t.Fatal(err)
	}
	repo := &ReportRepository{db: tx}
	q := reporting.ContentQualityQuery{PathID: "40000000-0000-4000-8000-000000000001", SubjectID: "40000000-0000-4000-8000-000000000002", Page: 1, Limit: 2}
	first, err := repo.ContentQuality(ctx, q)
	if err != nil {
		t.Fatal(err)
	}
	if first.PublishedQuestions != 3 || first.QuestionsWithoutDirectSkill != 1 || first.ActiveSkills != 3 || first.SkillsWithoutQuestions != 1 || !first.HasMore || len(first.Items) != 2 || first.Items[0].Name != "Main B" || first.Items[0].PublishedQuestionCount != 0 || first.Items[1].Name != "Sub" || first.Items[1].PublishedQuestionCount != 1 {
		t.Fatalf("first %+v", first)
	}
	q.Page = 2
	second, err := repo.ContentQuality(ctx, q)
	if err != nil || len(second.Items) != 1 || second.HasMore || second.Items[0].Name != "Main A" || second.Items[0].PublishedQuestionCount != 2 || !second.Items[0].HasActiveChildren {
		t.Fatalf("second %+v %v", second, err)
	}
	q.Page = 3
	empty, err := repo.ContentQuality(ctx, q)
	if err != nil || len(empty.Items) != 0 || empty.PublishedQuestions != 3 {
		t.Fatalf("empty page %+v %v", empty, err)
	}
	q.PathID = "40000000-0000-4000-8000-000000000009"
	if _, err := repo.ContentQuality(ctx, q); !errors.Is(err, reporting.ErrNotFound) {
		t.Fatalf("invalid scope %v", err)
	}
}
