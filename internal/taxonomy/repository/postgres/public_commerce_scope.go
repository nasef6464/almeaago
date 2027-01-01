package postgres

import "context"

// PublicCommerceScopeVisible applies the same public path/subject/level
// lifecycle as discovery. Navigation presentation flags and purchase/grant
// eligibility remain separate policies. Non-UUID ids match nothing (the
// CASE guards keep the index-friendly uuid comparison from raising 22P02
// on user-supplied filter values, as the old ::text form never did).
func (r *Repository) PublicCommerceScopeVisible(ctx context.Context, pathID, subjectID string) (bool, error) {
	if pathID == "" && subjectID == "" {
		return false, nil
	}
	var visible bool
	err := r.db.QueryRow(ctx, `
		WITH RECURSIVE public_paths AS (
			SELECT id FROM paths WHERE parent_path_id IS NULL AND status='active' AND COALESCE(presentation->>'isVisible','true') <> 'false'
			UNION ALL
			SELECT p.id FROM paths p JOIN public_paths parent ON parent.id=p.parent_path_id
			WHERE p.status='active' AND COALESCE(p.presentation->>'isVisible','true') <> 'false'
		)
		SELECT EXISTS (
			SELECT 1 FROM public_paths p WHERE p.id=CASE WHEN $1 ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN $1::uuid END AND $2=''
		) OR EXISTS (
			SELECT 1 FROM subjects s
			JOIN public_paths p ON p.id=s.path_id
			LEFT JOIN levels level ON level.id=s.level_id AND level.path_id=p.id
			WHERE s.id=CASE WHEN $2 ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN $2::uuid END AND ($1='' OR p.id=CASE WHEN $1 ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN $1::uuid END)
			AND s.status='active'
			AND COALESCE(s.presentation->>'isVisible','true') <> 'false'
			AND (s.level_id IS NULL OR (level.status='active' AND COALESCE(level.presentation->>'isVisible','true') <> 'false'))
		)
	`, pathID, subjectID).Scan(&visible)
	return visible, err
}
