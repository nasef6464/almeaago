package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/nasef6464/almeaago/internal/platform/cache"
	taxonomy "github.com/nasef6464/almeaago/internal/taxonomy/domain"
)

const (
	taxonomyBootstrapFullKey = "almeaa:cache:taxonomy:bootstrap:v1:full"
	taxonomyBootstrapCoreKey = "almeaa:cache:taxonomy:bootstrap:v1:core"
	taxonomyCacheTTL         = 15 * time.Minute
)

type pathPresRaw struct {
	IsVisible        *bool                 `json:"isVisible,omitempty"`
	Color            string                `json:"color,omitempty"`
	Icon             string                `json:"icon,omitempty"`
	IconURL          string                `json:"iconUrl,omitempty"`
	IconStyle        string                `json:"iconStyle,omitempty"`
	ShowInHome       *bool                 `json:"showInHome,omitempty"`
	ShowInNavbar     *bool                 `json:"showInNavbar,omitempty"`
	ShowSubjectCards *bool                 `json:"showSubjectCards,omitempty"`
	ShowMockExamCard *bool                 `json:"showMockExamCard,omitempty"`
	ShowPackageCard  *bool                 `json:"showPackageCard,omitempty"`
	Settings         taxonomy.PathSettings `json:"settings,omitempty"`
}

type levelPresRaw struct {
	IsVisible *bool  `json:"isVisible,omitempty"`
	Icon      string `json:"icon,omitempty"`
	IconURL   string `json:"iconUrl,omitempty"`
}

type subjectPresRaw struct {
	IsVisible *bool          `json:"isVisible,omitempty"`
	Color     string         `json:"color,omitempty"`
	Icon      string         `json:"icon,omitempty"`
	IconURL   string         `json:"iconUrl,omitempty"`
	IconStyle string         `json:"iconStyle,omitempty"`
	Settings  map[string]any `json:"settings,omitempty"`
}

type Repository struct {
	db      *pgxpool.Pool
	redis   *redis.Client
	cache   *cache.Store
	flights cache.FlightGroup
}

func New(db *pgxpool.Pool, redisClient ...*redis.Client) *Repository {
	r := &Repository{db: db}
	if len(redisClient) > 0 && redisClient[0] != nil {
		r.redis = redisClient[0]
		r.cache = cache.NewStore(redisClient[0])
	}
	return r
}

// PublicCatalogCacheStore exposes the taxonomy cache store so the commerce
// public catalog can reuse the same Redis wiring. It returns nil when taxonomy
// caching is not configured, keeping the commerce cache opt-in for tests and
// stub taxonomies.
func (r *Repository) PublicCatalogCacheStore() *cache.Store {
	if r == nil {
		return nil
	}
	return r.cache
}

// PublicBootstrap serves the cached bootstrap; on a miss publicBootstrap
// coalesces concurrent rebuilds through the FlightGroup so a burst of
// first requests runs the bootstrap queries once per instance.
func (r *Repository) PublicBootstrap(ctx context.Context, includeSkills bool) (taxonomy.Bootstrap, error) {
	key := taxonomyBootstrapCoreKey
	if includeSkills {
		key = taxonomyBootstrapFullKey
	}
	if r.cache != nil {
		var cached taxonomy.Bootstrap
		if hit, err := r.cache.GetJSON(ctx, key, &cached); err == nil && hit {
			return cached, nil
		}
	}
	return r.publicBootstrap(ctx, includeSkills)
}

func (r *Repository) publicBootstrap(ctx context.Context, includeSkills bool) (taxonomy.Bootstrap, error) {
	cacheKey := taxonomyBootstrapFullKey
	if !includeSkills {
		cacheKey = taxonomyBootstrapCoreKey
	}

	if r.cache != nil {
		var cached taxonomy.Bootstrap
		hit, err := r.cache.GetJSON(ctx, cacheKey, &cached)
		if err == nil && hit {
			return cached, nil
		}
	}

	// The bootstrap is read on nearly every page load and cached for 15
	// minutes; at expiry every concurrent miss would otherwise run the same
	// 4-5 taxonomy queries. Coalesce misses per cache key into one load.
	val, err, _ := r.flights.Do(ctx, cacheKey, func(loadCtx context.Context) (any, error) {
		if r.cache != nil {
			var cached taxonomy.Bootstrap
			hit, err := r.cache.GetJSON(loadCtx, cacheKey, &cached)
			if err == nil && hit {
				return cached, nil
			}
		}
		return r.loadPublicBootstrap(loadCtx, includeSkills, cacheKey)
	})
	if err != nil {
		return taxonomy.Bootstrap{}, err
	}
	return val.(taxonomy.Bootstrap), nil
}

