package postgres

import (
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	"testing"
)

// Isolated schema only: cross-path rows must not displace scoped content before pagination.
func seedAdminPathBrowserFixture(t *testing.T, ctx context.Context, db *pgxpool.Pool, path, subject, actor, lesson string) {
	t.Helper()
	var other, sibling, otherSubject string
	if err := db.QueryRow(ctx, `INSERT INTO paths(code,name) VALUES ('PATH-B-AUDIT','مسار تجريبي آخر') RETURNING id::text`).Scan(&other); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'AUDIT-SIB','مادة شقيقة تجريبية') RETURNING id::text`, path).Scan(&sibling); err != nil {
		t.Fatal(err)
	}
	if err := db.QueryRow(ctx, `INSERT INTO subjects(path_id,code,name) VALUES($1::uuid,'AUDIT-OTHER','مادة خارج المسار') RETURNING id::text`, other).Scan(&otherSubject); err != nil {
		t.Fatal(err)
	}
	for _, spec := range []struct {
		path, subject, prefix string
		count                 int
	}{{path, subject, "ملف A", 101}, {path, sibling, "ملف شقيق", 2}, {other, otherSubject, "ملف خارجي", 105}} {
		if _, err := db.Exec(ctx, `INSERT INTO library_items(path_id,subject_id,title,item_type,external_url,created_by,updated_at,workflow_status,approved_by,approved_at) SELECT $1::uuid,$2::uuid,$3||' '||n,'link','https://example.invalid/library',$4::uuid,now()+n*interval '1 second','approved',$4::uuid,now() FROM generate_series(1,$5) n`, spec.path, spec.subject, spec.prefix, actor, spec.count); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(ctx, `INSERT INTO foundation_topics(path_id,subject_id,code,title,sort_order,created_by) SELECT $1::uuid,$2::uuid,'AUDIT-TOPIC-'||n,'موضوع حصر '||n,n,$3::uuid FROM generate_series(1,101) n`, path, subject, actor); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO topic_lessons(topic_id,lesson_id,sort_order) SELECT id,$2::uuid,0 FROM foundation_topics WHERE subject_id=$1::uuid AND code='AUDIT-TOPIC-1'`, subject, lesson); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(ctx, `INSERT INTO skills(subject_id,code,name,kind) VALUES($1::uuid,'AUDIT-SKILL','مهارة حصر تجريبية','main')`, subject); err != nil {
		t.Fatal(err)
	}
	for _, spec := range []struct {
		code, path, subject string
		linked              bool
	}{{"LINK-SKILL-A", path, subject, true}, {"LINK-SKILL-B", path, subject, false}, {"LINK-OUTSIDE", other, otherSubject, false}} {
		tx, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		var id string
		if err = tx.QueryRow(ctx, `INSERT INTO questions(question_code,path_id,subject_id) VALUES($1,$2::uuid,$3::uuid) RETURNING id::text`, spec.code, spec.path, spec.subject).Scan(&id); err != nil {
			tx.Rollback(ctx)
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, `INSERT INTO question_versions(question_id,version,question_type,text_content,correct_option_index) VALUES($1::uuid,1,'mcq','Synthetic scope text',0)`, id); err != nil {
			tx.Rollback(ctx)
			t.Fatal(err)
		}
		if _, err = tx.Exec(ctx, `INSERT INTO question_options(question_id,version,option_index,option_text) VALUES($1::uuid,1,0,'one'),($1::uuid,1,1,'two')`, id); err != nil {
			tx.Rollback(ctx)
			t.Fatal(err)
		}
		if spec.linked {
			if _, err = tx.Exec(ctx, `INSERT INTO question_skill_links(question_id,skill_id,relation_type) SELECT $1::uuid,id,'main' FROM skills WHERE subject_id=$2::uuid AND code='AUDIT-SKILL'`, id, spec.subject); err != nil {
				tx.Rollback(ctx)
				t.Fatal(err)
			}
		}
		if err = tx.Commit(ctx); err != nil {
			t.Fatal(err)
		}
	}
	for _, spec := range []struct {
		path, prefix string
		count        int
	}{{path, "AP-A", 101}, {other, "AP-B", 105}} {
		if _, err := db.Exec(ctx, `WITH products AS (
  INSERT INTO commerce_products(code,product_type,name,status,access_mode,price_minor,currency,is_visible,updated_at) SELECT $2||'-'||n,'package',$2||' '||n,'active','paid',1299,'SAR',true,now()+n*interval '1 second' FROM generate_series(1,$3) n RETURNING id
  ), packs AS (INSERT INTO commerce_packages(product_id,package_kind) SELECT id,'bundle' FROM products RETURNING id)
  INSERT INTO commerce_package_items(package_id,scope_type,path_id) SELECT id,'path',$1::uuid FROM packs`, spec.path, spec.prefix, spec.count); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(ctx, `WITH q AS(INSERT INTO assessments(assessment_code,created_by) VALUES('AUDIT-NORMAL-MOCK',$3::uuid) RETURNING id)
 INSERT INTO assessment_versions(assessment_id,version,title,path_id,subject_id,assessment_kind,normal_mode,created_by) SELECT id,1,'تدريب محاكاة عادي',$1::uuid,$2::uuid,'normal','practice',$3::uuid FROM q`, path, subject, actor); err != nil {
		t.Fatal(err)
	}
}
