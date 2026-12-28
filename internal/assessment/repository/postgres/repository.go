package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	orgpg "github.com/nasef6464/almeaago/internal/organizations/repository/postgres"
)

type AuditWriter interface {
	WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error
}

// repositoryDB is the subset of *pgxpool.Pool used by Repository. Keeping it
// narrow lets repository tests script row iteration failures without a live
// database; *pgxpool.Pool satisfies it directly.
type repositoryDB interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
	Begin(context.Context) (pgx.Tx, error)
}

type Repository struct {
	db    repositoryDB
	audit AuditWriter
}

func New(db *pgxpool.Pool, a AuditWriter) *Repository { return &Repository{db: db, audit: a} }

func (r *Repository) CanAuthor(ctx context.Context, userID, pathID, subjectID string) (bool, error) {
	var ok bool
	err := r.db.QueryRow(ctx, `
		SELECT EXISTS(SELECT 1 FROM content_trainer_path_scopes ps JOIN paths p ON p.id=ps.path_id WHERE ps.user_id=$1::uuid AND ps.path_id=$2::uuid AND p.status='active')
		OR EXISTS(SELECT 1 FROM content_trainer_subject_scopes ss JOIN subjects s ON s.id=ss.subject_id WHERE ss.user_id=$1::uuid AND ss.subject_id=NULLIF($3,'')::uuid AND s.path_id=$2::uuid AND s.status='active')
		OR EXISTS(
			SELECT 1 FROM teaching_assignments ta
			JOIN users u ON u.id=ta.teacher_id AND u.status='active'
			JOIN user_roles ur ON ur.user_id=u.id AND ur.role='teacher'
			JOIN school_memberships sm ON sm.school_id=ta.school_id AND sm.user_id=ta.teacher_id AND sm.role='teacher' AND sm.status='active'
			JOIN schools school ON school.id=ta.school_id AND school.status='active'
			JOIN classes class ON class.id=ta.class_id AND class.school_id=ta.school_id AND class.status='active'
			JOIN subjects subject ON subject.id=ta.subject_id AND subject.path_id=$2::uuid AND subject.status='active'
			WHERE ta.teacher_id=$1::uuid AND ta.subject_id=NULLIF($3,'')::uuid AND ta.status='active'
		)
	`, userID, pathID, subjectID).Scan(&ok)
	return ok, mapError(err)
}