func (r *Repository) loadPublicBootstrap(ctx context.Context, includeSkills bool, cacheKey string) (taxonomy.Bootstrap, error) {
	if r.db == nil {
		return taxonomy.Bootstrap{}, errors.New("postgres pool is not initialized")
	}

	result := taxonomy.Bootstrap{
		Paths: []taxonomy.Path{}, Levels: []taxonomy.Level{},
		Subjects: []taxonomy.Subject{}, Skills: []taxonomy.Skill{},
	}

	pathRows, err := r.db.Query(ctx, `
		SELECT id::text, code, name, COALESCE(parent_path_id::text, ''), description, sort_order, COALESCE(presentation, '{}'::jsonb)
		FROM paths
		WHERE status = 'active'
		ORDER BY sort_order, id
	`)
	if err != nil {
		return result, err
	}
	for pathRows.Next() {
		var row taxonomy.Path
		var presBytes []byte
		if err := pathRows.Scan(&row.ID, &row.Code, &row.Name, &row.ParentPathID, &row.Description, &row.SortOrder, &presBytes); err != nil {
			pathRows.Close()
			return result, err
		}
		if len(presBytes) > 0 {
			var pres pathPresRaw
			if err := json.Unmarshal(presBytes, &pres); err == nil {
				row.IsVisible = pres.IsVisible
				row.Color = pres.Color
				row.Icon = pres.Icon
				row.IconURL = pres.IconURL
				row.IconStyle = pres.IconStyle
				row.ShowInHome = pres.ShowInHome
				row.ShowInNavbar = pres.ShowInNavbar
				row.ShowSubjectCards = pres.ShowSubjectCards
				row.ShowMockExamCard = pres.ShowMockExamCard
				row.ShowPackageCard = pres.ShowPackageCard
				row.Settings = pres.Settings
			}
		}
		result.Paths = append(result.Paths, row)
	}
	if err := pathRows.Err(); err != nil {
		pathRows.Close()
		return result, err
	}
	pathRows.Close()

	levelRows, err := r.db.Query(ctx, `
		SELECT l.id::text, l.path_id::text, l.code, l.name, l.sort_order, COALESCE(l.presentation, '{}'::jsonb)
		FROM levels l
		JOIN paths p ON p.id = l.path_id AND p.status = 'active'
		WHERE l.status = 'active'
		ORDER BY p.sort_order, l.sort_order, l.id
	`)
	if err != nil {
		return result, err
	}
	for levelRows.Next() {
		var row taxonomy.Level
		var presBytes []byte
		if err := levelRows.Scan(&row.ID, &row.PathID, &row.Code, &row.Name, &row.SortOrder, &presBytes); err != nil {
			levelRows.Close()
			return result, err
		}
		if len(presBytes) > 0 {
			var pres levelPresRaw
			if err := json.Unmarshal(presBytes, &pres); err == nil {
				row.IsVisible = pres.IsVisible
				row.Icon = pres.Icon
				row.IconURL = pres.IconURL
			}
		}
		result.Levels = append(result.Levels, row)
	}
	if err := levelRows.Err(); err != nil {
		levelRows.Close()
		return result, err
	}
	levelRows.Close()

	subjectRows, err := r.db.Query(ctx, `
		SELECT s.id::text, s.path_id::text, COALESCE(s.level_id::text, ''), s.code, s.name, s.sort_order, COALESCE(s.presentation, '{}'::jsonb)
		FROM subjects s
		JOIN paths p ON p.id = s.path_id AND p.status = 'active'
		LEFT JOIN levels l ON l.id = s.level_id AND l.path_id = s.path_id
		WHERE s.status = 'active'
		  AND (s.level_id IS NULL OR l.status = 'active')
		ORDER BY p.sort_order, s.sort_order, s.id
	`)
	if err != nil {
		return result, err
	}
	for subjectRows.Next() {
		var row taxonomy.Subject
		var presBytes []byte
		if err := subjectRows.Scan(&row.ID, &row.PathID, &row.LevelID, &row.Code, &row.Name, &row.SortOrder, &presBytes); err != nil {
			subjectRows.Close()
			return result, err
		}
		if len(presBytes) > 0 {
			var pres subjectPresRaw
			if err := json.Unmarshal(presBytes, &pres); err == nil {
				row.IsVisible = pres.IsVisible
				row.Color = pres.Color
				row.Icon = pres.Icon
				row.IconURL = pres.IconURL
				row.IconStyle = pres.IconStyle
				row.Settings = pres.Settings
			}
		}
		result.Subjects = append(result.Subjects, row)
	}
	if err := subjectRows.Err(); err != nil {
		subjectRows.Close()
		return result, err
	}
	subjectRows.Close()

	if !includeSkills {
		result = filterPublicVisibility(result)
		if r.cache != nil {
			_ = r.cache.SetJSON(ctx, cacheKey, result, taxonomyCacheTTL)
		}
		return result, nil
	}
	result.Sections, err = r.skillSections(ctx, false)
	if err != nil {
		return result, err
	}

	skillRows, err := r.db.Query(ctx, `
		SELECT sk.id::text, sk.subject_id::text, COALESCE(sk.parent_skill_id::text, ''),
		       sk.code, sk.name, sk.description, sk.kind, sk.sort_order, COALESCE(sec.id::text, '')
		FROM skills sk
		JOIN subjects s ON s.id = sk.subject_id AND s.status = 'active'
		JOIN paths p ON p.id = s.path_id AND p.status = 'active'
		LEFT JOIN levels l ON l.id = s.level_id AND l.path_id = s.path_id
		LEFT JOIN skills parent ON parent.id = sk.parent_skill_id
		LEFT JOIN taxonomy_skill_sections sec ON sec.id = COALESCE(sk.section_id, parent.section_id) AND sec.subject_id = sk.subject_id AND sec.status = 'active'
		WHERE sk.status = 'active'
		  AND (s.level_id IS NULL OR l.status = 'active')
		  AND (sk.parent_skill_id IS NULL OR
		       (parent.status = 'active' AND parent.kind = 'main' AND parent.subject_id = sk.subject_id))
		ORDER BY p.sort_order, s.sort_order, sk.sort_order, sk.id
	`)
	if err != nil {
		return result, err
	}
	defer skillRows.Close()
	for skillRows.Next() {
		var row taxonomy.Skill
		if err := skillRows.Scan(&row.ID, &row.SubjectID, &row.ParentSkillID, &row.Code, &row.Name, &row.Description, &row.Kind, &row.SortOrder, &row.SectionID); err != nil {
			return result, err
		}
		result.Skills = append(result.Skills, row)
	}
	if err := skillRows.Err(); err != nil {
		return result, err
	}
	result = filterPublicVisibility(result)
	if r.cache != nil {
		_ = r.cache.SetJSON(ctx, cacheKey, result, taxonomyCacheTTL)
	}
	return result, nil
}

