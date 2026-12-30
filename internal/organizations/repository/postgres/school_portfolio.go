package postgres

import (
	"context"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// The same operational facts feed the ordinary scoped school list, school detail,
// and the admin-only directory. They are setup indicators, not access decisions.
const schoolStatsProjection = `
(SELECT count(*)::int FROM classes c WHERE c.school_id = s.id AND c.status = 'active') AS classes_count,
			(SELECT count(*)::int FROM school_memberships sm WHERE sm.school_id = s.id AND sm.role = 'student' AND sm.status = 'active') AS students_count,
			(SELECT count(*)::int FROM school_memberships sm WHERE sm.school_id = s.id AND sm.role = 'teacher' AND sm.status = 'active') AS teachers_count,
			(SELECT count(DISTINCT scope.supervisor_user_id)::int FROM school_supervisor_scopes scope WHERE scope.school_id = s.id AND scope.status = 'active') AS supervisors_count,
			(SELECT count(*)::int FROM commerce_entitlements ce WHERE ce.school_id = s.id AND ce.subject_type = 'school' AND ce.status = 'active' AND ce.starts_at <= now() AND (ce.expires_at IS NULL OR ce.expires_at > now())) AS active_packages_count,
			(SELECT count(*)::int FROM commerce_access_codes cac WHERE cac.school_id = s.id AND cac.status = 'active' AND cac.starts_at <= now() AND cac.expires_at > now() AND cac.current_uses < cac.max_uses) AS active_access_codes_count,
			COALESCE((SELECT sc.status FROM school_contracts sc WHERE sc.school_id = s.id), 'none') AS contract_status,
 EXISTS(SELECT 1 FROM school_contracts sc WHERE sc.school_id=s.id AND sc.status='active'
   AND (sc.valid_from IS NULL OR sc.valid_from<=now()) AND (sc.valid_until IS NULL OR sc.valid_until>=now())) AS contract_effective`

const portfolioFacts = `, facts AS (
 SELECT s.id,s.code,s.name,s.status,s.metadata,s.created_at,s.updated_at,` + schoolStatsProjection + `
 FROM candidates s
), scored AS (
 SELECT *, 20 * ((classes_count>0)::int + (students_count>0)::int +
 (teachers_count>0 OR supervisors_count>0)::int +
 (contract_effective OR active_packages_count>0)::int + (active_access_codes_count>0)::int) AS readiness_score
 FROM facts
)`

const portfolioCandidateSearch = "SELECT * FROM schools WHERE status='active' AND ($1='' OR strpos(lower(name),lower($1))>0 OR strpos(lower(code),lower($1))>0)"
const portfolioProjection = "SELECT id::text,code,name,status,metadata,created_at,updated_at,classes_count,students_count,teachers_count,supervisors_count,active_packages_count,active_access_codes_count,contract_status,contract_effective,readiness_score FROM scored"

func (r *Repository) SchoolPortfolio(ctx context.Context, q org.SchoolPortfolioQuery) (org.SchoolPortfolioPage, error) {
	args := []any{q.Search, q.Limit + 1, (q.Page - 1) * q.Limit}
	var sql string
	if q.Readiness == "all" {
		// Bound the facts to the requested page before evaluating correlated counts.
		sql = "WITH candidates AS MATERIALIZED (" + portfolioCandidateSearch + " ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3)" + portfolioFacts + portfolioProjection + " ORDER BY created_at DESC,id DESC"
	} else {
		// Readiness must be calculated before filtering and pagination.
		args = append(args, q.Readiness)
		sql = "WITH candidates AS (" + portfolioCandidateSearch + ")" + portfolioFacts + portfolioProjection + `
 WHERE ($4='ready' AND readiness_score>=80)
 OR ($4='near_ready' AND readiness_score>=40 AND readiness_score<80)
 OR ($4='needs_setup' AND readiness_score<40)
 ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3`
	}
	rows, err := r.db.Query(ctx, sql, args...)
	if err != nil {
		return org.SchoolPortfolioPage{}, err
	}
	defer rows.Close()
	out := org.SchoolPortfolioPage{Schools: []org.SchoolPortfolioRow{}, Page: q.Page, Limit: q.Limit}
	for rows.Next() {
		var item org.SchoolPortfolioRow
		item.School, err = scanSchoolWithStats(rows, &item.ReadinessScore)
		if err != nil {
			return org.SchoolPortfolioPage{}, err
		}
		item.ContractEffective = item.School.Stats.ContractEffective
		out.Schools = append(out.Schools, item)
	}
	if err = rows.Err(); err != nil {
		return org.SchoolPortfolioPage{}, err
	}
	if len(out.Schools) > q.Limit {
		out.HasMore = true
		out.Schools = out.Schools[:q.Limit]
	}
	return out, nil
}

func (r *Repository) SchoolPortfolioSummary(ctx context.Context) (org.SchoolPortfolioSummary, error) {
	var out org.SchoolPortfolioSummary
	err := r.db.QueryRow(ctx, "WITH candidates AS (SELECT * FROM schools WHERE status='active')"+portfolioFacts+`
 SELECT count(*),count(*) FILTER(WHERE readiness_score>=80),
 count(*) FILTER(WHERE readiness_score>=40 AND readiness_score<80),count(*) FILTER(WHERE readiness_score<40),
 COALESCE(sum(students_count),0)::bigint,COALESCE(sum(classes_count),0)::bigint,now() FROM scored`).Scan(
		&out.TotalSchools, &out.Ready, &out.NearReady, &out.NeedsSetup, &out.TotalStudents, &out.TotalClasses, &out.AsOf)
	return out, err
}
