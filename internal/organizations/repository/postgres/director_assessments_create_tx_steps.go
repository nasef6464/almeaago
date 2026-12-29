package postgres

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
)

// directorAssessmentCreateStep carries the transaction-bound values for one
// DirectorCreateAssessment call. It never starts, commits, or rolls back a
// transaction: its caller owns the transaction boundary.
type directorAssessmentCreateStep struct {
	ctx         context.Context
	tx          pgx.Tx
	audit       AuditWriter
	actorUserID string
	schoolID    string
	fingerprint string
	input       org.DirectorAssessmentCreate
}

func (s *directorAssessmentCreateStep) authorize() error {
	var permittedSchool string
	err := s.tx.QueryRow(s.ctx, `
		WITH RECURSIVE `+SchoolPathLicenseCTE("$3::uuid")+`
		SELECT s.id::text
		FROM schools s
		JOIN school_memberships sm ON sm.school_id=s.id
		JOIN school_membership_permissions smp ON smp.membership_id=sm.id
		JOIN school_contracts sc ON sc.school_id=s.id
		JOIN school_contract_modules scm ON scm.contract_id=sc.id
		WHERE s.id=$1::uuid AND s.status='active'
		  AND sm.user_id=$2::uuid AND sm.role='school_admin' AND sm.status='active'
		  AND smp.permission='SCHOOL_ASSESSMENTS_MANAGE'
		  AND sc.status='active'
		  AND (sc.valid_from IS NULL OR sc.valid_from<=now())
		  AND (sc.valid_until IS NULL OR sc.valid_until>=now())
		  AND scm.module_code='SCHOOL_ASSESSMENTS' AND scm.enabled=true
		  AND EXISTS(SELECT 1 FROM lineage) AND `+SchoolPathLicenseMetadataSQL("sc.metadata")+`
		FOR SHARE OF s,sm,smp,sc,scm
	`, s.schoolID, s.actorUserID, s.input.PathID).Scan(&permittedSchool)
	if errors.Is(err, pgx.ErrNoRows) {
		return org.ErrNotFound
	}
	return err
}

func (s *directorAssessmentCreateStep) reserveRequest() (*org.DirectorAssessmentCreated, error) {
	reserved, err := s.tx.Exec(s.ctx, `
		INSERT INTO school_assessment_create_requests(
		  school_id,request_key,actor_user_id,request_fingerprint
		) VALUES ($1::uuid,$2::uuid,$3::uuid,$4)
		ON CONFLICT (school_id,request_key) DO NOTHING
	`, s.schoolID, s.input.RequestKey, s.actorUserID, s.fingerprint)
	if err != nil {
		return nil, err
	}
	if reserved.RowsAffected() == 0 {
		var oldActor, oldFingerprint, oldAssessmentID, oldTitle, oldClassID, oldScope, oldKind string
		err = s.tx.QueryRow(s.ctx, `
			SELECT r.actor_user_id::text,r.request_fingerprint,r.assessment_id::text,
			       av.title,av.assessment_kind,COALESCE(aac.class_id::text,''),
			       CASE WHEN aa.targets_entire_school THEN 'school'
			            WHEN (SELECT COUNT(*) FROM assessment_assignment_classes classes WHERE classes.assignment_id=aa.id)>1 THEN 'classes'
			            ELSE 'class' END
			FROM school_assessment_create_requests r
			JOIN assessment_versions av ON av.assessment_id=r.assessment_id AND av.version=1
			JOIN assessment_assignments aa ON aa.assessment_id=r.assessment_id AND aa.assessment_version=1
			LEFT JOIN LATERAL (
			  SELECT class_id FROM assessment_assignment_classes
			  WHERE assignment_id=aa.id ORDER BY class_id LIMIT 1
			) aac ON true
			WHERE r.school_id=$1::uuid AND r.request_key=$2::uuid
			FOR SHARE OF r
		`, s.schoolID, s.input.RequestKey).Scan(&oldActor, &oldFingerprint, &oldAssessmentID, &oldTitle, &oldKind, &oldClassID, &oldScope)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, org.ErrConflict
		}
		if err != nil {
			return nil, err
		}
		if oldActor != s.actorUserID || oldFingerprint != s.fingerprint {
			return nil, org.ErrConflict
		}
		if s.input.TargetScope == "selected" {
			oldScope = "selected"
		}
		if oldScope == "classes" || oldScope == "selected" {
			oldClassID = ""
		}
		return &org.DirectorAssessmentCreated{AssessmentID: oldAssessmentID, Title: oldTitle, ClassID: oldClassID, ClassIDs: s.input.ClassIDs, StudentIDs: s.input.StudentIDs, TargetScope: oldScope, AssessmentKind: oldKind}, nil
	}
	return nil, nil
}

