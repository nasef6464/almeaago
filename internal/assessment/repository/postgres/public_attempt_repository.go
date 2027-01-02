package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

func publicHash(participantKey string) []byte {
	sum := sha256.Sum256([]byte(participantKey))
	return sum[:]
}

func (r *Repository) StartPublic(ctx context.Context, code, participantKey, startKey string) (assessment.PublicAttempt, error) {
	hash := publicHash(participantKey)
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return assessment.PublicAttempt{}, err
	}
	defer tx.Rollback(ctx)

	var existingID string
	var existingHash []byte
	var existingCode string
	err = tx.QueryRow(ctx, `
		SELECT pa.id::text,pa.participant_key_hash,s.session_code
		  FROM assessment_public_attempts pa
		  JOIN assessment_sessions s ON s.id=pa.session_id
		 WHERE pa.start_key=$1
	`, startKey).Scan(&existingID, &existingHash, &existingCode)
	if err == nil {
		if string(existingHash) != string(hash) || !strings.EqualFold(existingCode, code) {
			return assessment.PublicAttempt{}, assessment.ErrConflict
		}
		if err = tx.Commit(ctx); err != nil {
			return assessment.PublicAttempt{}, err
		}
		return r.getPublicAttempt(ctx, existingID, hash)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return assessment.PublicAttempt{}, err
	}

	var sessionID, assessmentID string
	var version, maxAttempts int
	var timeLimit *int
	var closesAt *time.Time
	err = tx.QueryRow(ctx, `
		SELECT s.id::text,s.assessment_id::text,s.assessment_version,v.max_attempts,v.time_limit_seconds,s.closes_at
		  FROM assessment_sessions s
		  JOIN assessments a ON a.id=s.assessment_id
		  JOIN assessment_versions v ON v.assessment_id=s.assessment_id AND v.version=s.assessment_version
		 WHERE lower(s.session_code)=lower($1)
		   AND s.channel IN ('public','barcode')
		   AND s.school_id IS NULL AND s.class_id IS NULL
		   AND a.owner_school_id IS NULL AND a.school_draft_school_id IS NULL
		   AND s.status='active'
		   AND (s.opens_at IS NULL OR s.opens_at<=now())
		   AND (s.closes_at IS NULL OR s.closes_at>now())
		   AND a.workflow_status='approved'
		   AND a.is_published=true
		   AND a.is_visible=true
	`, code).Scan(&sessionID, &assessmentID, &version, &maxAttempts, &timeLimit, &closesAt)
	if err != nil {
		return assessment.PublicAttempt{}, mapError(err)
	}

	if _, err = tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1,0))`, sessionID+":"+hex.EncodeToString(hash)); err != nil {
		return assessment.PublicAttempt{}, err
	}

	// Another request for the same participant may have committed while this
	// transaction waited for the lock. Reuse its attempt before checking limits.
	err = tx.QueryRow(ctx, `
		SELECT pa.id::text,pa.participant_key_hash,s.session_code
		  FROM assessment_public_attempts pa
		  JOIN assessment_sessions s ON s.id=pa.session_id
		 WHERE pa.start_key=$1
	`, startKey).Scan(&existingID, &existingHash, &existingCode)
	if err == nil {
		if string(existingHash) != string(hash) || !strings.EqualFold(existingCode, code) {
			return assessment.PublicAttempt{}, assessment.ErrConflict
		}
		if err = tx.Commit(ctx); err != nil {
			return assessment.PublicAttempt{}, err
		}
		return r.getPublicAttempt(ctx, existingID, hash)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return assessment.PublicAttempt{}, err
	}

	var invalid bool
	if err = tx.QueryRow(ctx, `
		SELECT EXISTS(
			SELECT 1
			  FROM assessment_version_questions aq
			  JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version
			 WHERE aq.assessment_id=$1::uuid
			   AND aq.assessment_version=$2
			   AND qv.correct_option_index IS NULL
		) OR NOT EXISTS(
			SELECT 1 FROM assessment_version_questions
			 WHERE assessment_id=$1::uuid AND assessment_version=$2
		)
	`, assessmentID, version).Scan(&invalid); err != nil {
		return assessment.PublicAttempt{}, err
	}
	if invalid {
		return assessment.PublicAttempt{}, assessment.ErrConflict
	}

	var used int
	if err = tx.QueryRow(ctx, `
		SELECT count(*)::int
		  FROM assessment_public_attempts
		 WHERE session_id=$1::uuid AND participant_key_hash=$2
	`, sessionID, hash).Scan(&used); err != nil {
		return assessment.PublicAttempt{}, err
	}
	if used >= maxAttempts {
		return assessment.PublicAttempt{}, assessment.ErrConflict
	}

	var id string
	var expiresAt *time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO assessment_public_attempts(
			session_id,assessment_id,assessment_version,participant_key_hash,attempt_number,start_key,expires_at
		) VALUES(
			$1::uuid,$2::uuid,$3,$4,$5,$6,
			CASE
				WHEN $7::int IS NULL THEN $8::timestamptz
				WHEN $8::timestamptz IS NULL THEN now()+make_interval(secs=>$7)
				ELSE LEAST(now()+make_interval(secs=>$7),$8::timestamptz)
			END
		)
		RETURNING id::text,expires_at
	`, sessionID, assessmentID, version, hash, used+1, startKey, timeLimit, closesAt).Scan(&id, &expiresAt)
	if err != nil {
		return assessment.PublicAttempt{}, mapError(err)
	}
	if err = tx.Commit(ctx); err != nil {
		return assessment.PublicAttempt{}, err
	}
	return r.getPublicAttempt(ctx, id, hash)
}

