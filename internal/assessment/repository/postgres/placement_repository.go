package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

// Keep all learner-facing consumers on the same pinned-version placement policy.
// Course content intentionally accepts both modes; path mocks have their own catalog.
const learnerPlacementModePredicate = `(p.slot='course' OR (v.assessment_kind='normal' AND ((p.slot IN ('training','foundation') AND v.normal_mode='practice') OR (p.slot='tests' AND v.normal_mode='exam'))) OR (p.slot='tests' AND v.assessment_kind='mock' AND v.mock_category='specialized' AND v.subject_id IS NOT NULL AND p.subject_id=v.subject_id AND p.path_id=v.path_id AND EXISTS (SELECT 1 FROM assessments scoped_mock WHERE scoped_mock.id=p.assessment_id AND scoped_mock.owner_type='platform' AND scoped_mock.school_draft_school_id IS NULL)))`

func placementModeCompatible(slot assessment.PlacementSlot, kind assessment.Kind, mode assessment.NormalMode, category, subjectID string) bool {
	if slot == assessment.PlacementCourse {
		return true
	}
	if kind != assessment.KindNormal {
		return slot == assessment.PlacementTests && assessment.IsSubjectScopedSpecializedMock(kind, category, subjectID)
	}
	return (slot == assessment.PlacementTests && mode == assessment.ModeExam) ||
		((slot == assessment.PlacementTraining || slot == assessment.PlacementFoundation) && mode == assessment.ModePractice)
}

