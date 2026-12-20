package postgres

import (
	"context"
	"encoding/json"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func TestReviewBatchReadsPassageAIContextAndLearnerPresentation(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required for review_reader integration test")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	if _, err = db.Exec(ctx, `CREATE TEMP TABLE question_versions (
		question_id uuid, version int, question_type text, text_content text,
		image_asset_id uuid, image_alt text, options_embedded_in_image boolean,
		correct_option_index int, explanation text, hint text, solving_strategy text,
		video_url text, difficulty text, source_meta jsonb, ai_context jsonb
	)`); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `CREATE TEMP TABLE question_options (
		question_id uuid, version int, option_index int, option_text text, asset_id uuid
	)`); err != nil {
		t.Fatal(err)
	}
	const questionID = "10000000-0000-4000-8000-000000000001"
	if _, err = db.Exec(ctx, `INSERT INTO question_versions(
		question_id,version,question_type,text_content,image_asset_id,image_alt,options_embedded_in_image,
		correct_option_index,explanation,hint,solving_strategy,video_url,difficulty,source_meta,ai_context
	) VALUES($1::uuid,1,'mcq','ما قيمة النسبة؟',NULL,'',false,0,'الشرح','التلميح','الخطة','','medium',$2::jsonb,$3::jsonb)`,
		questionID,
		`{"passage":"قطعة خاصة بالمراجعة","learnerPresentation":{"mathDirection":"rtl","optionLabelStyle":"latin","optionLabels":["A","B"]}}`,
		`{"visualDescription":"مثلث قائم الزاوية","mathExpressions":[{"latex":"\\frac{a}{b}","spokenArabic":"أ على ب"}]}`,
	); err != nil {
		t.Fatal(err)
	}
	if _, err = db.Exec(ctx, `INSERT INTO question_options(question_id,version,option_index,option_text,asset_id) VALUES($1::uuid,1,0,'أ',NULL),($1::uuid,1,1,'ب',NULL)`, questionID); err != nil {
		t.Fatal(err)
	}

	rows, err := New(db, nil).ReviewBatch(ctx, []question.ReviewRef{{QuestionID: questionID, Version: 1}})
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 {
		t.Fatalf("got %d review projections, want 1", len(rows))
	}
	row := rows[0]
	if row.Passage != "قطعة خاصة بالمراجعة" {
		t.Fatalf("passage = %q", row.Passage)
	}
	if row.LearnerPresentation == nil || row.LearnerPresentation.MathDirection != "rtl" || row.LearnerPresentation.OptionLabels[0] != "A" {
		t.Fatalf("learnerPresentation not read: %+v", row.LearnerPresentation)
	}
	var aiContext map[string]any
	if err = json.Unmarshal(row.AIContext, &aiContext); err != nil {
		t.Fatal(err)
	}
	if aiContext["visualDescription"] != "مثلث قائم الزاوية" || !strings.Contains(string(row.AIContext), "mathExpressions") {
		t.Fatalf("aiContext not read: %s", row.AIContext)
	}
	if len(row.Options) != 2 || row.Options[0].Text != "أ" {
		t.Fatalf("options not read: %+v", row.Options)
	}
}
