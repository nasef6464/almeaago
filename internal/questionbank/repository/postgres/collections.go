package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

const collectionFields = `id::text,path_id::text,subject_id::text,name,color,show_practice,show_skills,show_exams,show_mocks,show_library,rule_source,rule_year,description,sort_order,is_archived`

func readCollection(row pgx.Row) (question.Collection, error) {
	var c question.Collection
	var rule question.CollectionRule
	err := row.Scan(&c.ID, &c.PathID, &c.SubjectID, &c.Name, &c.Color, &c.ShowPractice, &c.ShowSkills, &c.ShowExams, &c.ShowMocks, &c.ShowLibrary, &rule.Source, &rule.Year, &c.Description, &c.SortOrder, &c.IsArchived)
	if rule.Source != "" || rule.Year != nil {
		c.Rule = &rule
	}
	return c, mapError(err)
}
func readCollectionWithCount(row pgx.Row) (question.Collection, error) {
	var c question.Collection
	var rule question.CollectionRule
	err := row.Scan(&c.ID, &c.PathID, &c.SubjectID, &c.Name, &c.Color, &c.ShowPractice, &c.ShowSkills, &c.ShowExams, &c.ShowMocks, &c.ShowLibrary, &rule.Source, &rule.Year, &c.Description, &c.SortOrder, &c.IsArchived, &c.QuestionCount)
	if rule.Source != "" || rule.Year != nil {
		c.Rule = &rule
	}
	return c, mapError(err)
}
func (r *Repository) ListCollections(ctx context.Context, path, subject string) ([]question.Collection, error) {
	rows, err := r.db.Query(ctx, `SELECT `+collectionFields+`,(SELECT count(DISTINCT m.question_id)::int FROM effective_question_collection_members m WHERE m.collection_id=question_collections.id) FROM question_collections WHERE path_id=$1::uuid AND subject_id=$2::uuid ORDER BY is_archived,sort_order,lower(name),id`, path, subject)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []question.Collection{}
	for rows.Next() {
		c, e := readCollectionWithCount(rows)
		if e != nil {
			return nil, e
		}
		out = append(out, c)
	}
	return out, rows.Err()
}
func (r *Repository) SaveCollection(ctx context.Context, actor string, input question.Collection) (question.Collection, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return question.Collection{}, err
	}
	defer tx.Rollback(ctx)
	args := []any{input.PathID, input.SubjectID, input.Name, input.Color, input.ShowPractice, input.ShowSkills, input.ShowExams, input.ShowMocks, input.ShowLibrary}
	var rule question.CollectionRule
	if input.Rule != nil {
		rule = *input.Rule
	}
	args = append(args, rule.Source, rule.Year, input.Description, input.SortOrder, input.IsArchived)
	var row pgx.Row
	if input.ID == "" {
		row = tx.QueryRow(ctx, `INSERT INTO question_collections(path_id,subject_id,name,color,show_practice,show_skills,show_exams,show_mocks,show_library,rule_source,rule_year,description,sort_order,is_archived) VALUES($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING `+collectionFields, args...)
	} else {
		row = tx.QueryRow(ctx, `UPDATE question_collections SET name=$3,color=$4,show_practice=$5,show_skills=$6,show_exams=$7,show_mocks=$8,show_library=CASE WHEN $17::boolean THEN $9 ELSE show_library END,rule_source=CASE WHEN $15::boolean THEN $10 ELSE rule_source END,rule_year=CASE WHEN $15::boolean THEN $11::integer ELSE rule_year END,description=CASE WHEN $18::boolean THEN $12::text ELSE description END,sort_order=CASE WHEN $19::boolean THEN $13::integer ELSE sort_order END,is_archived=CASE WHEN $20::boolean THEN $14::boolean ELSE is_archived END,updated_at=now() WHERE path_id=$1::uuid AND subject_id=$2::uuid AND id=$16::uuid RETURNING `+collectionFields, append(args, input.Rule != nil, input.ID, input.ShowLibrarySet, input.DescriptionSet, input.SortOrderSet, input.IsArchivedSet)...)
	}
	c, err := readCollection(row)
	if err != nil {
		return question.Collection{}, err
	}
	if err = tx.QueryRow(ctx, `SELECT count(DISTINCT question_id)::int FROM effective_question_collection_members WHERE collection_id=$1::uuid`, c.ID).Scan(&c.QuestionCount); err != nil {
		return question.Collection{}, err
	}
	if err = r.writeAudit(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "questionbank.collection.save", ResourceType: "question_collection", ResourceID: c.ID, Metadata: map[string]any{"pathId": c.PathID, "subjectId": c.SubjectID, "hasRule": c.Rule != nil}}); err != nil {
		return question.Collection{}, err
	}
	return c, tx.Commit(ctx)
}
func (r *Repository) QuestionCollectionIDs(ctx context.Context, id string) ([]string, error) {
	var out []string
	err := r.db.QueryRow(ctx, `SELECT ARRAY(SELECT collection_id::text FROM question_collection_members WHERE question_id=q.id AND NOT is_excluded ORDER BY collection_id) FROM questions q WHERE q.id=$1::uuid`, id).Scan(&out)
	return out, mapError(err)
}
func replaceCollectionsTx(ctx context.Context, tx pgx.Tx, id, path, subject string, ids []string) error {
	if _, err := tx.Exec(ctx, `DELETE FROM question_collection_members WHERE question_id=$1::uuid AND NOT is_excluded`, id); err != nil {
		return err
	}
	if len(ids) == 0 {
		return nil
	}
	result, err := tx.Exec(ctx, `INSERT INTO question_collection_members(collection_id,question_id,path_id,subject_id)
 SELECT id,$1::uuid,path_id,subject_id FROM question_collections WHERE path_id=$2::uuid AND subject_id=$3::uuid AND id::text=ANY($4::text[]) ON CONFLICT (collection_id,question_id) DO UPDATE SET is_excluded=false`, id, path, subject, ids)
	if err != nil {
		return mapError(err)
	}
	if result.RowsAffected() != int64(len(ids)) {
		return question.ErrInvalidTaxonomy
	}
	return nil
}
func (r *Repository) SetQuestionCollectionIDs(ctx context.Context, actor, id string, ids []string) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	var path, subject string
	err = tx.QueryRow(ctx, `SELECT COALESCE(path_id::text,''),COALESCE(subject_id::text,'') FROM questions WHERE id=$1::uuid FOR UPDATE`, id).Scan(&path, &subject)
	if err != nil {
		return mapError(err)
	}
	if len(ids) > 0 && (path == "" || subject == "") {
		return question.ErrInvalidTaxonomy
	}
	if err = replaceCollectionsTx(ctx, tx, id, path, subject, ids); err != nil {
		return err
	}
	if err = r.writeAudit(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "questionbank.question.collections", ResourceType: "question", ResourceID: id, Metadata: map[string]any{"collectionIds": ids}}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// Shared visibility boundary for the learner catalog and staff assessment