func (r *Repository) CreatePlacement(ctx context.Context, actor, assessmentID string, w assessment.PlacementWrite) (assessment.Placement, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Placement{}, err
	}
	defer tx.Rollback(ctx)
	if err := lockCoursePlacementTargetTx(ctx, tx, assessmentID, w); err != nil {
		return assessment.Placement{}, err
	}

	var version, definitionRevision int
	var school bool
	var platform bool
	var kind assessment.Kind
	var mode assessment.NormalMode
	var category, subjectID string
	err = tx.QueryRow(ctx, `
		SELECT d.published_version,d.revision,d.owner_type='school' OR d.school_draft_school_id IS NOT NULL,v.assessment_kind,COALESCE(v.normal_mode,''),COALESCE(v.mock_category,''),COALESCE(v.subject_id::text,''),d.owner_type='platform'
		FROM assessments d
		JOIN assessment_versions v
		  ON v.assessment_id=d.id
		 AND v.version=d.published_version
		WHERE d.id=$1::uuid
		  AND d.workflow_status='approved'
		  AND d.is_published=true
		  AND d.is_visible=true
		  AND v.path_id=$2::uuid
		  AND v.subject_id=$3::uuid
		FOR UPDATE OF d
	`, assessmentID, w.PathID, w.SubjectID).Scan(&version, &definitionRevision, &school, &kind, &mode, &category, &subjectID, &platform)
	if err != nil {
		return assessment.Placement{}, mapError(err)
	}

	if w.Slot == assessment.PlacementCourse {
		if version != w.ExpectedPublishedVersion || definitionRevision != w.CourseGuard.AssessmentRevision {
			return assessment.Placement{}, assessment.ErrVersionConflict
		}
		if school {
			return assessment.Placement{}, assessment.ErrCoursePlacementSchoolScope
		}
	}
	if w.Slot == assessment.PlacementTests && assessment.IsSubjectScopedSpecializedMock(kind, category, subjectID) && (!platform || school) {
		return assessment.Placement{}, assessment.ErrConflict
	}
	if !placementModeCompatible(w.Slot, kind, mode, category, subjectID) {
		return assessment.Placement{}, assessment.ErrConflict
	}

	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO assessment_learning_placements(
			assessment_id,assessment_version,slot,access_type,path_id,subject_id,course_id,lesson_id,topic_id,
			is_visible,sort_order,created_by
		) VALUES(
			$1::uuid,$2,$3,$4,$5::uuid,$6::uuid,NULLIF($7,'')::uuid,NULLIF($8,'')::uuid,NULLIF($9,'')::uuid,
			$10,$11,$12::uuid
		)
		RETURNING id::text
	`, assessmentID, version, string(w.Slot), string(w.AccessType), w.PathID, w.SubjectID, w.CourseID, w.LessonID, w.TopicID, w.IsVisible, w.SortOrder, actor).Scan(&id)
	if err != nil {
		return assessment.Placement{}, mapError(err)
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actor,
		Action:       "assessment.placement.create",
		ResourceType: "assessment_learning_placement",
		ResourceID:   id,
		Metadata: map[string]any{
			"assessmentId": assessmentID,
			"version":      version,
			"slot":         w.Slot,
			"pathId":       w.PathID,
			"subjectId":    w.SubjectID,
		},
	}); err != nil {
		return assessment.Placement{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Placement{}, err
	}
	return r.GetPlacement(ctx, id)
}

func (r *Repository) GetPlacement(ctx context.Context, id string) (assessment.Placement, error) {
	var p assessment.Placement
	err := r.db.QueryRow(ctx, `
		SELECT id::text,assessment_id::text,assessment_version,slot,access_type,path_id::text,
		       COALESCE(subject_id::text,''),COALESCE(course_id::text,''),COALESCE(lesson_id::text,''),
		       COALESCE(topic_id::text,''),is_visible,sort_order,created_at,updated_at
		FROM assessment_learning_placements
		WHERE id=$1::uuid
	`, id).Scan(
		&p.ID, &p.AssessmentID, &p.AssessmentVersion, &p.Slot, &p.AccessType, &p.PathID, &p.SubjectID,
		&p.CourseID, &p.LessonID, &p.TopicID, &p.IsVisible, &p.SortOrder, &p.CreatedAt, &p.UpdatedAt,
	)
	if err != nil {
		return p, mapError(err)
	}
	return p, nil
}

func (r *Repository) ListPlacements(ctx context.Context, assessmentID string, page, limit int) (assessment.PlacementPage, error) {
	rows, err := r.db.Query(ctx, `
		SELECT id::text,assessment_id::text,assessment_version,slot,access_type,path_id::text,
		       COALESCE(subject_id::text,''),COALESCE(course_id::text,''),COALESCE(lesson_id::text,''),
		       COALESCE(topic_id::text,''),is_visible,sort_order,created_at,updated_at
		FROM assessment_learning_placements
		WHERE assessment_id=$1::uuid
		ORDER BY assessment_version DESC,sort_order,id
		LIMIT $2 OFFSET $3
	`, assessmentID, limit+1, (page-1)*limit)
	if err != nil {
		return assessment.PlacementPage{}, err
	}
	defer rows.Close()
	out := assessment.PlacementPage{Page: page, Limit: limit}
	for rows.Next() {
		var p assessment.Placement
		if err = rows.Scan(
			&p.ID, &p.AssessmentID, &p.AssessmentVersion, &p.Slot, &p.AccessType, &p.PathID, &p.SubjectID,
			&p.CourseID, &p.LessonID, &p.TopicID, &p.IsVisible, &p.SortOrder, &p.CreatedAt, &p.UpdatedAt,
		); err != nil {
			return out, err
		}
		out.Items = append(out.Items, p)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	if len(out.Items) > limit {
		out.HasMore = true
		out.Items = out.Items[:limit]
	}
	return out, nil
}

func (r *Repository) ListStaffTopicPlacements(ctx context.Context, q assessment.StaffPlacementQuery) (assessment.StaffPlacementPage, error) {
	scopePred := "1=1"
	args := []any{string(q.Slot), q.TopicID}
	if !q.IsAdmin {
		var branches []string
		if q.IncludeTeacher {
			args = append(args, q.ActorUserID)
			i := len(args)
			branches = append(branches, fmt.Sprintf("(d.owner_type <> 'school' AND (d.owner_user_id=$%d::uuid OR d.assigned_teacher_id=$%d::uuid))", i, i))
		}
		if q.IncludeSchool {
			args = append(args, q.ActorUserID)
			i := len(args)
			branches = append(branches, fmt.Sprintf(`(
				d.owner_type = 'school' AND EXISTS(
					SELECT 1 FROM schools s
					WHERE s.id = d.owner_school_id AND s.status = 'active' AND %s
				)
			)`, canManageSchoolScopeSQL(fmt.Sprintf("$%d::uuid", i), "s.id")))
		}
		if len(branches) == 0 {
			scopePred = "FALSE"
		} else {
			scopePred = "(" + strings.Join(branches, " OR ") + ")"
		}
	}
	args = append(args, q.Limit+1, (q.Page-1)*q.Limit)
	limitIdx := len(args) - 1
	offsetIdx := len(args)
	rows, err := r.db.Query(ctx, fmt.Sprintf(`
		SELECT
			p.id::text,p.assessment_id::text,p.assessment_version,v.title,d.workflow_status,d.is_published,d.is_visible,
			p.is_visible,p.access_type,p.slot,p.path_id::text,COALESCE(p.subject_id::text,''),COALESCE(p.topic_id::text,''),p.sort_order,p.updated_at
		FROM assessment_learning_placements p
		JOIN assessments d ON d.id=p.assessment_id
		JOIN assessment_versions v ON v.assessment_id=p.assessment_id AND v.version=p.assessment_version
		WHERE p.slot=$1 AND p.topic_id=$2::uuid AND %s
		ORDER BY p.sort_order,p.id
		LIMIT $%d OFFSET $%d
	`, scopePred, limitIdx, offsetIdx), args...)
	if err != nil {
		return assessment.StaffPlacementPage{}, err
	}
	defer rows.Close()
	out := assessment.StaffPlacementPage{Page: q.Page, Limit: q.Limit}
	for rows.Next() {
		var p assessment.StaffPlacement
		if err = rows.Scan(
			&p.PlacementID, &p.AssessmentID, &p.AssessmentVersion, &p.Title, &p.WorkflowStatus, &p.IsPublished, &p.AssessmentVisible,
			&p.IsVisible, &p.AccessType, &p.Slot, &p.PathID, &p.SubjectID, &p.TopicID, &p.SortOrder, &p.UpdatedAt,
		); err != nil {
			return out, err
		}
		out.Items = append(out.Items, p)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	if len(out.Items) > q.Limit {
		out.HasMore = true
		out.Items = out.Items[:q.Limit]
	}
	return out, nil
}

func (r *Repository) PatchPlacement(ctx context.Context, actor, id string, expected time.Time, accessType assessment.PlacementAccessType, visible bool, sortOrder int, guard *assessment.CoursePlacementGuard) (assessment.Placement, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Placement{}, err
	}
	defer tx.Rollback(ctx)
	if err := lockExistingCoursePlacementTx(ctx, tx, id, guard, visible); err != nil {
		return assessment.Placement{}, err
	}
	tag, err := tx.Exec(ctx, `
		UPDATE assessment_learning_placements p
		SET access_type=$3,is_visible=$4,sort_order=$5,updated_at=now()
		WHERE id=$1::uuid AND updated_at=$2
		  AND (NOT $4::boolean OR EXISTS (
		    SELECT 1 FROM assessment_versions v
		    WHERE v.assessment_id=p.assessment_id AND v.version=p.assessment_version
		      AND `+learnerPlacementModePredicate+`
		  ))
	`, id, expected, string(accessType), visible, sortOrder)
	if err != nil {
		return assessment.Placement{}, mapError(err)
	}
	if tag.RowsAffected() == 0 {
		return assessment.Placement{}, assessment.ErrVersionConflict
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actor,
		Action:       "assessment.placement.update",
		ResourceType: "assessment_learning_placement",
		ResourceID:   id,
		Metadata:     map[string]any{"accessType": accessType, "visible": visible, "sortOrder": sortOrder},
	}); err != nil {
		return assessment.Placement{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Placement{}, err
	}
	return r.GetPlacement(ctx, id)
}

func (r *Repository) ListLearnerPlacements(ctx context.Context, student string, q assessment.LearnerPlacementQuery) (assessment.LearnerPlacementPage, error) {
	rows, err := r.db.Query(ctx, `
		SELECT
			p.id::text,p.assessment_id::text,p.assessment_version,v.assessment_kind,COALESCE(v.normal_mode,''),v.title,p.slot,p.path_id::text,
			COALESCE(p.subject_id::text,''),COALESCE(p.course_id::text,''),COALESCE(p.lesson_id::text,''),
			COALESCE(p.topic_id::text,''),p.sort_order,
			(SELECT count(*)::int FROM assessment_attempts x WHERE x.placement_id=p.id AND x.student_id=NULLIF($1,'')::uuid),
			v.max_attempts,`+learnerPlacementAccessType+`,v.access_type,bank_labels.items
		FROM assessment_learning_placements p
		JOIN assessments d ON d.id=p.assessment_id
		JOIN assessment_versions v ON v.assessment_id=p.assessment_id AND v.version=p.assessment_version
		CROSS JOIN LATERAL (
			SELECT COALESCE(jsonb_agg(label.value ORDER BY label.ordinality),'[]'::jsonb) AS items
			FROM jsonb_array_elements(assessment_bank_labels(v.presentation,p.path_id,CASE WHEN p.slot='tests' AND v.assessment_kind='mock' THEN 'mocks' ELSE p.slot END)) WITH ORDINALITY AS label(value,ordinality)
			WHERE p.slot<>'foundation' OR label.value->>'subjectId'=p.subject_id::text
		) bank_labels
		WHERE p.is_visible=true
		  AND d.workflow_status='approved'
		  AND d.is_published=true
		  AND d.is_visible=true AND p.assessment_version=d.published_version
          AND (p.slot<>'course' OR (d.owner_type<>'school' AND d.school_draft_school_id IS NULL))
		  AND `+learnerPlacementModePredicate+`
		  AND p.path_id=$2::uuid
		  AND p.subject_id=$3::uuid
		  AND p.slot=$4
		  AND ($5='' OR p.course_id=NULLIF($5,'')::uuid)
		  AND ($4<>'course' OR ($6='' AND p.lesson_id IS NULL) OR p.lesson_id=NULLIF($6,'')::uuid)
		  AND ($7='' OR p.topic_id=NULLIF($7,'')::uuid)
          AND ($10='' OR EXISTS (SELECT 1 FROM jsonb_array_elements(bank_labels.items) label WHERE label->>'id'=$10))
          AND ($11='' OR v.assessment_kind=$11)
		ORDER BY p.sort_order,p.id
		LIMIT $8 OFFSET $9
	`, student, q.PathID, q.SubjectID, string(q.Slot), q.CourseID, q.LessonID, q.TopicID, q.Limit+1, (q.Page-1)*q.Limit, q.CollectionID, string(q.AssessmentKind))
	if err != nil {
		return assessment.LearnerPlacementPage{}, err
	}
	defer rows.Close()
	out := assessment.LearnerPlacementPage{Page: q.Page, Limit: q.Limit}
	for rows.Next() {
		var p assessment.LearnerPlacement
		if err = rows.Scan(
			&p.PlacementID, &p.AssessmentID, &p.AssessmentVersion, &p.AssessmentKind, &p.NormalMode, &p.Title, &p.Slot, &p.PathID,
			&p.SubjectID, &p.CourseID, &p.LessonID, &p.TopicID, &p.SortOrder, &p.AttemptCount, &p.MaxAttempts,
			&p.AccessType, &p.BaseAccessType, &p.Banks,
		); err != nil {
			return out, err
		}
		p.CanStart = p.AttemptCount < p.MaxAttempts
		out.Items = append(out.Items, p)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	if len(out.Items) > q.Limit {
		out.HasMore = true
		out.Items = out.Items[:q.Limit]
	}
	return out, nil
}

func (r *Repository) CountLearnerPlacementProgress(ctx context.Context, student string, q assessment.LearnerPlacementQuery) (assessment.PlacementProgress, error) {
	var out assessment.PlacementProgress
	err := r.db.QueryRow(ctx, `
		SELECT count(*)::int,
		       count(*) FILTER (WHERE EXISTS (
		         SELECT 1 FROM assessment_attempts x
		         WHERE x.placement_id=p.id AND x.student_id=$1::uuid AND x.status='submitted'
		       ))::int
		FROM assessment_learning_placements p
		JOIN assessments d ON d.id=p.assessment_id
		JOIN assessment_versions v ON v.assessment_id=p.assessment_id AND v.version=p.assessment_version
		WHERE p.is_visible=true AND d.workflow_status='approved' AND d.is_published=true AND d.is_visible=true AND p.assessment_version=d.published_version
		  AND `+learnerPlacementModePredicate+`
		  AND (p.slot<>'course' OR (d.owner_type<>'school' AND d.school_draft_school_id IS NULL))
		  AND p.path_id=$2::uuid AND p.subject_id=$3::uuid AND p.slot=$4 AND ($5='' OR v.assessment_kind=$5)
	`, student, q.PathID, q.SubjectID, string(q.Slot), string(q.AssessmentKind)).Scan(&out.Total, &out.Completed)
	return out, mapError(err)
}

func (r *Repository) GetPlacementAccessContext(ctx context.Context, placementID string) (assessment.AccessContext, error) {
	var out assessment.AccessContext
	err := r.db.QueryRow(ctx, `