func (s *directorAssessmentCreateStep) lockAudience() error {
	if s.input.TargetScope == "class" {
		if err := s.lockActiveClass(s.input.ClassID); err != nil {
			return err
		}
	} else if s.input.TargetScope == "classes" || s.input.TargetScope == "selected" {
		// Lock every selected class while publishing. Partial matches cannot
		// create a test: all classes must be active in this one school.
		for _, classID := range s.input.ClassIDs {
			if err := s.lockActiveClass(classID); err != nil {
				return err
			}
		}
	} else if s.input.TargetScope != "school" {
		return org.ErrConflict
	}
	if s.input.TargetScope == "selected" {
		for _, studentID := range s.input.StudentIDs {
			var eligibleStudent string
			err := s.tx.QueryRow(s.ctx, `
				SELECT membership.user_id::text FROM school_memberships membership
				JOIN users student ON student.id=membership.user_id
				WHERE membership.school_id=$1::uuid AND membership.user_id=$2::uuid
				 AND membership.role='student' AND membership.status='active' AND student.status='active'
				FOR SHARE OF membership,student
			`, s.schoolID, studentID).Scan(&eligibleStudent)
			if errors.Is(err, pgx.ErrNoRows) {
				return org.ErrNotFound
			}
			if err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *directorAssessmentCreateStep) lockActiveClass(classID string) error {
	var activeClass string
	err := s.tx.QueryRow(s.ctx, `
		SELECT id::text FROM classes
		WHERE id=$1::uuid AND school_id=$2::uuid AND status='active'
		FOR SHARE
	`, classID, s.schoolID).Scan(&activeClass)
	if errors.Is(err, pgx.ErrNoRows) {
		return org.ErrNotFound
	}
	return err
}

func (s *directorAssessmentCreateStep) lockScope() error {
	if s.input.AssessmentKind != "mock" {
		var selectedSubject string
		err := s.tx.QueryRow(s.ctx, `
			SELECT sub.id::text
			FROM subjects sub JOIN paths p ON p.id=sub.path_id
			WHERE p.id=$1::uuid AND p.status='active' AND sub.id=$2::uuid
			FOR SHARE OF sub,p
		`, s.input.PathID, s.input.SubjectID).Scan(&selectedSubject)
		if errors.Is(err, pgx.ErrNoRows) {
			return org.ErrNotFound
		}
		return err
	}
	var activePath string
	err := s.tx.QueryRow(s.ctx, `SELECT id::text FROM paths WHERE id=$1::uuid AND status='active' FOR SHARE`, s.input.PathID).Scan(&activePath)
	if errors.Is(err, pgx.ErrNoRows) {
		return org.ErrNotFound
	}
	if err != nil {
		return err
	}
	if s.input.SubjectID != "" {
		var sub string
		err = s.tx.QueryRow(s.ctx, `SELECT id::text FROM subjects WHERE id=$1::uuid AND path_id=$2::uuid FOR SHARE`, s.input.SubjectID, s.input.PathID).Scan(&sub)
		if errors.Is(err, pgx.ErrNoRows) {
			return org.ErrNotFound
		}
		if err != nil {
			return err
		}
	}
	return nil
}

func (s *directorAssessmentCreateStep) lockQuestionVersions() ([]int, [][]int, error) {
	versions := make([]int, 0, len(s.input.QuestionIDs))
	sectionVersions := make([][]int, len(s.input.Sections))
	if s.input.AssessmentKind != "mock" {
		for _, questionID := range s.input.QuestionIDs {
			version, err := s.lockPublishedQuestionVersion(questionID, s.input.SubjectID)
			if err != nil {
				return nil, nil, err
			}
			versions = append(versions, version)
		}
		return versions, sectionVersions, nil
	}
	for secIdx, sec := range s.input.Sections {
		var secSubject string
		err := s.tx.QueryRow(s.ctx, `
			SELECT sub.id::text FROM subjects sub
			WHERE sub.id=$1::uuid AND sub.path_id=$2::uuid
			FOR SHARE OF sub
		`, sec.SubjectID, s.input.PathID).Scan(&secSubject)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil, org.ErrNotFound
		}
		if err != nil {
			return nil, nil, err
		}
		qVersions := make([]int, 0, len(sec.QuestionIDs))
		for _, questionID := range sec.QuestionIDs {
			version, err := s.lockPublishedQuestionVersion(questionID, sec.SubjectID)
			if err != nil {
				return nil, nil, err
			}
			qVersions = append(qVersions, version)
		}
		sectionVersions[secIdx] = qVersions
	}
	return versions, sectionVersions, nil
}

func (s *directorAssessmentCreateStep) lockPublishedQuestionVersion(questionID, subjectID string) (int, error) {
	// Lock the question row before selecting its published revision. A
	// separate statement sees a review decision that committed while we waited.
	var lockedID string
	err := s.tx.QueryRow(s.ctx, `
		SELECT id::text FROM questions WHERE id=$1::uuid
		  AND (owner_type='platform' OR (owner_type='school' AND owner_id=$2::uuid))
		FOR SHARE
	`, questionID, s.schoolID).Scan(&lockedID)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, org.ErrNotFound
	}
	if err != nil {
		return 0, err
	}
	var publishedVersion int
	err = s.tx.QueryRow(s.ctx, `
		SELECT p.version
		FROM published_question_revisions p
		JOIN question_versions qv ON qv.question_id=p.id AND qv.version=p.version
		WHERE p.id=$1::uuid AND p.path_id=$2::uuid AND p.subject_id=$3::uuid
		  AND qv.question_type IN ('mcq','true_false') AND qv.correct_option_index IS NOT NULL
		FOR SHARE OF qv
	`, lockedID, s.input.PathID, subjectID).Scan(&publishedVersion)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, org.ErrNotFound
	}
	if err != nil {
		return 0, err
	}
	return publishedVersion, nil
}

