package application

import (
	"context"
	"errors"
	"strings"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	parents "github.com/nasef6464/almeaago/internal/parents/domain"
)

func (s *Service) Approvals(ctx context.Context, actor identity.User) ([]parents.PaymentApproval, error) {
	authority, err := s.authorityFor(ctx, actor)
	if err != nil {
		return nil, err
	}
	scopes := relationshipScopes(authority)
	if len(scopes) == 0 {
		return []parents.PaymentApproval{}, nil
	}
	if s.approvals == nil {
		return nil, errors.New("parent approval store is not configured")
	}
	return s.approvals.ListPendingApprovals(ctx, scopeIDs(scopes))
}

func (s *Service) DecideApproval(
	ctx context.Context,
	actor identity.User,
	requestID string,
	decision string,
	expectedRevision int,
) (parents.PaymentApproval, error) {
	authority, err := s.authorityFor(ctx, actor)
	if err != nil {
		return parents.PaymentApproval{}, err
	}
	requestID = strings.TrimSpace(requestID)
	decision = strings.TrimSpace(decision)
	if requestID == "" || (decision != "approved" && decision != "rejected") || expectedRevision < 1 {
		return parents.PaymentApproval{}, ErrInvalidInput
	}
	if s.approvals == nil {
		return parents.PaymentApproval{}, errors.New("parent approval store is not configured")
	}
	studentID, status, parentStatus, _, err := s.approvals.GetApprovalTarget(ctx, requestID)
	if err != nil {
		return parents.PaymentApproval{}, err
	}
	if !hasActiveChild(authority, studentID) {
		return parents.PaymentApproval{}, ErrForbidden
	}
	if status != "pending" || parentStatus != "pending" {
		return parents.PaymentApproval{}, ErrConflict
	}
	return s.approvals.DecideApproval(ctx, requestID, actor.ID, decision, expectedRevision)
}

func (s *Service) LinkStudentFailClosed(ctx context.Context, actor identity.User) error {
	if _, err := s.authorityFor(ctx, actor); err != nil {
		return err
	}
	return ErrSelfLinkRequiresVerification
}

func (s *Service) UnlinkStudent(ctx context.Context, actor identity.User, studentID, confirmName string) (parents.UnlinkStudentResult, error) {
	authority, err := s.authorityFor(ctx, actor)
	if err != nil {
		return parents.UnlinkStudentResult{}, err
	}
	studentID = strings.TrimSpace(studentID)
	if studentID == "" {
		return parents.UnlinkStudentResult{}, ErrInvalidInput
	}
	if !hasActiveChild(authority, studentID) {
		return parents.UnlinkStudentResult{}, ErrForbidden
	}
	// Explicit confirmation: the parent must type the child's exact name.
	// Checked server-side against the directory profile so a stray click or
	// a forged request without the name can never revoke the link.
	if s.students == nil {
		return parents.UnlinkStudentResult{}, errors.New("parent student directory is not configured")
	}
	profiles, err := s.students.ParentStudentProfiles(ctx, []string{studentID})
	if err != nil || len(profiles) == 0 {
		return parents.UnlinkStudentResult{}, ErrNotFound
	}
	if strings.TrimSpace(confirmName) == "" || strings.TrimSpace(confirmName) != strings.TrimSpace(profiles[0].Name) {
		return parents.UnlinkStudentResult{}, ErrConfirmationMismatch
	}
	if s.links == nil {
		return parents.UnlinkStudentResult{}, errors.New("parent link store is not configured")
	}
	undoUntil := s.now().UTC().Add(UnlinkUndoWindow)
	unlinkedAt, err := s.links.RevokeStudentLink(ctx, actor.ID, studentID, undoUntil)
	if err != nil {
		return parents.UnlinkStudentResult{}, ErrNotFound
	}
	return parents.UnlinkStudentResult{
		StudentID:  studentID,
		Message:    "تم إلغاء ربط الطالب. يمكنك التراجع خلال 7 أيام.",
		UnlinkedAt: unlinkedAt,
		UndoUntil:  undoUntil,
	}, nil
}

func (s *Service) UndoUnlinkStudent(ctx context.Context, actor identity.User, studentID string) (parents.UnlinkStudentResult, error) {
	if _, err := s.authorityFor(ctx, actor); err != nil {
		return parents.UnlinkStudentResult{}, err
	}
	studentID = strings.TrimSpace(studentID)
	if studentID == "" {
		return parents.UnlinkStudentResult{}, ErrInvalidInput
	}
	if s.links == nil {
		return parents.UnlinkStudentResult{}, errors.New("parent link store is not configured")
	}
	if err := s.links.RestoreStudentLink(ctx, actor.ID, studentID); err != nil {
		return parents.UnlinkStudentResult{}, ErrNotFound
	}
	return parents.UnlinkStudentResult{
		StudentID: studentID,
		Message:   "تمت استعادة ربط الطالب كما كان.",
	}, nil
}

func (s *Service) RecentlyUnlinked(ctx context.Context, actor identity.User) ([]parents.RecentlyUnlinkedStudent, error) {
	if _, err := s.authorityFor(ctx, actor); err != nil {
		return nil, err
	}
	if s.links == nil {
		return nil, errors.New("parent link store is not configured")
	}
	items, err := s.links.RecentlyUnlinkedStudents(ctx, actor.ID)
	if err != nil {
		return nil, err
	}
	if items == nil {
		items = []parents.RecentlyUnlinkedStudent{}
	}
	return items, nil
}