SELECT p.assessment_id::text,v.assessment_kind,v.access_type,p.id::text,p.slot,`+learnerPlacementAccessType+`,
       p.path_id::text,COALESCE(p.subject_id::text,''),COALESCE(p.course_id::text,'')
FROM assessment_learning_placements p
JOIN assessments a ON a.id=p.assessment_id
JOIN assessment_versions v ON v.assessment_id=p.assessment_id AND v.version=p.assessment_version
WHERE p.id=$1::uuid
  AND p.is_visible=true
  AND a.workflow_status='approved'
  AND a.is_published=true
  AND a.is_visible=true AND p.assessment_version=a.published_version
  AND (p.slot<>'course' OR (a.owner_type<>'school' AND a.school_draft_school_id IS NULL))
  AND `+learnerPlacementModePredicate+`
`, placementID).Scan(
		&out.AssessmentID, &out.AssessmentKind, &out.BaseAccess, &out.PlacementID, &out.PlacementSlot,
		&out.PlacementAccess, &out.PathID, &out.SubjectID, &out.CourseID,
	)
	if err != nil {
		return out, mapError(err)
	}
	return out, nil
}

func (r *Repository) FindPlacementStart(ctx context.Context, student, placementID, startKey string) (assessment.Attempt, bool, error) {
	var id, existingStudent, existingPlacement string
	err := r.db.QueryRow(ctx, `
