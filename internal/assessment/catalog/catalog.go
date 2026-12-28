// Package catalog exposes published platform assessment summaries. It never
// authorizes assessment sessions, question reads, attempts or scoring.
package catalog

import (
	"context"
	"encoding/json"
	"github.com/jackc/pgx/v5/pgxpool"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	"net/http"
)

type MockSummary struct {
	Banks            []assessment.CollectionLabel `json:"banks,omitempty"`
	ID               string                       `json:"id"`
	PathID           string                       `json:"pathId"`
	SubjectID        string                       `json:"subjectId,omitempty"`
	Title            string                       `json:"title"`
	QuestionCount    int                          `json:"questionCount"`
	SectionCount     int                          `json:"sectionCount"`
	TimeLimitSeconds int                          `json:"timeLimitSeconds"`
	TimingMode       string                       `json:"timingMode"`
}
type Repository interface {
	ListPublicMocks(context.Context) ([]MockSummary, error)
}
type Service struct{ repo Repository }

func NewService(repo Repository) *Service { return &Service{repo: repo} }
func (s *Service) List(ctx context.Context) ([]MockSummary, error) {
	rows, err := s.repo.ListPublicMocks(ctx)
	if rows == nil {
		rows = []MockSummary{}
	}
	return rows, err
}

// NewHandler mounts at GET /api/v1/public/mock-exams (strip the mount prefix).
func NewHandler(service *Service) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			w.Header().Set("Allow", "GET")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		rows, err := service.List(r.Context())
		if err != nil {
			http.Error(w, "mock catalog unavailable", http.StatusServiceUnavailable)
			return
		}
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		// Same list for every visitor: edge-cache briefly. Expire the cached listing after at most 60 seconds at the edge.
		w.Header().Set("Cache-Control", "public, max-age=30, s-maxage=60")
		json.NewEncoder(w).Encode(map[string]any{"mocks": rows})
	})
}

type Postgres struct{ db *pgxpool.Pool }

func NewPostgres(db *pgxpool.Pool) *Postgres { return &Postgres{db: db} }
func (r *Postgres) ListPublicMocks(ctx context.Context) ([]MockSummary, error) {
	rows, err := r.db.Query(ctx, publicMocksSQL)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []MockSummary{}
	for rows.Next() {
		var row MockSummary
		if err := rows.Scan(&row.ID, &row.PathID, &row.SubjectID, &row.Title, &row.QuestionCount, &row.SectionCount, &row.TimeLimitSeconds, &row.TimingMode, &row.Banks); err != nil {
			return nil, err
		}
		result = append(result, row)
	}
	return result, rows.Err()
}

// Read only the canonical published version. Recursive ancestry hides descendants
// of inactive/archived paths; counts never join question bodies or answer tables.
const publicMocksSQL = `
 WITH RECURSIVE active_paths AS (
 SELECT id FROM paths WHERE parent_path_id IS NULL AND status='active' AND COALESCE(presentation->>'isVisible','true') <> 'false'
 UNION ALL SELECT p.id FROM paths p JOIN active_paths a ON p.parent_path_id=a.id WHERE p.status='active' AND COALESCE(p.presentation->>'isVisible','true') <> 'false'
 )
 SELECT a.id::text,v.path_id::text,COALESCE(v.subject_id::text,''),v.title,
 (SELECT count(*) FROM assessment_version_questions q WHERE q.assessment_id=a.id AND q.assessment_version=a.published_version),
 (SELECT count(*) FROM assessment_sections s WHERE s.assessment_id=a.id AND s.assessment_version=a.published_version),
 CASE WHEN timing.strict AND timing.total > 0 AND timing.timed=timing.total
 THEN LEAST(COALESCE(v.time_limit_seconds,timing.seconds),timing.seconds)
 ELSE COALESCE(v.time_limit_seconds,0) END::integer,
 CASE WHEN timing.strict AND timing.total > 0 AND timing.timed=timing.total THEN 'sections'
 WHEN v.time_limit_seconds IS NOT NULL THEN 'global'
 WHEN timing.strict AND timing.timed>0 THEN 'partial_sections' ELSE 'untimed' END,
 assessment_bank_labels(v.presentation,v.path_id,'mocks')
 FROM assessments a JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=a.published_version
 JOIN active_paths p ON p.id=v.path_id
 CROSS JOIN LATERAL (
 SELECT count(*) AS total,count(s.time_limit_seconds) AS timed,sum(s.time_limit_seconds) AS seconds,
 COALESCE(v.mock_strict_section_lock,false) AND COALESCE(v.mock_presentation_mode,'') <> 'flexible' AS strict
 FROM assessment_sections s WHERE s.assessment_id=a.id AND s.assessment_version=a.published_version
 ) timing
 LEFT JOIN subjects sub ON sub.id=v.subject_id
 LEFT JOIN levels l ON l.id=sub.level_id
 WHERE a.owner_type='platform' AND a.workflow_status='approved' AND a.is_published AND a.is_visible
 AND v.version_status='published' AND v.assessment_kind='mock'
 AND NOT (COALESCE(v.mock_category,'')='specialized' AND v.subject_id IS NOT NULL)
 AND (SELECT count(*) FROM assessment_version_questions q WHERE q.assessment_id=a.id AND q.assessment_version=a.published_version) > 0
 AND (v.subject_id IS NULL OR (sub.path_id=v.path_id AND sub.status='active' AND COALESCE(sub.presentation->>'isVisible','true') <> 'false' AND (sub.level_id IS NULL OR (l.status='active' AND COALESCE(l.presentation->>'isVisible','true') <> 'false'))))
 ORDER BY a.created_at,a.id`
