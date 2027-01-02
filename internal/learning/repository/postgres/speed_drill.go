package postgres

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/jackc/pgx/v5"

	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// GetSpeedDrillAttempt returns the student's stored attempt for one
// Asia/Riyadh date key, or nil when the drill has not been attempted yet.
func (r *Repository) GetSpeedDrillAttempt(ctx context.Context, studentID, dateKey string) (*learning.SpeedDrillGradeResult, error) {
	var raw []byte
	err := r.db.QueryRow(ctx, `
		SELECT result FROM speed_drill_attempts
		WHERE student_id = $1::uuid AND date_key = $2::date
	`, studentID, dateKey).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var result learning.SpeedDrillGradeResult
	if err := json.Unmarshal(raw, &result); err != nil {
		return nil, err
	}
	result.Recorded = false
	return &result, nil
}

// RecordSpeedDrillAttempt stores the first graded attempt for
// (student_id, date_key) and returns the stored row. The INSERT ... ON
// CONFLICT DO NOTHING runs before any key/trick reaches the caller, so a
// concurrent or replayed submission can never grade a second set of
// answers: it receives the original attempt with inserted=false.
func (r *Repository) RecordSpeedDrillAttempt(ctx context.Context, studentID string, candidate learning.SpeedDrillGradeResult) (learning.SpeedDrillGradeResult, bool, error) {
	candidate.Recorded = false
	answers := make([]int, 0, len(candidate.Items))
	for _, item := range candidate.Items {
		answers = append(answers, item.SelectedOptionIndex)
	}
	raw, err := json.Marshal(candidate)
	if err != nil {
		return learning.SpeedDrillGradeResult{}, false, err
	}
	var storedRaw []byte
	err = r.db.QueryRow(ctx, `
		INSERT INTO speed_drill_attempts(student_id, date_key, answers, score, total_questions, result)
		VALUES($1::uuid, $2::date, $3, $4, $5, $6::jsonb)
		ON CONFLICT (student_id, date_key) DO NOTHING
		RETURNING result
	`, studentID, candidate.DateKey, answers, candidate.Score, candidate.TotalQuestions, raw).Scan(&storedRaw)
	if errors.Is(err, pgx.ErrNoRows) {
		// Another submission won the day; return its stored attempt.
		existing, getErr := r.GetSpeedDrillAttempt(ctx, studentID, candidate.DateKey)
		if getErr != nil {
			return learning.SpeedDrillGradeResult{}, false, getErr
		}
		if existing == nil {
			return learning.SpeedDrillGradeResult{}, false, errors.New("speed drill attempt conflict without a stored attempt")
		}
		return *existing, false, nil
	}
	if err != nil {
		return learning.SpeedDrillGradeResult{}, false, err
	}
	var stored learning.SpeedDrillGradeResult
	if err := json.Unmarshal(storedRaw, &stored); err != nil {
		return learning.SpeedDrillGradeResult{}, false, err
	}
	return stored, true, nil
}