SELECT id::text,student_id::text,COALESCE(placement_id::text,'')
FROM assessment_attempts
WHERE start_key=$1
`, startKey).Scan(&id, &existingStudent, &existingPlacement)
	if errors.Is(err, pgx.ErrNoRows) {
		return assessment.Attempt{}, false, nil
	}
	if err != nil {
		return assessment.Attempt{}, false, err
	}
	if existingStudent != student || existingPlacement != placementID {
		return assessment.Attempt{}, false, assessment.ErrConflict
	}
	out, err := r.GetAttempt(ctx, id)
	if err != nil {
		return assessment.Attempt{}, false, err
	}
	return out, true, nil
}

func (r *Repository) StartPlacement(ctx context.Context, student, placementID, startKey string) (assessment.Attempt, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Attempt{}, err
	}
	defer tx.Rollback(ctx)
	if err := lockStudentStart(ctx, tx, "placement", placementID, student); err != nil {
		return assessment.Attempt{}, err
	}

	var existingID, existingStudent, existingPlacement string
	err = tx.QueryRow(ctx, `
		SELECT id::text,student_id::text,COALESCE(placement_id::text,'')
		FROM assessment_attempts
		WHERE start_key=$1
	`, startKey).Scan(&existingID, &existingStudent, &existingPlacement)
	if err == nil {
		if existingStudent != student || existingPlacement != placementID {
			return assessment.Attempt{}, assessment.ErrConflict
		}
		if err = tx.Commit(ctx); err != nil {
			return assessment.Attempt{}, err
		}
		return r.GetAttempt(ctx, existingID)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return assessment.Attempt{}, err
	}

	var assessmentID string
	var version, maxAttempts int
	var timeLimit *int
	err = tx.QueryRow(ctx, `
		SELECT p.assessment_id::text,p.assessment_version,v.max_attempts,v.time_limit_seconds
		FROM assessment_learning_placements p
		JOIN assessments d ON d.id=p.assessment_id
		JOIN assessment_versions v ON v.assessment_id=p.assessment_id AND v.version=p.assessment_version
		WHERE p.id=$1::uuid
		  AND p.is_visible=true
		  AND d.workflow_status='approved'
		  AND d.is_published=true
		  AND d.is_visible=true AND p.assessment_version=d.published_version
          AND (p.slot<>'course' OR (d.owner_type<>'school' AND d.school_draft_school_id IS NULL))
		  AND `+learnerPlacementModePredicate+`
		FOR SHARE OF d,p
	`, placementID).Scan(&assessmentID, &version, &maxAttempts, &timeLimit)
	if err != nil {
		return assessment.Attempt{}, mapError(err)
	}

	var used int
	if err = tx.QueryRow(ctx, `
		SELECT count(*)::int
		FROM assessment_attempts
		WHERE placement_id=$1::uuid AND student_id=$2::uuid
	`, placementID, student).Scan(&used); err != nil {
		return assessment.Attempt{}, err
	}
	if used >= maxAttempts {
		return assessment.Attempt{}, assessment.ErrConflict
	}

	var id string
	var expires *time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO assessment_attempts(
			assessment_id,assessment_version,student_id,placement_id,attempt_number,start_key,expires_at,source_context
		) VALUES(
			$1::uuid,$2,$3::uuid,$4::uuid,$5,$6,
			CASE WHEN $7::int IS NULL THEN NULL ELSE now()+make_interval(secs=>$7) END,
			jsonb_build_object('type','placement','placementId',$4::text)
		)
		RETURNING id::text,expires_at
	`, assessmentID, version, student, placementID, used+1, startKey, timeLimit).Scan(&id, &expires)
	if err != nil {
		return assessment.Attempt{}, mapError(err)
	}
	if err = snapshotPreparedAttemptQuestions(ctx, tx, id, assessmentID, version); err != nil {
		return assessment.Attempt{}, err
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorOrStudent(student),
		Action:       "assessment.placement.attempt.start",
		ResourceType: "assessment_attempt",
		ResourceID:   id,
		Metadata: map[string]any{
			"placementId":  placementID,
			"assessmentId": assessmentID,
			"version":      version,
		},
	}); err != nil {
		return assessment.Attempt{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Attempt{}, err
	}
	return r.GetAttempt(ctx, id)
}