func (s *directorAssessmentCreateStep) insertAssessment() (string, error) {
	var assessmentID string
	code := fmt.Sprintf("SCH-%s-%s", s.schoolID, s.input.RequestKey)
	err := s.tx.QueryRow(s.ctx, `
		INSERT INTO assessments(
		  assessment_code,owner_type,owner_school_id,created_by,
		  workflow_status,approved_by,approved_at,current_version,published_version,
		  is_published,is_visible,is_school_central_draft
		) VALUES ($1,'school',$2::uuid,$3::uuid,
		  'approved',$3::uuid,now(),1,1,true,true,false)
		RETURNING id::text
	`, code, s.schoolID, s.actorUserID).Scan(&assessmentID)
	if err != nil {
		return "", err
	}
	return assessmentID, nil
}

func (s *directorAssessmentCreateStep) insertVersion(assessmentID string, versions []int, sectionVersions [][]int) error {
	var settings org.DirectorAssessmentSettings
	if s.input.Settings != nil {
		settings = *s.input.Settings
	}
	if s.input.AssessmentKind != "mock" {
		return s.insertNormalVersion(assessmentID, settings, versions)
	}
	return s.insertMockVersion(assessmentID, settings, sectionVersions)
}
func (s *directorAssessmentCreateStep) insertNormalVersion(assessmentID string, settings org.DirectorAssessmentSettings, versions []int) error {
	_, err := s.tx.Exec(s.ctx, `
		INSERT INTO assessment_versions(
		  assessment_id,version,title,path_id,subject_id,
		  assessment_kind,normal_mode,practice_feedback_mode,version_status,
		  access_type,created_by,published_by,published_at,
		  max_attempts,passing_score,time_limit_seconds,option_layout,
		  randomize_questions,randomize_options,show_progress_bar,
		  require_answer_before_next,allow_question_review,show_answers,
		  show_results_report,show_explanations
		) VALUES ($1::uuid,1,$2,$3::uuid,$4::uuid,
		  'normal',COALESCE(NULLIF($18::text,''),'exam'),COALESCE(NULLIF($19::text,''),'after_submission'),'published','private',$5::uuid,$5::uuid,now(),
		  COALESCE($6::integer,3),COALESCE($7::numeric,60),NULLIF($8::integer*60,0),
		  COALESCE($9::text,'auto'),COALESCE($10::boolean,true),COALESCE($11::boolean,false),
		  COALESCE($12::boolean,true),COALESCE($13::boolean,false),COALESCE($14::boolean,true),
		  COALESCE($15::boolean,true),COALESCE($16::boolean,true),COALESCE($17::boolean,true))
	`, assessmentID, s.input.Title, s.input.PathID, s.input.SubjectID, s.actorUserID,
		settings.MaxAttempts, settings.PassingScore, settings.TimeLimitMinutes, settings.OptionLayout,
		settings.RandomizeQuestions, settings.RandomizeOptions, settings.ShowProgressBar,
		settings.RequireAnswerBeforeNext, settings.AllowQuestionReview, settings.ShowAnswers,
		settings.ShowResultsReport, settings.ShowExplanations, s.input.NormalMode, s.input.PracticeFeedbackMode)
	if err != nil {
		return err
	}
	for order, questionID := range s.input.QuestionIDs {
		if _, err = s.tx.Exec(s.ctx, `
			INSERT INTO assessment_version_questions(
			 assessment_id,assessment_version,question_id,question_version,sort_order
			) VALUES ($1::uuid,1,$2::uuid,$3,$4)
		`, assessmentID, questionID, versions[order], order); err != nil {
			return err
		}
	}
	return nil
}