// pickers. These SQL fragments use local aliases c (bank), s (subject), l
// (level). SurfaceExpr is a trusted SQL placeholder.
const activeCollectionPathsCTE = `active_paths AS (
 SELECT id FROM paths WHERE parent_path_id IS NULL AND status='active' AND COALESCE(presentation->>'isVisible','true')<>'false'
 UNION ALL SELECT p.id FROM paths p JOIN active_paths a ON a.id=p.parent_path_id WHERE p.status='active' AND COALESCE(p.presentation->>'isVisible','true')<>'false'
 )`

const visibleCollectionSubjectSQL = `s.status='active' AND COALESCE(s.presentation->>'isVisible','true')<>'false'
 AND (s.level_id IS NULL OR (l.status='active' AND COALESCE(l.presentation->>'isVisible','true')<>'false'))`

func visibleCollectionSurfaceSQL(surfaceExpr string) string {
	return `CASE ` + surfaceExpr + ` WHEN 'training' THEN c.show_practice WHEN 'skills' THEN c.show_skills WHEN 'tests' THEN c.show_exams WHEN 'mocks' THEN c.show_mocks WHEN 'library' THEN c.show_library ELSE false END`
}

func (r *Repository) CollectionCatalog(ctx context.Context, path, subject, surface string) ([]question.Collection, error) {
	rows, err := r.db.Query(ctx, `
 WITH RECURSIVE `+activeCollectionPathsCTE+`
	SELECT c.id::text,c.path_id::text,c.subject_id::text,c.name,c.color,c.show_practice,c.show_skills,c.show_exams,c.show_mocks,c.show_library,''::text,NULL::integer,c.description,c.sort_order,c.is_archived
 FROM question_collections c JOIN active_paths p ON p.id=c.path_id JOIN subjects s ON s.id=c.subject_id AND s.path_id=c.path_id
 LEFT JOIN levels l ON l.id=s.level_id
	WHERE c.path_id=$1::uuid AND ($2='' OR c.subject_id=NULLIF($2,'')::uuid) AND NOT c.is_archived
 AND `+visibleCollectionSubjectSQL+`
 AND `+visibleCollectionSurfaceSQL("$3")+`
	ORDER BY c.sort_order,lower(c.name),c.id LIMIT 200`, path, subject, surface)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []question.Collection{}
	for rows.Next() {
		c, e := readCollection(rows)
		if e != nil {
			return nil, e
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// ChangeCollectionMembers applies an explicit selection atomically and leaves every
// other bank membership and question version untouched.
func (r *Repository) ChangeCollectionMembers(ctx context.Context, actor, collectionID string, ids []string, add bool) (int, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)
	var path, subject string
	var ruleEnabled bool
	if err = tx.QueryRow(ctx, `SELECT path_id::text,subject_id::text,(rule_source<>'' OR rule_year IS NOT NULL) FROM question_collections WHERE id=$1::uuid FOR SHARE`, collectionID).Scan(&path, &subject, &ruleEnabled); err != nil {
		return 0, mapError(err)
	}
	var count int
	if err = tx.QueryRow(ctx, `SELECT count(*) FROM (
   SELECT id FROM questions WHERE id=ANY(ARRAY(SELECT unnest($1::text[])::uuid))
   AND path_id=$2::uuid AND subject_id=$3::uuid ORDER BY id FOR UPDATE
 ) selected`, ids, path, subject).Scan(&count); err != nil {
		return 0, mapError(err)
	}
	if count != len(ids) {
		return 0, question.ErrInvalidTaxonomy
	}
	changed, err := r.changeCollectionMembersTx(ctx, tx, actor, collectionID, path, subject, ids, add, ruleEnabled, false)
	if err != nil {
		return 0, err
	}
	if err = tx.Commit(ctx); err != nil {
		return 0, err
	}
	return changed, nil
}

func (r *Repository) changeCollectionMembersTx(ctx context.Context, tx pgx.Tx, actor, collectionID, path, subject string, ids []string, add, ruleEnabled, filtered bool) (int, error) {
	query := `DELETE FROM question_collection_members WHERE collection_id=$1::uuid AND NOT is_excluded AND question_id=ANY(ARRAY(SELECT unnest($2::text[])::uuid))`
	args := []any{collectionID, ids}
	if add || ruleEnabled {
		query = `INSERT INTO question_collection_members(collection_id,question_id,path_id,subject_id,is_excluded)
    SELECT $1::uuid,qid::uuid,$3::uuid,$4::uuid,$5 FROM unnest($2::text[]) qid
    ON CONFLICT (collection_id,question_id) DO UPDATE SET is_excluded=EXCLUDED.is_excluded
    WHERE question_collection_members.is_excluded IS DISTINCT FROM EXCLUDED.is_excluded`
		args = append(args, path, subject, !add)
	}
	result, err := tx.Exec(ctx, query, args...)
	if err != nil {
		return 0, mapError(err)
	}
	changed := int(result.RowsAffected())
	action := "questionbank.collection.members.remove"
	if add {
		action = "questionbank.collection.members.add"
	}
	if err = r.writeAudit(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: action, ResourceType: "question_collection", ResourceID: collectionID, Metadata: map[string]any{"selected": len(ids), "changed": changed, "allMatching": filtered}}); err != nil {
		return 0, err
	}
	return changed, nil
}