func actorOrStudent(student string) string { return student }

// Completion history is student-scoped and independent of catalog visibility.
func (r *Repository) CompletedStudyPlanAssessments(ctx context.Context, student string, placementIDs []string) (map[string]bool, error) {
	out := make(map[string]bool)
	if len(placementIDs) == 0 {
		return out, nil
	}
	rows, err := r.db.Query(ctx, `SELECT DISTINCT x.placement_id::text FROM assessment_attempts x JOIN assessment_results result ON result.attempt_id=x.id WHERE x.student_id=$1::uuid AND x.placement_id=ANY($2::uuid[])`, student, placementIDs)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			return nil, err
		}
		out[id] = true
	}
	return out, rows.Err()
}

// ListStudyPlanResources is Learning's bounded Assessment catalog boundary.
// Only visible placements pinned to published Assessment versions are exposed.
func (r *Repository) ListStudyPlanResources(
	ctx context.Context,
	studentID, pathID string,
	subjectIDs, courseIDs []string,
	limit int,
) ([]assessment.StudyPlanResource, error) {
	return r.listStudyPlanResources(ctx, studentID, pathID, subjectIDs, courseIDs, limit, false)
}

// ListStudyPlanPreviewResources is the narrower proposal-only catalog.
func (r *Repository) ListStudyPlanPreviewResources(
	ctx context.Context,
	studentID, pathID string,
	subjectIDs, courseIDs []string,
	limit int,
) ([]assessment.StudyPlanResource, error) {
	return r.listStudyPlanResources(ctx, studentID, pathID, subjectIDs, courseIDs, limit, true)
}