func (r *Repository) validateRefs(ctx context.Context, tx pgx.Tx, w assessment.Write) error {
	subjectMock := assessment.IsSubjectScopedSpecializedMock(w.Version.Kind, w.Version.MockCategory, w.Version.SubjectID)
	var ok bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM paths p WHERE p.id=$1::uuid AND p.status='active' AND (($2 = '' AND $3 = 'mock') OR EXISTS (SELECT 1 FROM subjects s WHERE s.path_id=p.id AND s.id=NULLIF($2,'')::uuid AND s.status='active')))`, w.Version.PathID, w.Version.SubjectID, string(w.Version.Kind)).Scan(&ok); err != nil {
		return mapError(err)
	}
	if !ok {
		return assessment.ErrConflict
	}
	if w.OwnerType == assessment.OwnerSchool {
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM schools WHERE id=$1::uuid AND status='active')`, w.OwnerSchoolID).Scan(&ok); err != nil {
			return mapError(err)
		}
		if !ok {
			return assessment.ErrConflict
		}
	}
	sectionSubjects := make(map[string]string, len(w.Sections))
	subjectIDs := make([]string, 0, len(w.Sections))
	for _, section := range w.Sections {
		if section.ID != "" {
			sectionSubjects[section.ID] = section.SubjectID
		}
		if section.SubjectID == "" {
			continue
		}
		if (w.Version.Kind == assessment.KindNormal || subjectMock) && section.SubjectID != w.Version.SubjectID {
			return assessment.ErrConflict
		}
		subjectIDs = append(subjectIDs, section.SubjectID)
	}
	if len(subjectIDs) > 0 {
		if err := tx.QueryRow(ctx, `
			SELECT NOT EXISTS(
				SELECT 1
				FROM unnest($1::uuid[]) AS requested(subject_id)
				LEFT JOIN subjects s ON s.id=requested.subject_id AND s.path_id=$2::uuid AND s.status='active'
				WHERE s.id IS NULL
			)
		`, subjectIDs, w.Version.PathID).Scan(&ok); err != nil {
			return mapError(err)
		}
		if !ok {
			return assessment.ErrConflict
		}
	}
	if len(w.Questions) > 0 {
		questionIDs := make([]string, len(w.Questions))
		questionVersions := make([]int32, len(w.Questions))
		sectionSubjectsByQuestion := make([]string, len(w.Questions))
		for i, q := range w.Questions {
			questionIDs[i] = q.QuestionID
			questionVersions[i] = int32(q.QuestionVersion)
			sectionSubjectsByQuestion[i] = sectionSubjects[q.SectionID]
		}
		// Only material-bound specialized mocks require exact pinned taxonomy.
		// Standalone path simulations retain the existing mixed/legacy question contract.
		taxonomyJoin := ""
		taxonomyPredicate := `AND (q.path_id=$7::uuid OR (q.path_id IS NULL AND EXISTS (SELECT 1 FROM subjects qs WHERE qs.id=q.subject_id AND qs.path_id=$7::uuid AND qs.status='active')) OR ($9='mock' AND q.path_id IS NULL AND q.subject_id IS NULL))
				  AND CASE WHEN $9='normal' THEN q.subject_id=NULLIF($8,'')::uuid
				      ELSE (q.subject_id IS NULL OR COALESCE(NULLIF(requested.section_subject,''),NULLIF($8,'')) IS NULL OR q.subject_id=COALESCE(NULLIF(requested.section_subject,''),NULLIF($8,''))::uuid) END`
		if subjectMock {
			taxonomyJoin = " LEFT JOIN question_version_taxonomy saved ON saved.question_id=q.id AND saved.question_version=requested.version "
			taxonomyPredicate = `AND $9='mock' AND ((saved.question_id IS NOT NULL AND saved.path_id=$7::uuid AND saved.subject_id=NULLIF($8,'')::uuid) OR (saved.question_id IS NULL AND q.current_version=requested.version AND q.path_id=$7::uuid AND q.subject_id=NULLIF($8,'')::uuid))`
		}
		if err := tx.QueryRow(ctx, `
			SELECT NOT EXISTS(
				SELECT 1
				FROM unnest($1::uuid[], $2::int[], $3::text[]) AS requested(question_id, version, section_subject)
				WHERE NOT EXISTS(
				  SELECT 1
				  FROM questions q
				  JOIN question_versions v ON v.question_id=q.id AND v.version=requested.version
                  `+taxonomyJoin+`
				  WHERE q.id=requested.question_id
				    AND q.workflow_status<>'archived'
				  `+taxonomyPredicate+`
				  AND (
					CASE $4
					  WHEN 'school' THEN (
						(q.owner_type='platform' AND q.workflow_status='approved')
						OR (q.owner_type='school' AND q.owner_id=NULLIF($5,'')::uuid)
					  )
					  WHEN 'teacher' THEN (
						(q.owner_type='platform' AND q.workflow_status='approved')
						OR (q.owner_type='teacher' AND (q.owner_id=NULLIF($6,'')::uuid OR q.assigned_teacher_id=NULLIF($6,'')::uuid))
						OR (q.owner_type='school' AND q.workflow_status='approved'
						  AND q.path_id=$7::uuid
						  AND q.subject_id=COALESCE(NULLIF(requested.section_subject,'')::uuid,NULLIF($8,'')::uuid)
						  AND EXISTS(
							SELECT 1 FROM teaching_assignments ta
							JOIN users u ON u.id=ta.teacher_id AND u.status='active'
							JOIN user_roles ur ON ur.user_id=u.id AND ur.role='teacher'
							JOIN school_memberships sm ON sm.school_id=ta.school_id AND sm.user_id=ta.teacher_id AND sm.role='teacher' AND sm.status='active'
							JOIN schools school ON school.id=ta.school_id AND school.status='active'
							JOIN classes class ON class.id=ta.class_id AND class.school_id=ta.school_id AND class.status='active'
							JOIN subjects subject ON subject.id=ta.subject_id AND subject.path_id=q.path_id AND subject.status='active'
							WHERE ta.teacher_id=NULLIF($6,'')::uuid AND ta.school_id=q.owner_id
							  AND ta.subject_id=q.subject_id AND ta.status='active'
						  ))
					  )
					  ELSE (
						q.owner_type='platform'
						OR (q.owner_type='teacher' AND q.workflow_status='approved')
					  )
					END
				  )
				)
			)
		`, questionIDs, questionVersions, sectionSubjectsByQuestion, string(w.OwnerType), w.OwnerSchoolID, w.OwnerUserID, w.Version.PathID, w.Version.SubjectID, string(w.Version.Kind)).Scan(&ok); err != nil {
			return mapError(err)
		}
		if !ok {
			return assessment.ErrConflict
		}
	}
	return nil
}

func (r *Repository) auditTx(ctx context.Context, tx pgx.Tx, e operations.AuditEvent) error {
	if r.audit == nil {
		return errors.New("assessment audit writer is not configured")
	}
	return r.audit.WriteTx(ctx, tx, e)
}