func (r *Repository) AdminBootstrap(ctx context.Context) (taxonomy.Bootstrap, error) {
	result := taxonomy.Bootstrap{
		Paths: []taxonomy.Path{}, Levels: []taxonomy.Level{},
		Subjects: []taxonomy.Subject{}, Skills: []taxonomy.Skill{},
	}

	pathRows, err := r.db.Query(ctx, `
		SELECT id::text, code, name, COALESCE(parent_path_id::text, ''), description, sort_order, status, COALESCE(presentation, '{}'::jsonb)
		FROM paths
		ORDER BY sort_order, id
	`)
	if err != nil {
		return result, err
	}
	for pathRows.Next() {
		var row taxonomy.Path
		var presBytes []byte
		if err := pathRows.Scan(&row.ID, &row.Code, &row.Name, &row.ParentPathID, &row.Description, &row.SortOrder, &row.Status, &presBytes); err != nil {
			pathRows.Close()
			return result, err
		}
		if len(presBytes) > 0 {
			var pres pathPresRaw
			if err := json.Unmarshal(presBytes, &pres); err == nil {
				row.IsVisible = pres.IsVisible
				row.Color = pres.Color
				row.Icon = pres.Icon
				row.IconURL = pres.IconURL
				row.IconStyle = pres.IconStyle
				row.ShowInHome = pres.ShowInHome
				row.ShowInNavbar = pres.ShowInNavbar
				row.ShowSubjectCards = pres.ShowSubjectCards
				row.ShowMockExamCard = pres.ShowMockExamCard
				row.ShowPackageCard = pres.ShowPackageCard
				row.Settings = pres.Settings
			}
		}
		result.Paths = append(result.Paths, row)
	}
	if err := pathRows.Err(); err != nil {
		pathRows.Close()
		return result, err
	}
	pathRows.Close()

	levelRows, err := r.db.Query(ctx, `
		SELECT id::text, path_id::text, code, name, sort_order, status, COALESCE(presentation, '{}'::jsonb)
		FROM levels
		ORDER BY path_id, sort_order, id
	`)
	if err != nil {
		return result, err
	}
	for levelRows.Next() {
		var row taxonomy.Level
		var presBytes []byte
		if err := levelRows.Scan(&row.ID, &row.PathID, &row.Code, &row.Name, &row.SortOrder, &row.Status, &presBytes); err != nil {
			levelRows.Close()
			return result, err
		}
		if len(presBytes) > 0 {
			var pres levelPresRaw
			if err := json.Unmarshal(presBytes, &pres); err == nil {
				row.IsVisible = pres.IsVisible
				row.Icon = pres.Icon
				row.IconURL = pres.IconURL
			}
		}
		result.Levels = append(result.Levels, row)
	}
	if err := levelRows.Err(); err != nil {
		levelRows.Close()
		return result, err
	}
	levelRows.Close()

	subjectRows, err := r.db.Query(ctx, `
		SELECT id::text, path_id::text, COALESCE(level_id::text, ''), code, name, sort_order, status, COALESCE(presentation, '{}'::jsonb)
		FROM subjects
		ORDER BY path_id, sort_order, id
	`)
	if err != nil {
		return result, err
	}
	for subjectRows.Next() {
		var row taxonomy.Subject
		var presBytes []byte
		if err := subjectRows.Scan(&row.ID, &row.PathID, &row.LevelID, &row.Code, &row.Name, &row.SortOrder, &row.Status, &presBytes); err != nil {
			subjectRows.Close()
			return result, err
		}
		if len(presBytes) > 0 {
			var pres subjectPresRaw
			if err := json.Unmarshal(presBytes, &pres); err == nil {
				row.IsVisible = pres.IsVisible
				row.Color = pres.Color
				row.Icon = pres.Icon
				row.IconURL = pres.IconURL
				row.IconStyle = pres.IconStyle
				row.Settings = pres.Settings
			}
		}
		result.Subjects = append(result.Subjects, row)
	}
	if err := subjectRows.Err(); err != nil {
		subjectRows.Close()
		return result, err
	}
	subjectRows.Close()

	result.Sections, err = r.skillSections(ctx, true)
	if err != nil {
		return result, err
	}
	skillRows, err := r.db.Query(ctx, `
		SELECT sk.id::text, sk.subject_id::text, COALESCE(sk.parent_skill_id::text, ''),
		       sk.code, sk.name, sk.description, sk.kind, sk.sort_order, sk.status, COALESCE(sk.section_id::text, parent.section_id::text, '')
		FROM skills sk LEFT JOIN skills parent ON parent.id=sk.parent_skill_id AND parent.subject_id=sk.subject_id
		ORDER BY sk.subject_id, sk.kind, sk.sort_order, sk.id
	`)
	if err != nil {
		return result, err
	}
	defer skillRows.Close()
	for skillRows.Next() {
		var row taxonomy.Skill
		if err := skillRows.Scan(&row.ID, &row.SubjectID, &row.ParentSkillID, &row.Code, &row.Name, &row.Description, &row.Kind, &row.SortOrder, &row.Status, &row.SectionID); err != nil {
			return result, err
		}
		result.Skills = append(result.Skills, row)
	}
	if err := skillRows.Err(); err != nil {
		return result, err
	}
	return result, nil
}