func (s *directorAssessmentCreateStep) insertMockVersion(assessmentID string, settings org.DirectorAssessmentSettings, sectionVersions [][]int) error {
	_, err := s.tx.Exec(s.ctx, `
		INSERT INTO assessment_versions(
		  assessment_id,version,title,path_id,subject_id,
		  assessment_kind,normal_mode,
		  mock_category,mock_target_score,mock_strict_section_lock,mock_presentation_mode,
		  version_status,access_type,created_by,published_by,published_at,
		  max_attempts,passing_score,time_limit_seconds,option_layout,
		  randomize_questions,randomize_options,show_progress_bar,
		  require_answer_before_next,allow_question_review,show_answers,
		  show_results_report,show_explanations
		) VALUES ($1::uuid,1,$2,$3::uuid,NULLIF($4,'')::uuid,
		  'mock',NULL,
		  $5,$6,$7,$8,
		  'published','private',$9::uuid,$9::uuid,now(),
		  COALESCE($10::integer,3),COALESCE($11::numeric,60),NULLIF($12::integer*60,0),
		  COALESCE($13::text,'auto'),COALESCE($14::boolean,true),COALESCE($15::boolean,false),
		  COALESCE($16::boolean,true),COALESCE($17::boolean,false),COALESCE($18::boolean,true),
		  COALESCE($19::boolean,true),COALESCE($20::boolean,true),COALESCE($21::boolean,true))
	`, assessmentID, s.input.Title, s.input.PathID, s.input.SubjectID,
		s.input.MockCategory, *s.input.MockTargetScore, *s.input.MockStrictSectionLock, s.input.MockPresentationMode,
		s.actorUserID,
		settings.MaxAttempts, settings.PassingScore, settings.TimeLimitMinutes, settings.OptionLayout,
		settings.RandomizeQuestions, settings.RandomizeOptions, settings.ShowProgressBar,
		settings.RequireAnswerBeforeNext, settings.AllowQuestionReview, settings.ShowAnswers,
		settings.ShowResultsReport, settings.ShowExplanations)
	if err != nil {
		return err
	}
	return s.insertMockSections(assessmentID, sectionVersions)
}