func (r *Repository) Create(ctx context.Context, actor string, w assessment.Write) (assessment.Assessment, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Assessment{}, err
	}
	defer tx.Rollback(ctx)
	if err = r.validateRefs(ctx, tx, w); err != nil {
		return assessment.Assessment{}, err
	}
	if w.OwnerType == assessment.OwnerSchool {
		if err := authorizeSchoolOwnedPathTx(ctx, tx, actor, w.OwnerSchoolID, w.Version.PathID); err != nil {
			return assessment.Assessment{}, err
		}
	}
	if w.SchoolDraftSchoolID != "" {
		ok, err := teacherHasSchoolSubject(ctx, tx, actor, w.SchoolDraftSchoolID, w.Version.SubjectID, w.Version.PathID)
		if err != nil {
			return assessment.Assessment{}, err
		}
		if !ok {
			return assessment.Assessment{}, assessment.ErrConflict
		}
	}
	var id string
	err = tx.QueryRow(ctx, `INSERT INTO assessments(assessment_code,owner_type,owner_user_id,owner_school_id,created_by,assigned_teacher_id,is_visible,school_draft_school_id) VALUES($1,$2,NULLIF($3,'')::uuid,NULLIF($4,'')::uuid,$5::uuid,NULLIF($6,'')::uuid,$7,NULLIF($8,'')::uuid) RETURNING id::text`, w.Code, string(w.OwnerType), w.OwnerUserID, w.OwnerSchoolID, actor, w.AssignedTeacherID, w.IsVisible, w.SchoolDraftSchoolID).Scan(&id)
	if err != nil {
		return assessment.Assessment{}, mapError(err)
	}
	if err = insertVersion(ctx, tx, id, 1, actor, w); err != nil {
		return assessment.Assessment{}, err
	}
	if w.SchoolDraftSchoolID != "" {
		ok, err := schoolDraftQuestionsInScope(ctx, tx, id, 1, w.SchoolDraftSchoolID)
		if err != nil {
			return assessment.Assessment{}, err
		}
		if !ok {
			return assessment.Assessment{}, assessment.ErrConflict
		}
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "assessment.create", ResourceType: "assessment", ResourceID: id}); err != nil {
		return assessment.Assessment{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Assessment{}, err
	}
	return r.Get(ctx, id)
}
func insertVersion(ctx context.Context, tx pgx.Tx, id string, version int, actor string, w assessment.Write) error {
	if err := validateAssessmentCollectionSource(ctx, tx, w); err != nil {
		return err
	}
	v := w.Version
	_, err := tx.Exec(ctx, `INSERT INTO assessment_versions(assessment_id,version,title,description,path_id,subject_id,assessment_kind,access_type,normal_mode,show_explanations,show_answers,show_results_report,return_to_source_on_finish,max_attempts,passing_score,time_limit_seconds,randomize_questions,randomize_options,show_progress_bar,require_answer_before_next,allow_question_review,option_layout,mock_category,mock_target_score,mock_strict_section_lock,mock_presentation_mode,presentation,created_by,revision_note,practice_feedback_mode) VALUES($1::uuid,$2,$3,$4,$5::uuid,NULLIF($6,'')::uuid,$7,$8,NULLIF($9,''),$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,NULLIF($23,''),$24,$25,NULLIF($26,''),$27::jsonb,$28::uuid,$29,COALESCE(NULLIF($30,''),'after_submission'))`, id, version, v.Title, v.Description, v.PathID, v.SubjectID, string(v.Kind), string(v.AccessType), string(v.NormalMode), v.ShowExplanations, v.ShowAnswers, v.ShowResultsReport, v.ReturnToSourceOnFinish, v.MaxAttempts, v.PassingScore, v.TimeLimitSeconds, v.RandomizeQuestions, v.RandomizeOptions, v.ShowProgressBar, v.RequireAnswerBeforeNext, v.AllowQuestionReview, v.OptionLayout, v.MockCategory, v.MockTargetScore, v.MockStrictSectionLock, v.MockPresentationMode, string(v.Presentation), actor, v.RevisionNote, v.PracticeFeedbackMode)
	if err != nil {
		return mapError(err)
	}
	sectionIDs := make(map[string]string, len(w.Sections))
	for _, s := range w.Sections {
		sectionID := s.ID
		if version > 1 {
			// Section IDs are global keys: every assessment version must own
			// fresh IDs while retaining the question-to-section relationship.
			if err = tx.QueryRow(ctx, `SELECT uuidv7()::text`).Scan(&sectionID); err != nil {
				return err
			}
			if s.ID != "" {
				sectionIDs[s.ID] = sectionID
			}
		}
		_, err = tx.Exec(ctx, `INSERT INTO assessment_sections(id,assessment_id,assessment_version,title,subject_id,sort_order,time_limit_seconds,domain,strict_lock) VALUES(COALESCE(NULLIF($1,'')::uuid,uuidv7()),$2::uuid,$3,$4,NULLIF($5,'')::uuid,$6,$7,$8,$9)`, sectionID, id, version, s.Title, s.SubjectID, s.SortOrder, s.TimeLimitSeconds, s.Domain, s.StrictLock)
		if err != nil {
			return mapError(err)
		}
	}
	for _, q := range w.Questions {
		sectionID := q.SectionID
		if mapped, ok := sectionIDs[sectionID]; ok {
			sectionID = mapped
		}
		_, err = tx.Exec(ctx, `INSERT INTO assessment_version_questions(assessment_id,assessment_version,question_id,question_version,section_id,sort_order,points) VALUES($1::uuid,$2,$3::uuid,$4,NULLIF($5,'')::uuid,$6,$7)`, id, version, q.QuestionID, q.QuestionVersion, sectionID, q.SortOrder, q.Points)
		if err != nil {
			return mapError(err)
		}
	}
	return nil
}
func (r *Repository) Update(ctx context.Context, actor, id string, rev int, w assessment.Write) (assessment.Assessment, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Assessment{}, err
	}
	defer tx.Rollback(ctx)
	if err := authorizeSchoolDeliveryMutationTx(ctx, tx, actor, id); err != nil {
		return assessment.Assessment{}, err
	}
	if err = r.validateRefs(ctx, tx, w); err != nil {
		return assessment.Assessment{}, err
	}
	if w.OwnerType == assessment.OwnerSchool {
		if err := authorizeSchoolOwnedPathTx(ctx, tx, actor, w.OwnerSchoolID, w.Version.PathID); err != nil {
			return assessment.Assessment{}, err
		}
	}
	if w.ReferenceTeacherID != "" {
		if w.ReferenceTeacherID != actor {
			return assessment.Assessment{}, assessment.ErrConflict
		}
		teacherRefs := w
		teacherRefs.OwnerType, teacherRefs.OwnerUserID, teacherRefs.OwnerSchoolID = assessment.OwnerTeacher, w.ReferenceTeacherID, ""
		if err = r.validateRefs(ctx, tx, teacherRefs); err != nil {
			return assessment.Assessment{}, err
		}
	}
	var next int
	var schoolDraftSchoolID string
	err = tx.QueryRow(ctx, `
	  UPDATE assessments a SET owner_type=$3,owner_user_id=NULLIF($4,'')::uuid,
	    owner_school_id=NULLIF($5,'')::uuid,assigned_teacher_id=NULLIF($6,'')::uuid,
	    is_visible=$7,current_version=current_version+1,revision=revision+1,updated_at=now()
	  WHERE a.id=$1::uuid AND a.revision=$2 AND a.workflow_status NOT IN ('approved','archived')
	    AND (a.school_draft_school_id IS NULL OR (
	      a.workflow_status='draft' AND NOT a.is_published AND a.owner_type='teacher'
	      AND $3='teacher' AND a.owner_user_id=NULLIF($4,'')::uuid
	      AND a.owner_school_id IS NOT DISTINCT FROM NULLIF($5,'')::uuid
	      AND a.assigned_teacher_id IS NOT DISTINCT FROM NULLIF($6,'')::uuid
	      AND NOT $7::boolean AND $8='private' AND $9='normal'
	      AND EXISTS (SELECT 1 FROM assessment_versions v WHERE v.assessment_id=a.id
	        AND v.version=a.current_version AND v.path_id=$10::uuid AND v.subject_id=NULLIF($11,'')::uuid)
	    ))
	  RETURNING a.current_version,COALESCE(a.school_draft_school_id::text,'')
	`, id, rev, string(w.OwnerType), w.OwnerUserID, w.OwnerSchoolID, w.AssignedTeacherID, w.IsVisible,
		string(w.Version.AccessType), string(w.Version.Kind), w.Version.PathID, w.Version.SubjectID).Scan(&next, &schoolDraftSchoolID)
	if err != nil {
		return assessment.Assessment{}, r.mapUpdate(ctx, tx, id, rev, err)
	}
	if schoolDraftSchoolID != "" {
		ok, checkErr := teacherHasSchoolSubject(ctx, tx, w.OwnerUserID, schoolDraftSchoolID, w.Version.SubjectID, w.Version.PathID)
		if checkErr != nil {
			return assessment.Assessment{}, checkErr
		}
		if !ok {
			return assessment.Assessment{}, assessment.ErrConflict
		}
	}
	if err = insertVersion(ctx, tx, id, next, actor, w); err != nil {
		return assessment.Assessment{}, err
	}
	if schoolDraftSchoolID != "" {
		ok, checkErr := schoolDraftQuestionsInScope(ctx, tx, id, next, schoolDraftSchoolID)
		if checkErr != nil {
			return assessment.Assessment{}, checkErr
		}
		if !ok {
			return assessment.Assessment{}, assessment.ErrConflict
		}
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "assessment.update", ResourceType: "assessment", ResourceID: id, Metadata: map[string]any{"version": next}}); err != nil {
		return assessment.Assessment{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Assessment{}, err
	}
	return r.Get(ctx, id)
}
func (r *Repository) SetWorkflow(ctx context.Context, actor, id string, rev int, status assessment.WorkflowStatus, notes string) (assessment.Assessment, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Assessment{}, err
	}
	defer tx.Rollback(ctx)
	if err := authorizeSchoolDeliveryMutationTx(ctx, tx, actor, id); err != nil {
		return assessment.Assessment{}, err
	}
	var out string
	err = tx.QueryRow(ctx, `UPDATE assessments SET workflow_status=$3,reviewer_notes=CASE WHEN $4='' THEN reviewer_notes ELSE $4 END,approved_by=CASE WHEN $3='approved' THEN $5::uuid ELSE NULL END,approved_at=CASE WHEN $3='approved' THEN now() ELSE NULL END,is_published=CASE WHEN $3='approved' THEN is_published ELSE false END,revision=revision+1,updated_at=now() WHERE id=$1::uuid AND revision=$2 RETURNING id::text`, id, rev, string(status), notes, actor).Scan(&out)
	if err != nil {
		return assessment.Assessment{}, r.mapUpdate(ctx, tx, id, rev, err)
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "assessment.workflow", ResourceType: "assessment", ResourceID: id, Metadata: map[string]any{"status": status}}); err != nil {
		return assessment.Assessment{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Assessment{}, err
	}
	return r.Get(ctx, id)
}
func (r *Repository) SetPublication(ctx context.Context, actor, id string, rev int, published bool) (assessment.Assessment, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Assessment{}, err
	}
	defer tx.Rollback(ctx)
	if err := authorizeSchoolDeliveryMutationTx(ctx, tx, actor, id); err != nil {
		return assessment.Assessment{}, err
	}
	var out, school string
	err = tx.QueryRow(ctx, `UPDATE assessments SET is_published=$3,published_version=CASE WHEN $3 THEN current_version ELSE NULL END,revision=revision+1,updated_at=now() WHERE id=$1::uuid AND revision=$2 AND (NOT $3 OR (workflow_status='approved' AND EXISTS(SELECT 1 FROM assessment_version_questions q WHERE q.assessment_id=assessments.id AND q.assessment_version=assessments.current_version))) RETURNING id::text,COALESCE(owner_school_id::text,'')`, id, rev, published).Scan(&out, &school)
	if err != nil {
		return assessment.Assessment{}, r.mapUpdate(ctx, tx, id, rev, err)
	}
	if published {
		if err := authorizeSchoolOwnedPublicationTx(ctx, tx, actor, id, school); err != nil {
			return assessment.Assessment{}, err
		}

		if err = publishAssessmentVersion(ctx, tx, id, actor); err != nil {
			return assessment.Assessment{}, err
		}
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "assessment.publication", ResourceType: "assessment", ResourceID: id, Metadata: map[string]any{"isPublished": published}}); err != nil {
		return assessment.Assessment{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Assessment{}, err
	}
	return r.Get(ctx, id)
}