func (r *Repository) listStudyPlanResources(
	ctx context.Context,
	studentID, pathID string,
	subjectIDs, courseIDs []string,
	limit int, preview bool,
) ([]assessment.StudyPlanResource, error) {
	if limit < 1 || limit > 100 {
		return nil, assessment.ErrConflict
	}
	previewSelect, previewFilter := "", ""
	if preview {
		previewSelect = ", COALESCE(v.time_limit_seconds,0), p.updated_at"
		previewFilter = ` AND d.owner_type='platform' AND d.school_draft_school_id IS NULL
  AND v.version_status='published' AND v.assessment_kind='normal' AND v.access_type IN ('free','paid')
  AND p.slot IN ('training','tests') AND p.course_id IS NULL AND p.topic_id IS NULL
  AND v.path_id=p.path_id AND v.subject_id=p.subject_id
  AND CASE WHEN p.slot='training' THEN COALESCE(subject.presentation#>>'{settings,showBanks}','true') <> 'false'
           ELSE COALESCE(subject.presentation#>>'{settings,showTests}','true') <> 'false' END `
	}
	rows, err := r.db.Query(ctx, `
		WITH RECURSIVE visible_paths AS (
			SELECT id FROM paths WHERE parent_path_id IS NULL AND status='active' AND COALESCE(presentation->>'isVisible','true') <> 'false'
			UNION ALL SELECT path.id FROM paths path JOIN visible_paths parent ON path.parent_path_id=parent.id
			WHERE path.status='active' AND COALESCE(path.presentation->>'isVisible','true') <> 'false'
		)
		SELECT
			p.id::text,
			p.assessment_id::text,
			p.assessment_version,
			v.assessment_kind,
			v.access_type,
			`+learnerPlacementAccessType+`,
			p.subject_id::text,
			v.title,
			p.slot,
			COALESCE(p.course_id::text,''),
			GREATEST(10,COALESCE(CEIL(v.time_limit_seconds/60.0)::int,25)),
			p.sort_order,
			EXISTS(
				SELECT 1
				FROM assessment_attempts x
				JOIN assessment_results z ON z.attempt_id=x.id
				WHERE x.placement_id=p.id
				  AND x.student_id=$1::uuid
			),
			(
				SELECT COUNT(*)::int
				FROM assessment_attempts x
				WHERE x.placement_id=p.id
				  AND x.student_id=$1::uuid
			) < v.max_attempts
			`+previewSelect+`
		FROM assessment_learning_placements p
		JOIN visible_paths path ON path.id=p.path_id
		JOIN subjects subject ON subject.id=p.subject_id AND subject.path_id=path.id AND subject.status='active' AND COALESCE(subject.presentation->>'isVisible','true') <> 'false'
		LEFT JOIN levels level ON level.id=subject.level_id AND level.path_id=path.id
		JOIN assessments d ON d.id=p.assessment_id
		JOIN assessment_versions v
		  ON v.assessment_id=p.assessment_id
		 AND v.version=p.assessment_version
		WHERE p.is_visible=true
		  AND (subject.level_id IS NULL OR (level.status='active' AND COALESCE(level.presentation->>'isVisible','true') <> 'false'))
		  AND d.workflow_status='approved'
		  AND d.is_published=true
		  AND d.is_visible=true AND p.assessment_version=d.published_version
          AND (p.slot<>'course' OR (d.owner_type<>'school' AND d.school_draft_school_id IS NULL))
		  AND `+learnerPlacementModePredicate+`
		  AND p.path_id=$2::uuid
		  AND (COALESCE(cardinality($3::uuid[]),0)=0 OR p.subject_id=ANY($3::uuid[]))
		  AND p.slot IN ('training','tests','foundation','course')
		  AND (
			p.slot<>'course'
			OR COALESCE(cardinality($4::uuid[]),0)=0
			OR p.course_id=ANY($4::uuid[])
		  )
		`+previewFilter+`
		ORDER BY p.subject_id,p.sort_order,p.id
		LIMIT $5
	`, studentID, pathID, subjectIDs, courseIDs, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]assessment.StudyPlanResource, 0, limit)
	for rows.Next() {
		var item assessment.StudyPlanResource
		fields := []any{
			&item.PlacementID,
			&item.AssessmentID,
			&item.AssessmentVersion,
			&item.AssessmentKind,
			&item.BaseAccessType,
			&item.PlacementAccess,
			&item.SubjectID,
			&item.Title,
			&item.Slot,
			&item.CourseID,
			&item.DurationMinutes,
			&item.SortOrder,
			&item.Completed,
			&item.CanStart,
		}
		if preview {
			fields = append(fields, &item.TimeLimitSeconds, &item.PlacementUpdatedAt)
		}
		if err = rows.Scan(fields...); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}
