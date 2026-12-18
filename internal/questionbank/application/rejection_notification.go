package application

import (
	"context"
	"fmt"
	"strings"
	"time"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// notifyRejectionAuthor sends the single in-app rejection notification to
// the author only. A workflow transition does not bump the question
// version, so the idempotency key binds the question and the updatedAt
// the rejection produced; resending the same rejection reuses the first
// notification instead of duplicating it.
func (s *Service) notifyRejectionAuthor(ctx context.Context, row question.Question, notes string) (WorkflowResult, error) {
	result := WorkflowResult{Question: row}
	if s.notifier == nil {
		return result, nil
	}
	authorID := questionAuthorID(row)
	if authorID == "" {
		return result, nil
	}
	notified, err := s.notifier.NotifyAuthor(
		ctx, authorID,
		fmt.Sprintf("question:%s:%s", row.ID, row.UpdatedAt.UTC().Format(time.RFC3339Nano)),
		"رُفض سؤالك في المراجعة",
		rejectionNotificationBody(row, notes),
	)
	if err != nil {
		return result, fmt.Errorf("%w: %v", ErrAuthorNotification, err)
	}
	result.AuthorNotified = notified
	return result, nil
}

// questionAuthorID resolves the single author a rejection notification
// belongs to: whoever created the question, falling back to the assigned
// teacher, then the owning teacher. Nobody else receives the notes.
func questionAuthorID(row question.Question) string {
	candidates := []string{row.CreatedBy, row.AssignedTeacherID}
	if row.OwnerType == question.OwnerTeacher {
		candidates = append(candidates, row.OwnerID)
	}
	for _, id := range candidates {
		if strings.TrimSpace(id) != "" {
			return strings.TrimSpace(id)
		}
	}
	return ""
}

// rejectionNotificationBody fits the stored notification body limit (4000
// characters); the full notes always remain readable in the editor.
func rejectionNotificationBody(row question.Question, notes string) string {
	label := strings.TrimSpace(row.QuestionCode)
	if label == "" {
		label = strings.TrimSpace(row.Version.TextContent)
	}
	body := fmt.Sprintf("رُفض سؤال «%s» في المراجعة.\nملاحظات المراجع: %s\nعدّل السؤال بناءً على الملاحظات ثم أعد إرساله للمراجعة.", label, notes)
	if runes := []rune(body); len(runes) > 4000 {
		body = string(runes[:3999]) + "…"
	}
	return body
}