func publishAssessmentVersion(ctx context.Context, tx pgx.Tx, id, actor string) error {
	// Attempts are scored against the pinned question version's correct
	// option. Keep drafts intact but prevent publishing an attempt that
	// the server would immediately refuse to start.
	var unscorable bool
	err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM assessment_version_questions aq JOIN assessments a ON a.id=aq.assessment_id AND a.current_version=aq.assessment_version LEFT JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version WHERE a.id=$1::uuid AND (qv.correct_option_index IS NULL OR NOT EXISTS (SELECT 1 FROM question_options qo WHERE qo.question_id=qv.question_id AND qo.version=qv.version AND qo.option_index=qv.correct_option_index)))`, id).Scan(&unscorable)
	if err != nil {
		return err
	}
	if unscorable {
		return assessment.ErrUnscorableQuestion
	}
	_, err = tx.Exec(ctx, `UPDATE assessment_versions SET version_status=CASE WHEN version=current_version THEN 'published' ELSE CASE WHEN version_status='published' THEN 'superseded' ELSE version_status END END,published_by=CASE WHEN version=current_version THEN $2::uuid ELSE published_by END,published_at=CASE WHEN version=current_version THEN now() ELSE published_at END FROM assessments WHERE assessment_id=$1::uuid AND assessments.id=$1::uuid`, id, actor)
	if err != nil {
		return mapError(err)
	}
	return nil
}

func (r *Repository) SetVisibility(ctx context.Context, actor, id string, rev int, visible bool) (assessment.Assessment, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.Assessment{}, err
	}
	defer tx.Rollback(ctx)
	if err := authorizeSchoolDeliveryMutationTx(ctx, tx, actor, id); err != nil {
		return assessment.Assessment{}, err
	}
	var out, school string
	err = tx.QueryRow(ctx, `UPDATE assessments SET is_visible=$3,revision=revision+1,updated_at=now() WHERE id=$1::uuid AND revision=$2 AND workflow_status <> 'archived' RETURNING id::text,COALESCE(owner_school_id::text,'')`, id, rev, visible).Scan(&out, &school)
	if err != nil {
		return assessment.Assessment{}, r.mapUpdate(ctx, tx, id, rev, err)
	}
	if visible {
		if err := authorizeSchoolOwnedPublicationTx(ctx, tx, actor, id, school); err != nil {
			return assessment.Assessment{}, err
		}
	}
	if err = r.auditTx(ctx, tx, operations.AuditEvent{ActorUserID: actor, Action: "assessment.visibility", ResourceType: "assessment", ResourceID: id, Metadata: map[string]any{"isVisible": visible}}); err != nil {
		return assessment.Assessment{}, err
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.Assessment{}, err
	}
	return r.Get(ctx, id)
}

func (r *Repository) Get(ctx context.Context, id string) (assessment.Assessment, error) {
	var a assessment.Assessment
	var ownerUser, ownerSchool, assigned string
	var published *int
	err := r.db.QueryRow(ctx, `SELECT a.id::text,a.assessment_code,a.owner_type,COALESCE(a.owner_user_id::text,''),COALESCE(a.owner_school_id::text,''),COALESCE(a.assigned_teacher_id::text,''),COALESCE(a.created_by::text,''),COALESCE(a.school_draft_school_id::text,''),a.workflow_status,a.reviewer_notes,a.current_version,a.published_version,a.is_published,a.is_visible,a.revision,a.created_at,a.updated_at,v.title,v.description,v.path_id::text,COALESCE(v.subject_id::text,''),v.assessment_kind,v.access_type,COALESCE(v.normal_mode,''),v.max_attempts,v.passing_score,v.show_explanations,v.show_answers,v.show_results_report,v.return_to_source_on_finish,v.time_limit_seconds,v.randomize_questions,v.randomize_options,v.show_progress_bar,v.require_answer_before_next,v.allow_question_review,v.option_layout,COALESCE(v.mock_category,''),v.mock_target_score,v.mock_strict_section_lock,COALESCE(v.mock_presentation_mode,''),v.presentation,v.revision_note,v.practice_feedback_mode FROM assessments a JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=a.current_version WHERE a.id=$1::uuid`, id).Scan(&a.ID, &a.Code, &a.OwnerType, &ownerUser, &ownerSchool, &assigned, &a.CreatedBy, &a.SchoolDraftSchoolID, &a.WorkflowStatus, &a.ReviewerNotes, &a.CurrentVersion, &published, &a.IsPublished, &a.IsVisible, &a.Revision, &a.CreatedAt, &a.UpdatedAt, &a.Version.Title, &a.Version.Description, &a.Version.PathID, &a.Version.SubjectID, &a.Version.Kind, &a.Version.AccessType, &a.Version.NormalMode, &a.Version.MaxAttempts, &a.Version.PassingScore, &a.Version.ShowExplanations, &a.Version.ShowAnswers, &a.Version.ShowResultsReport, &a.Version.ReturnToSourceOnFinish, &a.Version.TimeLimitSeconds, &a.Version.RandomizeQuestions, &a.Version.RandomizeOptions, &a.Version.ShowProgressBar, &a.Version.RequireAnswerBeforeNext, &a.Version.AllowQuestionReview, &a.Version.OptionLayout, &a.Version.MockCategory, &a.Version.MockTargetScore, &a.Version.MockStrictSectionLock, &a.Version.MockPresentationMode, &a.Version.Presentation, &a.Version.RevisionNote, &a.Version.PracticeFeedbackMode)
	if err != nil {
		return assessment.Assessment{}, mapError(err)
	}
	a.OwnerUserID = ownerUser
	a.OwnerSchoolID = ownerSchool
	a.AssignedTeacherID = assigned
	a.PublishedVersion = published
	a.Version.Version = a.CurrentVersion
	rows, err := r.db.Query(ctx, `SELECT id::text,title,COALESCE(subject_id::text,''),sort_order,time_limit_seconds,domain,strict_lock FROM assessment_sections WHERE assessment_id=$1::uuid AND assessment_version=$2 ORDER BY sort_order,id`, id, a.CurrentVersion)
	if err != nil {
		return assessment.Assessment{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var s assessment.Section
		if err = rows.Scan(&s.ID, &s.Title, &s.SubjectID, &s.SortOrder, &s.TimeLimitSeconds, &s.Domain, &s.StrictLock); err != nil {
			return assessment.Assessment{}, err
		}
		a.Sections = append(a.Sections, s)
	}
	if err = rows.Err(); err != nil {
		return assessment.Assessment{}, err
	}
	rows.Close()
	qrows, err := r.db.Query(ctx, `SELECT question_id::text,question_version,COALESCE(section_id::text,''),sort_order,points FROM assessment_version_questions WHERE assessment_id=$1::uuid AND assessment_version=$2 ORDER BY sort_order,question_id`, id, a.CurrentVersion)
	if err != nil {
		return assessment.Assessment{}, err
	}
	defer qrows.Close()
	for qrows.Next() {
		var q assessment.QuestionPlacement
		if err = qrows.Scan(&q.QuestionID, &q.QuestionVersion, &q.SectionID, &q.SortOrder, &q.Points); err != nil {
			return assessment.Assessment{}, err
		}
		a.Questions = append(a.Questions, q)
	}
	return a, qrows.Err()
}
func (r *Repository) List(ctx context.Context, q assessment.ListQuery) (assessment.Page, error) {
	parts := []string{"1=1"}
	args := []any{}
	add := func(expr string, v any) { args = append(args, v); parts = append(parts, fmt.Sprintf(expr, len(args))) }
	if q.PathID != "" {
		add("v.path_id=$%d::uuid", q.PathID)
	}
	if q.SubjectID != "" {
		add("v.subject_id=$%d::uuid", q.SubjectID)
	}
	if q.Kind != "" {
		add("v.assessment_kind=$%d", string(q.Kind))
	}
	if q.MockCategory != "" {
		parts = append(parts, "v.assessment_kind='mock'")
		add("v.mock_category=$%d", q.MockCategory)
	}
	if q.NormalMode != "" {
		parts = append(parts, "v.assessment_kind='normal'")
		add("v.normal_mode=$%d", string(q.NormalMode))
	}
	if q.WorkflowStatus != "" {
		add("a.workflow_status=$%d", string(q.WorkflowStatus))
	}
	if q.Search != "" {
		args = append(args, q.Search)
		i := len(args)
		parts = append(parts, fmt.Sprintf("(v.title ILIKE '%%'||$%d||'%%' OR a.assessment_code ILIKE '%%'||$%d||'%%')", i, i))
	}
	if q.OwnedByMe {
		if q.TeacherScopeUserID == "" || q.OwnerSchoolID != "" {
			return assessment.Page{}, assessment.ErrInvalidInput
		}
		parts = append(parts, "a.owner_type='teacher'")
		add("a.owner_user_id=$%d::uuid", q.TeacherScopeUserID)
	} else if q.TeacherScopeUserID != "" && q.OwnerSchoolID == "" {
		args = append(args, q.TeacherScopeUserID)
		i := len(args)
		parts = append(parts, fmt.Sprintf("(a.owner_type <> 'school' AND (a.owner_user_id=$%d::uuid OR a.assigned_teacher_id=$%d::uuid))", i, i))
	} else if q.TeacherScopeUserID != "" && q.OwnerSchoolID != "" {
		args = append(args, q.TeacherScopeUserID)
		i := len(args)
		parts = append(parts, fmt.Sprintf(`(
			EXISTS (
				SELECT 1 FROM schools s
				JOIN school_memberships sm ON sm.school_id = s.id
				WHERE s.id = a.owner_school_id AND s.status = 'active'
				  AND sm.user_id = $%d::uuid AND sm.role = 'teacher' AND sm.status = 'active'
			)
			AND (
				(
					a.assigned_teacher_id = $%d::uuid
					AND EXISTS (
						SELECT 1 FROM teaching_assignments ta
						JOIN classes c ON c.id = ta.class_id AND c.school_id = ta.school_id AND c.status = 'active'
						WHERE ta.school_id = a.owner_school_id
						  AND ta.teacher_id = a.assigned_teacher_id AND ta.status = 'active'
						  AND (v.subject_id IS NULL OR ta.subject_id IS NULL OR ta.subject_id = v.subject_id)
					)
				)
				OR EXISTS (
					SELECT 1
					FROM assessment_assignments aa
					JOIN assessment_assignment_classes aac ON aac.assignment_id = aa.id
					JOIN classes c ON c.id = aac.class_id AND c.school_id = aa.school_id AND c.status = 'active'
					JOIN teaching_assignments ta ON ta.school_id = aa.school_id AND ta.class_id = aac.class_id
					WHERE aa.assessment_id = a.id
					  AND aa.school_id = a.owner_school_id
					  AND aa.status = 'active'
					  AND ta.teacher_id = $%d::uuid
					  AND ta.status = 'active'
					  AND (v.subject_id IS NULL OR ta.subject_id IS NULL OR ta.subject_id = v.subject_id)
				)
			)
		)`, i, i, i))
	}
	classScope := ""
	if q.OwnerSchoolID != "" && q.SupervisorScopeUserID != "" {
		args = append(args, q.SupervisorScopeUserID)
		classScope = " AND " + orgpg.SupervisorClassScopeSQL("$"+fmt.Sprint(len(args)))
	} else if q.OwnerSchoolID != "" && q.TeacherScopeUserID != "" {
		args = append(args, q.TeacherScopeUserID)
		classScope = fmt.Sprintf(" AND EXISTS(SELECT 1 FROM teaching_assignments scoped_ta WHERE scoped_ta.school_id=c.school_id AND scoped_ta.class_id=c.id AND scoped_ta.teacher_id=$%d::uuid AND scoped_ta.status='active' AND (v.subject_id IS NULL OR scoped_ta.subject_id IS NULL OR scoped_ta.subject_id=v.subject_id))", len(args))
	}
	if q.ClassID != "" {
		add(`EXISTS (SELECT 1 FROM assessment_assignments aa JOIN assessment_assignment_classes aac ON aac.assignment_id=aa.id JOIN classes c ON c.id=aac.class_id AND c.school_id=aa.school_id AND c.status='active' WHERE aa.assessment_id=a.id AND aa.school_id=a.owner_school_id AND aa.status='active' AND c.id=$%d::uuid`+classScope+`)`, q.ClassID)
	}
	if q.OwnerSchoolID != "" {
		parts = append(parts, "a.owner_type='school'")
		add("a.owner_school_id=$%d::uuid", q.OwnerSchoolID)
	}
	subjectPlacement := "NULL::jsonb"
	if (q.NormalMode != "" || q.Kind == assessment.KindMock || q.MockCategory != "") && q.PathID != "" && q.SubjectID != "" {
		subjectPlacement = `(
			SELECT jsonb_build_object(
				'id', p.id, 'accessType', p.access_type, 'baseAccessType', v.access_type,
				'effectiveAccessType', COALESCE(NULLIF((` + learnerPlacementAccessType + `), 'inherit'), v.access_type),
				'isVisible', p.is_visible, 'sortOrder', p.sort_order, 'updatedAt', p.updated_at
			)
			FROM assessment_learning_placements p
			WHERE a.owner_type = 'platform'
			  AND a.is_published AND a.workflow_status = 'approved'
			  AND v.version = a.published_version AND v.access_type IN ('free','paid')
			  AND p.assessment_id = a.id AND p.assessment_version = v.version
			  AND p.slot = CASE v.normal_mode WHEN 'practice' THEN 'training' ELSE 'tests' END
              AND (v.assessment_kind='normal' OR (v.assessment_kind='mock' AND v.mock_category='specialized' AND v.subject_id IS NOT NULL))
			  AND p.path_id = v.path_id AND p.subject_id = v.subject_id
			  AND p.course_id IS NULL AND p.lesson_id IS NULL AND p.topic_id IS NULL
		)`
	}
	// Card fields are aggregated in this same query (no per-row follow-up):
	// current-version question count, its time limit, and the distinct
	// class names of active assignments, restricted to the owner school so
	// a foreign school's classes can never leak into the card.
	cardFields := `(SELECT count(*)::int FROM assessment_version_questions aq WHERE aq.assessment_id=a.id AND aq.assessment_version=a.current_version),v.time_limit_seconds,COALESCE((SELECT array_agg(DISTINCT c.name ORDER BY c.name) FROM assessment_assignments aa JOIN assessment_assignment_classes aac ON aac.assignment_id=aa.id JOIN classes c ON c.id=aac.class_id WHERE aa.assessment_id=a.id AND aa.status='active' AND aa.school_id=a.owner_school_id AND c.school_id=a.owner_school_id AND c.status='active'` + classScope + `),ARRAY[]::text[])`
	placementCount := `(SELECT count(*)::int FROM assessment_learning_placements p WHERE p.assessment_id=a.id AND p.assessment_version=a.published_version AND p.is_visible)`
	schoolContext := "''::text"
	if q.OwnedByMe {
		schoolContext = "COALESCE(a.school_draft_school_id::text,'')"
	}
	args = append(args, q.Limit+1, (q.Page-1)*q.Limit)
	rows, err := r.db.Query(ctx, `SELECT a.id::text,a.assessment_code,v.title,v.path_id::text,COALESCE(v.subject_id::text,''),v.assessment_kind,COALESCE(v.normal_mode,''),COALESCE(v.mock_category,''),a.workflow_status,a.owner_type,a.revision,a.current_version,a.is_published,`+cardFields+`,a.updated_at,a.is_visible,`+placementCount+`,`+subjectPlacement+`,`+schoolContext+`,v.access_type FROM assessments a JOIN assessment_versions v ON v.assessment_id=a.id AND v.version=a.current_version WHERE `+strings.Join(parts, " AND ")+` ORDER BY a.updated_at DESC,a.id DESC LIMIT $`+fmt.Sprint(len(args)-1)+` OFFSET $`+fmt.Sprint(len(args)), args...)
	if err != nil {
		return assessment.Page{}, mapError(err)
	}
	defer rows.Close()
	items := make([]assessment.Summary, 0, q.Limit+1)
	for rows.Next() {
		var x assessment.Summary
		if err = rows.Scan(&x.ID, &x.Code, &x.Title, &x.PathID, &x.SubjectID, &x.Kind, &x.NormalMode, &x.MockCategory, &x.WorkflowStatus, &x.OwnerType, &x.Revision, &x.CurrentVersion, &x.IsPublished, &x.QuestionCount, &x.TimeLimitSeconds, &x.TargetClassNames, &x.UpdatedAt, &x.IsVisible, &x.PlacementCount, &x.SubjectPlacement, &x.SchoolDraftSchoolID, &x.AccessType); err != nil {
			return assessment.Page{}, err
		}
		items = append(items, x)
	}
	if err = rows.Err(); err != nil {
		return assessment.Page{}, err
	}
	more := len(items) > q.Limit
	if more {
		items = items[:q.Limit]
	}
	return assessment.Page{Items: items, Page: q.Page, Limit: q.Limit, HasMore: more}, nil
}
func (r *Repository) mapUpdate(ctx context.Context, tx pgx.Tx, id string, rev int, err error) error {
	if !errors.Is(err, pgx.ErrNoRows) {
		return mapError(err)
	}
	var actual int
	e := tx.QueryRow(ctx, `SELECT revision FROM assessments WHERE id=$1::uuid`, id).Scan(&actual)
	if errors.Is(e, pgx.ErrNoRows) {
		return assessment.ErrNotFound
	}
	if e != nil {
		return e
	}
	if actual != rev {
		return assessment.ErrVersionConflict
	}
	return assessment.ErrConflict
}
func mapError(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return assessment.ErrNotFound
	}
	var p *pgconn.PgError
	if errors.As(err, &p) {
		switch p.Code {
		case "PZ001":
			return assessment.ErrPreparedQuizAccessDenied
		case "22P02":
			return assessment.ErrInvalidInput
		case "23505", "23503", "23514":
			return assessment.ErrConflict
		}
	}
	return err
}