// ValidateMasteryGoalScope is Taxonomy's narrow read contract for learner goals.
// It validates only active canonical path/subject identity; Learning owns goal state.
func (r *Repository) ValidateMasteryGoalScope(ctx context.Context, pathID, subjectID string) (bool, error) {
	if subjectID == "" {
		var ok bool
		err := r.db.QueryRow(ctx, `
			SELECT EXISTS(
				SELECT 1
				FROM paths p
				WHERE p.id=$1::uuid AND p.status='active'
              AND NOT EXISTS (
                WITH RECURSIVE ancestors AS (
                    SELECT parent.id, parent.parent_path_id, parent.status, ARRAY[parent.id] AS visited
                    FROM paths child JOIN paths parent ON parent.id = child.parent_path_id
                    WHERE child.id = p.id
                    UNION ALL
                    SELECT parent.id, parent.parent_path_id, parent.status, a.visited || parent.id
                    FROM ancestors a JOIN paths parent ON parent.id = a.parent_path_id
                    WHERE NOT parent.id = ANY(a.visited)
                )
                SELECT 1 FROM ancestors WHERE status <> 'active'
              )
			)
		`, pathID).Scan(&ok)
		return ok, err
	}
	var ok bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1
			FROM subjects s
			JOIN paths p ON p.id=s.path_id
			LEFT JOIN levels l ON l.id=s.level_id AND l.path_id=s.path_id
			WHERE p.id=$1::uuid
			  AND s.id=$2::uuid
			  AND p.status='active'
              AND NOT EXISTS (
                WITH RECURSIVE ancestors AS (
                    SELECT parent.id, parent.parent_path_id, parent.status, ARRAY[parent.id] AS visited
                    FROM paths child JOIN paths parent ON parent.id = child.parent_path_id
                    WHERE child.id = p.id
                    UNION ALL
                    SELECT parent.id, parent.parent_path_id, parent.status, a.visited || parent.id
                    FROM ancestors a JOIN paths parent ON parent.id = a.parent_path_id
                    WHERE NOT parent.id = ANY(a.visited)
                )
                SELECT 1 FROM ancestors WHERE status <> 'active'
              )
			  AND s.status='active'
			  AND (s.level_id IS NULL OR l.status='active')
		)
	`, pathID, subjectID).Scan(&ok)
	return ok, err
}

// ValidateStudyPlanScope is Taxonomy's bounded read contract for learner Study Plans.
// Empty subjectIDs means "all active subjects under this path"; otherwise every ID must be
// active and belong to the exact active path.
func (r *Repository) ValidateStudyPlanScope(ctx context.Context, pathID string, subjectIDs []string) (bool, error) {
	var ok bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1 FROM paths p
			WHERE p.id=$1::uuid AND p.status='active'
              AND NOT EXISTS (
                WITH RECURSIVE ancestors AS (
                    SELECT parent.id, parent.parent_path_id, parent.status, ARRAY[parent.id] AS visited
                    FROM paths child JOIN paths parent ON parent.id = child.parent_path_id
                    WHERE child.id = p.id
                    UNION ALL
                    SELECT parent.id, parent.parent_path_id, parent.status, a.visited || parent.id
                    FROM ancestors a JOIN paths parent ON parent.id = a.parent_path_id
                    WHERE NOT parent.id = ANY(a.visited)
                )
                SELECT 1 FROM ancestors WHERE status <> 'active'
              )
		)
		AND NOT EXISTS(
			SELECT 1
			FROM unnest($2::text[]) requested(subject_id)
			LEFT JOIN subjects s
			  ON s.id=CASE WHEN requested.subject_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN requested.subject_id::uuid END
			 AND s.path_id=$1::uuid
			 AND s.status='active'
			 AND (s.level_id IS NULL OR EXISTS (
			   SELECT 1 FROM levels l WHERE l.id=s.level_id AND l.path_id=s.path_id AND l.status='active'
			 ))
			WHERE s.id IS NULL
		)
	`, pathID, subjectIDs).Scan(&ok)
	return ok, err
}
