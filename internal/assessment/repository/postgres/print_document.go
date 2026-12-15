package postgres

import (
	"context"
	"encoding/json"
	"fmt"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

// PrintDocument returns one printable copy of one assessment version: the
// explicitly pinned version when version is non-nil, otherwise the
// published version when present, else current. Distribution mode serves
// published versions only (published/superseded, or the published_version
// pointer) and refuses a draft with ErrPrintNotPublished; preview mode is
// the separate staff draft preview and marks unpublished versions IsDraft
// so the sheet is labelled. A pinned version that does
// not exist is ErrNotFound, hidden exactly like an out-of-scope assessment.
// Authorization is decided in the same query as the document header: platform admin, the
// assessment creator, its owner/assigned teacher, an authorized school
// director, a whole-school or legacy supervisor, a class-scoped supervisor
// whose classes are targeted, or a teacher with an active teaching
// assignment to a targeted class in the assessment subject. Anyone else
// (including student and parent roles) gets ErrNotFound. The student
// variant never selects the correct option or explanation. Defensive
// review (Instinct 2026-12-14): a cancelled assignment grants nothing, a
// suspended owning or assigned school blocks non-admin printing, and
// every answer-key access writes an audit row before the key is returned.
func (r *Repository) PrintDocument(ctx context.Context, actor string, roles []identity.Role, assessmentID string, variant assessment.PrintVariant, version *int, mode assessment.PrintMode) (assessment.PrintDocument, error) {
	if !assessment.ValidPrintVariant(variant) || !assessment.ValidPrintMode(mode) || (version != nil && *version < 1) {
		return assessment.PrintDocument{}, assessment.ErrInvalidInput
	}
	staff := has(roles, identity.RoleAdmin) || has(roles, identity.RoleTeacher) ||
		has(roles, identity.RoleSupervisor) || has(roles, identity.RoleSchoolAdmin)
	if !staff {
		return assessment.PrintDocument{}, assessment.ErrNotFound
	}
	var pinned any
	if version != nil {
		pinned = *version
	}
	var doc assessment.PrintDocument
	var resolvedVersion int
	var versionPublished bool
	err := r.db.QueryRow(ctx, `
		SELECT a.id::text, a.assessment_code, v.title,
		       COALESCE($4::int, a.published_version, a.current_version),
		       COALESCE(school.name, ''), COALESCE(subject.name, ''),
		       (v.version_status IN ('published', 'superseded')
		         OR COALESCE(COALESCE($4::int, a.published_version, a.current_version) = a.published_version, false))
		FROM assessments a
		JOIN assessment_versions v
		  ON v.assessment_id = a.id
		 AND v.version = COALESCE($4::int, a.published_version, a.current_version)
		LEFT JOIN schools school ON school.id = a.owner_school_id
		LEFT JOIN subjects subject ON subject.id = v.subject_id
		WHERE a.id = $1::uuid AND (
		  $3::boolean
		  OR a.owner_school_id IS NULL
		  OR EXISTS (SELECT 1 FROM schools os
		    WHERE os.id = a.owner_school_id AND os.status = 'active')
		) AND (
		  $3::boolean
		  OR a.created_by = $2::uuid
		  OR (a.owner_type = 'teacher' AND (a.owner_user_id = $2::uuid OR a.assigned_teacher_id = $2::uuid))
		  OR (a.owner_type = 'school' AND a.assigned_teacher_id = $2::uuid)
		  OR (a.owner_type = 'school' AND EXISTS (
		    SELECT 1 FROM school_memberships sm
		    JOIN school_membership_permissions smp ON smp.membership_id = sm.id
		    JOIN school_contracts sc ON sc.school_id = a.owner_school_id
		    JOIN school_contract_modules scm ON scm.contract_id = sc.id
		    WHERE sm.school_id = a.owner_school_id AND sm.user_id = $2::uuid
		      AND sm.role = 'school_admin' AND sm.status = 'active'
		      AND smp.permission = 'SCHOOL_ASSESSMENTS_MANAGE'
		      AND sc.status = 'active'
		      AND (sc.valid_from IS NULL OR sc.valid_from <= now())
		      AND (sc.valid_until IS NULL OR sc.valid_until >= now())
		      AND scm.module_code = 'SCHOOL_ASSESSMENTS' AND scm.enabled = true))
		  OR (a.owner_type = 'school' AND EXISTS (
		    SELECT 1 FROM school_supervisor_scopes ss
		    WHERE ss.school_id = a.owner_school_id AND ss.supervisor_user_id = $2::uuid
		      AND ss.status = 'active' AND ss.scope_type = 'school'))
		  OR (a.owner_type = 'school'
		    AND EXISTS (SELECT 1 FROM school_memberships sm
		      WHERE sm.school_id = a.owner_school_id AND sm.user_id = $2::uuid
		        AND sm.role = 'supervisor' AND sm.status = 'active')
		    AND NOT EXISTS (SELECT 1 FROM school_supervisor_scopes ss
		      WHERE ss.school_id = a.owner_school_id AND ss.supervisor_user_id = $2::uuid
		        AND ss.status = 'active'))
		  OR EXISTS (
		    SELECT 1 FROM assessment_assignments aa
		    WHERE aa.assessment_id = a.id AND aa.school_id IS NOT NULL
		      AND aa.status <> 'cancelled'
		      AND EXISTS (SELECT 1 FROM schools asch
		        WHERE asch.id = aa.school_id AND asch.status = 'active') AND (
		      EXISTS (SELECT 1 FROM school_supervisor_scopes ss
		        WHERE ss.school_id = aa.school_id AND ss.supervisor_user_id = $2::uuid
		          AND ss.status = 'active' AND ss.scope_type = 'class' AND (
		            aa.targets_entire_school
		            OR EXISTS (SELECT 1 FROM assessment_assignment_classes ac
		              WHERE ac.assignment_id = aa.id AND ac.class_id = ss.class_id)
		            OR EXISTS (SELECT 1 FROM assessment_assignment_users au
		              JOIN class_memberships cm ON cm.user_id = au.user_id
		                AND cm.class_id = ss.class_id AND cm.status = 'active'
		              WHERE au.assignment_id = aa.id)))
		      OR EXISTS (SELECT 1 FROM teaching_assignments ta
		        WHERE ta.school_id = aa.school_id AND ta.teacher_id = $2::uuid
		          AND ta.status = 'active'
		          AND (v.subject_id IS NULL OR ta.subject_id IS NULL OR ta.subject_id = v.subject_id)
		          AND (
		            aa.targets_entire_school
		            OR EXISTS (SELECT 1 FROM assessment_assignment_classes ac
		              WHERE ac.assignment_id = aa.id AND ac.class_id = ta.class_id)
		            OR EXISTS (SELECT 1 FROM assessment_assignment_users au
		              JOIN class_memberships cm ON cm.user_id = au.user_id
		                AND cm.class_id = ta.class_id AND cm.status = 'active'
		              WHERE au.assignment_id = aa.id)))
		    ))
		)`, assessmentID, actor, has(roles, identity.RoleAdmin), pinned).
		Scan(&doc.AssessmentID, &doc.Code, &doc.Title, &resolvedVersion, &doc.SchoolName, &doc.SubjectName, &versionPublished)
	if err != nil {
		return assessment.PrintDocument{}, mapError(err)
	}
	if mode == assessment.PrintDistribution && !versionPublished {
		// In-scope staff learn the version is a draft; out-of-scope
		// callers never reach here because the header query hid the row.
		return assessment.PrintDocument{}, assessment.ErrPrintNotPublished
	}
	doc.Version = resolvedVersion
	doc.Variant = variant
	doc.Mode = mode
	doc.IsDraft = !versionPublished
	doc.Sections = []assessment.PrintSection{}
	doc.Questions = []assessment.PrintQuestion{}

	rows, err := r.db.Query(ctx, `SELECT id::text, title, sort_order FROM assessment_sections
		WHERE assessment_id = $1::uuid AND assessment_version = $2 ORDER BY sort_order, id`,
		assessmentID, resolvedVersion)
	if err != nil {
		return assessment.PrintDocument{}, err
	}
	for rows.Next() {
		var s assessment.PrintSection
		if err := rows.Scan(&s.ID, &s.Title, &s.SortOrder); err != nil {
			rows.Close()
			return assessment.PrintDocument{}, err
		}
		doc.Sections = append(doc.Sections, s)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return assessment.PrintDocument{}, err
	}

	// One bounded query: limit+1 detects an over-limit assessment without
	// loading it. Key columns are selected only for the answer-key variant.
	keyColumns := "NULL::int, ''"
	if variant == assessment.PrintAnswerKey {
		keyColumns = "qv.correct_option_index, COALESCE(qv.explanation, '')"
	}
	qrows, err := r.db.Query(ctx, `
		SELECT COALESCE(aq.section_id::text, ''), qv.question_type, qv.text_content,
		       COALESCE(asset.public_url, ''), COALESCE(qv.image_alt, ''),
		       COALESCE(qv.options_embedded_in_image, false), aq.points,
		       `+keyColumns+`,
		       COALESCE((SELECT jsonb_agg(jsonb_build_object('index', qo.option_index, 'text', qo.option_text)
		                   ORDER BY qo.option_index)
		                 FROM question_options qo
		                 WHERE qo.question_id = aq.question_id AND qo.version = aq.question_version), '[]'::jsonb)
		FROM assessment_version_questions aq
		JOIN question_versions qv ON qv.question_id = aq.question_id AND qv.version = aq.question_version
		LEFT JOIN assets asset ON asset.id = qv.image_asset_id
		WHERE aq.assessment_id = $1::uuid AND aq.assessment_version = $2
		ORDER BY aq.sort_order, aq.question_id
		LIMIT $3`, assessmentID, resolvedVersion, assessment.MaxPrintQuestions+1)
	if err != nil {
		return assessment.PrintDocument{}, err
	}
	defer qrows.Close()
	for qrows.Next() {
		var q assessment.PrintQuestion
		var optionsJSON []byte
		if err := qrows.Scan(&q.SectionID, &q.Type, &q.Text, &q.ImageURL, &q.ImageAlt,
			&q.OptionsInImage, &q.Points, &q.CorrectOptionIndex, &q.Explanation, &optionsJSON); err != nil {
			return assessment.PrintDocument{}, err
		}
		q.Number = len(doc.Questions) + 1
		q.Options = []assessment.PrintOption{}
		if err := decodePrintOptions(optionsJSON, &q.Options); err != nil {
			return assessment.PrintDocument{}, err
		}
		doc.Questions = append(doc.Questions, q)
	}
	if err := qrows.Err(); err != nil {
		return assessment.PrintDocument{}, err
	}
	if len(doc.Questions) > assessment.MaxPrintQuestions {
		return assessment.PrintDocument{}, assessment.ErrPrintTooLarge
	}
	if variant == assessment.PrintAnswerKey {
		// Fail closed: no answer key leaves without an audit trail naming
		// the actor. Metadata carries counts only, never answer material.
		metadata, _ := json.Marshal(map[string]any{
			"variant":       string(variant),
			"mode":          string(mode),
			"draft":         fmt.Sprintf("%t", doc.IsDraft),
			"version":       resolvedVersion,
			"questionCount": len(doc.Questions),
		})
		if _, err := r.db.Exec(ctx, `
			INSERT INTO audit_logs(actor_user_id, action, resource_type, resource_id, status, metadata)
			VALUES($1::uuid, 'assessment.answer_key_printed', 'assessment', $2, 'success', $3::jsonb)
		`, actor, assessmentID, string(metadata)); err != nil {
			return assessment.PrintDocument{}, fmt.Errorf("audit answer-key access: %w", err)
		}
	}
	return doc, nil
}

func decodePrintOptions(raw []byte, out *[]assessment.PrintOption) error {
	if len(raw) == 0 {
		return nil
	}
	return json.Unmarshal(raw, out)
}
