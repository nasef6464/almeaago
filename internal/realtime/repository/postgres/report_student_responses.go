package postgres

import (
	"context"
	"github.com/jackc/pgx/v5"
)

// Sparse immutable evidence: an absent row is not a wrong response.
// The published question catalog and attendance snapshot give its context.
type studentReportResponse struct {
	StudentID           string `json:"studentId"`
	Ordinal             int    `json:"ordinal"`
	SelectedOptionIndex int    `json:"selectedOptionIndex"`
	Correct             bool   `json:"correct"`
}

func loadStudentReportResponses(ctx context.Context, tx pgx.Tx, sessionID string) ([]studentReportResponse, error) {
	rows, err := tx.Query(ctx, `
        SELECT r.student_id::text,r.question_ordinal,r.selected_option_index,r.is_correct
        FROM classroom_responses r
        JOIN classroom_questions q ON q.session_id=r.session_id AND q.ordinal=r.question_ordinal
        WHERE r.session_id=$1::uuid AND q.published_at IS NOT NULL
        ORDER BY r.student_id,r.question_ordinal
    `, sessionID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := []studentReportResponse{}
	for rows.Next() {
		var item studentReportResponse
		if err := rows.Scan(&item.StudentID, &item.Ordinal, &item.SelectedOptionIndex, &item.Correct); err != nil {
			return nil, err
		}
		result = append(result, item)
	}
	return result, rows.Err()
}