func (r *Repository) getPublicAttempt(ctx context.Context, id string, hash []byte) (assessment.PublicAttempt, error) {
	var out assessment.PublicAttempt
	var randomQuestions, randomOptions bool
	err := r.db.QueryRow(ctx, `
		SELECT pa.id::text,pa.session_id::text,s.session_code,pa.assessment_id::text,pa.assessment_version,
		       v.title,pa.attempt_number,pa.status,pa.started_at,pa.expires_at,
		       v.show_progress_bar,v.require_answer_before_next,v.option_layout,
		       v.randomize_questions,v.randomize_options
		  FROM assessment_public_attempts pa
		  JOIN assessment_sessions s ON s.id=pa.session_id
		  JOIN assessment_versions v ON v.assessment_id=pa.assessment_id AND v.version=pa.assessment_version
		 WHERE pa.id=$1::uuid AND pa.participant_key_hash=$2
	`, id, hash).Scan(
		&out.ID, &out.SessionID, &out.SessionCode, &out.AssessmentID, &out.AssessmentVersion,
		&out.Title, &out.AttemptNumber, &out.Status, &out.StartedAt, &out.ExpiresAt,
		&out.ShowProgressBar, &out.RequireAnswerBeforeNext, &out.OptionLayout,
		&randomQuestions, &randomOptions,
	)
	if err != nil {
		return out, mapError(err)
	}
	if out.Status == assessment.AttemptInProgress && out.ExpiresAt != nil && time.Now().After(*out.ExpiresAt) {
		out.Status = assessment.AttemptExpired
	}

	rows, err := r.db.Query(ctx, `
		SELECT aq.question_id::text,aq.question_version,COALESCE(aq.section_id::text,''),aq.sort_order,aq.points,
		       qv.question_type,qv.text_content,COALESCE(qv.image_asset_id::text,''),COALESCE(a.public_url,''),qv.image_alt,
		       qv.options_embedded_in_image,COALESCE(qv.video_url,''),COALESCE(qv.difficulty,''),jsonb_build_object('learnerPresentation',qv.source_meta->'learnerPresentation'),COALESCE(path.code,'')
		  FROM assessment_version_questions aq
		  JOIN assessment_versions v ON v.assessment_id=aq.assessment_id AND v.version=aq.assessment_version
		  LEFT JOIN paths path ON path.id=v.path_id
		  JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version
		  LEFT JOIN assets a ON a.id=qv.image_asset_id
		 WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2
		 ORDER BY
		   CASE WHEN $3 THEN md5($4||aq.question_id::text) ELSE lpad(aq.sort_order::text,12,'0') END,
		   aq.question_id
	`, out.AssessmentID, out.AssessmentVersion, randomQuestions, id)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	byID := make(map[string]int)
	for rows.Next() {
		var q assessment.LearnerQuestion
		var presentation []byte
		var videoURL string
		if err = rows.Scan(
			&q.ID, &q.Version, &q.SectionID, &q.SortOrder, &q.Points, &q.Type, &q.Text,
			&q.ImageAssetID, &q.ImageURL, &q.ImageAlt, &q.OptionsEmbeddedInImage, &videoURL, &q.Difficulty, &presentation, &q.PathCode,
		); err != nil {
			return out, err
		}
		q.LearnerPresentation = learnerPresentation(presentation)
		// Public/barcode attempts must not expose solution videos before submission.
		_ = videoURL
		byID[q.ID] = len(out.Questions)
		out.Questions = append(out.Questions, q)
	}
	if err = rows.Err(); err != nil {
		return out, err
	}
	rows.Close()

	optionRows, err := r.db.Query(ctx, `
		SELECT qo.question_id::text,qo.option_index,qo.option_text,COALESCE(qo.asset_id::text,''),
               CASE WHEN a.public_url LIKE '/api/v1/media/question-figures/%' THEN a.public_url ELSE '' END
		  FROM question_options qo
		  JOIN assessment_version_questions aq
		    ON aq.question_id=qo.question_id AND aq.question_version=qo.version
		  JOIN question_versions qv ON qv.question_id=aq.question_id AND qv.version=aq.question_version
          LEFT JOIN assets a ON a.id=qo.asset_id
		 WHERE aq.assessment_id=$1::uuid AND aq.assessment_version=$2
		 ORDER BY qo.question_id,
		   CASE WHEN $3 AND NOT (qv.options_embedded_in_image AND qv.image_asset_id IS NOT NULL) THEN md5($4||qo.question_id::text||qo.option_index::text) ELSE lpad(qo.option_index::text,12,'0') END
	`, out.AssessmentID, out.AssessmentVersion, randomOptions, id)
	if err != nil {
		return out, err
	}
	defer optionRows.Close()
	for optionRows.Next() {
		var qid string
		var option assessment.LearnerOption
		if err = optionRows.Scan(&qid, &option.Index, &option.Text, &option.AssetID, &option.ImageURL); err != nil {
			return out, err
		}
		if idx, ok := byID[qid]; ok {
			out.Questions[idx].Options = append(out.Questions[idx].Options, option)
		}
	}
	if err := optionRows.Err(); err != nil {
		return out, err
	}
	for i := range out.Questions {
		q := &out.Questions[i]
		if learnerQuestionHasImage(q.ImageAssetID, q.ImageURL, q.Text) {
			sort.Slice(q.Options, func(i, j int) bool { return q.Options[i].Index < q.Options[j].Index })
		}
	}
	return out, nil
}
