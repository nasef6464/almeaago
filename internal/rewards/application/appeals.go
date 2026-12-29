package application

import (
	"context"
	"regexp"
	"strings"
	"unicode/utf8"

	rewards "github.com/nasef6464/almeaago/internal/rewards/domain"
)

var rewardUUID = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func (s *Service) ListAppeals(ctx context.Context, actorID, before string, admin bool) ([]rewards.Appeal, error) {
	if actorID == "" || before != "" && !rewardUUID.MatchString(before) {
		return nil, rewards.ErrInvalidInput
	}
	if admin {
		return s.repo.ListAppeals(ctx, "", before, true)
	}
	return s.repo.ListAppeals(ctx, actorID, before, false)
}

func validAppeal(actorID, id, text string) bool {
	return actorID != "" && rewardUUID.MatchString(id) && text != "" && !strings.ContainsRune(text, 0) && utf8.RuneCountInString(text) <= 500
}

func (s *Service) SubmitAppeal(ctx context.Context, actorID, entryID, reason string) error {
	reason = strings.TrimSpace(reason)
	if !validAppeal(actorID, entryID, reason) {
		return rewards.ErrInvalidInput
	}
	return s.repo.SubmitAppeal(ctx, actorID, entryID, reason)
}
func (s *Service) ReplyAppeal(ctx context.Context, actorID, appealID, reply string) error {
	reply = strings.TrimSpace(reply)
	if !validAppeal(actorID, appealID, reply) {
		return rewards.ErrInvalidInput
	}
	return s.repo.ReplyAppeal(ctx, actorID, appealID, reply)
}