func (s *directorAssessmentCreateStep) insertMockSections(assessmentID string, sectionVersions [][]int) error {
	globalOrder := 0
	for secIdx, sec := range s.input.Sections {
		strictLock := *s.input.MockStrictSectionLock
		if sec.StrictLock != nil {
			strictLock = *sec.StrictLock
		}
		var sectionID string
		err := s.tx.QueryRow(s.ctx, `
			INSERT INTO assessment_sections(
			  assessment_id,assessment_version,title,subject_id,sort_order,
			  time_limit_seconds,domain,strict_lock
			) VALUES ($1::uuid,1,$2,$3::uuid,$4,NULLIF($5::integer*60,0),$6,$7)
			RETURNING id::text
		`, assessmentID, sec.Title, sec.SubjectID, secIdx, sec.TimeLimitMinutes, sec.Domain, strictLock).Scan(&sectionID)
		if err != nil {
			return err
		}
		for qIdx, questionID := range sec.QuestionIDs {
			if _, err = s.tx.Exec(s.ctx, `
				INSERT INTO assessment_version_questions(
				 assessment_id,assessment_version,question_id,question_version,section_id,sort_order
				) VALUES ($1::uuid,1,$2::uuid,$3,$4::uuid,$5)
			`, assessmentID, questionID, sectionVersions[secIdx][qIdx], sectionID, globalOrder); err != nil {
				return err
			}
			globalOrder++
		}
	}
	return nil
}

func (s *directorAssessmentCreateStep) insertAssignment(assessmentID string) (string, error) {
	var assignmentID string
	err := s.tx.QueryRow(s.ctx, `
		INSERT INTO assessment_assignments(
		  assessment_id,assessment_version,school_id,status,created_by,targets_entire_school
		) VALUES ($1::uuid,1,$2::uuid,'active',$3::uuid,$4)
		RETURNING id::text
	`, assessmentID, s.schoolID, s.actorUserID, s.input.TargetScope == "school").Scan(&assignmentID)
	if err != nil {
		return "", err
	}
	return assignmentID, nil
}

func (s *directorAssessmentCreateStep) linkAudience(assignmentID string) error {
	if s.input.TargetScope == "class" {
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO assessment_assignment_classes(assignment_id,class_id)
			VALUES ($1::uuid,$2::uuid)
		`, assignmentID, s.input.ClassID); err != nil {
			return err
		}
	} else if s.input.TargetScope == "classes" || s.input.TargetScope == "selected" {
		for _, classID := range s.input.ClassIDs {
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO assessment_assignment_classes(assignment_id,class_id)
				VALUES ($1::uuid,$2::uuid)
			`, assignmentID, classID); err != nil {
				return err
			}
		}
	}
	if s.input.TargetScope == "selected" {
		for _, studentID := range s.input.StudentIDs {
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO assessment_assignment_users(assignment_id,user_id)
				VALUES ($1::uuid,$2::uuid)
			`, assignmentID, studentID); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *directorAssessmentCreateStep) linkRequest(assessmentID string) error {
	_, err := s.tx.Exec(s.ctx, `
		UPDATE school_assessment_create_requests
		SET assessment_id=$3::uuid
		WHERE school_id=$1::uuid AND request_key=$2::uuid
	`, s.schoolID, s.input.RequestKey, assessmentID)
	return err
}

func (s *directorAssessmentCreateStep) writeAudit(assessmentID string) error {
	return s.audit.WriteTx(s.ctx, s.tx, operations.AuditEvent{
		ActorUserID:  s.actorUserID,
		Action:       "schools.director.assessment.create",
		ResourceType: "assessment",
		ResourceID:   assessmentID,
		Metadata: map[string]any{
			"schoolId": s.schoolID, "classId": s.input.ClassID, "classIds": s.input.ClassIDs,
			"studentCount": len(s.input.StudentIDs),
			"targetScope":  s.input.TargetScope, "questionCount": len(s.input.QuestionIDs),
			"assessmentKind": s.input.AssessmentKind,
		},
	})
}
