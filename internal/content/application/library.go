package application

import (
	"context"
	"strings"

	content "github.com/nasef6464/almeaago/internal/content/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
)

func (s *Service) CreateLibraryItem(ctx context.Context, actor identity.User, input LibraryInput) (content.LibraryItem, error) {
	write, err := normalizeLibrary(actor, input)
	if err != nil {
		return content.LibraryItem{}, err
	}
	if err := s.requireAuthorGrant(ctx, actor, write.PathID, write.SubjectID, libraryGrant); err != nil {
		return content.LibraryItem{}, err
	}
	if !actor.HasRole(identity.RoleAdmin) {
		write.RevenueSharePercentage = nil
	}
	if err := s.validateTeacherWriteScope(ctx, write.PathID, write.SubjectID, write.OwnerType, write.OwnerUserID, write.AssignedTeacherID); err != nil {
		return content.LibraryItem{}, err
	}
	return s.repo.CreateLibraryItem(ctx, actor.ID, write)
}

func (s *Service) UpdateLibraryItem(ctx context.Context, actor identity.User, itemID string, input UpdateLibraryInput) (content.LibraryItem, error) {
	itemID = strings.TrimSpace(itemID)
	if itemID == "" || input.ExpectedRevision < 1 {
		return content.LibraryItem{}, ErrInvalidInput
	}
	current, err := s.repo.GetLibraryItem(ctx, itemID)
	if err != nil {
		return content.LibraryItem{}, err
	}
	if !canEdit(actor, current.OwnerType, current.OwnerUserID, current.AssignedTeacherID) {
		return content.LibraryItem{}, ErrForbidden
	}
	if err := s.requireAuthorGrant(ctx, actor, current.PathID, current.SubjectID, libraryGrant); err != nil {
		return content.LibraryItem{}, err
	}
	if current.WorkflowStatus == content.WorkflowApproved || current.WorkflowStatus == content.WorkflowArchived {
		return content.LibraryItem{}, ErrWorkflow
	}
	write, err := normalizeLibrary(actor, input.LibraryInput)
	if err != nil {
		return content.LibraryItem{}, err
	}
	if err := s.requireAuthorGrant(ctx, actor, write.PathID, write.SubjectID, libraryGrant); err != nil {
		return content.LibraryItem{}, err
	}
	if !actor.HasRole(identity.RoleAdmin) {
		write.OwnerType, write.OwnerUserID, write.OwnerSchoolID, write.AssignedTeacherID = current.OwnerType, current.OwnerUserID, current.OwnerSchoolID, current.AssignedTeacherID
		write.RevenueSharePercentage = current.RevenueSharePercentage
	}
	if err := s.validateTeacherWriteScope(ctx, write.PathID, write.SubjectID, write.OwnerType, write.OwnerUserID, write.AssignedTeacherID); err != nil {
		return content.LibraryItem{}, err
	}
	return s.repo.UpdateLibraryItem(ctx, actor.ID, itemID, input.ExpectedRevision, write)
}

func (s *Service) SetLibraryWorkflow(ctx context.Context, actor identity.User, itemID string, input WorkflowInput) (content.LibraryItem, error) {
	result, err := s.SetLibraryWorkflowResult(ctx, actor, itemID, input)
	return result.Item, err
}

func (s *Service) SetLibraryWorkflowResult(ctx context.Context, actor identity.User, itemID string, input WorkflowInput) (LibraryWorkflowResult, error) {
	current, err := s.repo.GetLibraryItem(ctx, strings.TrimSpace(itemID))
	if err != nil {
		return LibraryWorkflowResult{}, err
	}
	if err := validateWorkflowInput(input); err != nil {
		return LibraryWorkflowResult{}, err
	}
	if err := s.requireAuthorGrant(ctx, actor, current.PathID, current.SubjectID, libraryGrant); err != nil {
		return LibraryWorkflowResult{}, err
	}
	if err := authorizeWorkflow(actor, current.OwnerType, current.OwnerUserID, current.AssignedTeacherID, current.WorkflowStatus, input.Status); err != nil {
		return LibraryWorkflowResult{}, err
	}
	if input.Status == content.WorkflowApproved && !libraryPublishable(current) {
		return LibraryWorkflowResult{}, ErrWorkflow
	}
	notes := strings.TrimSpace(input.ReviewerNotes)
	row, err := s.repo.SetLibraryWorkflow(ctx, actor.ID, current.ID, input.ExpectedRevision, input.Status, notes)
	if err != nil {
		return LibraryWorkflowResult{}, err
	}
	result := LibraryWorkflowResult{Item: row}
	if input.Status != content.WorkflowRejected {
		return result, nil
	}
	result.AuthorNotified, err = s.notifyRejectionAuthor(ctx, "library", "رُفض عنصر مكتبتك", row.ID, row.Revision, row.Title, notes, row.CreatedBy, row.OwnerUserID, row.AssignedTeacherID)
	return result, err
}

func (s *Service) StaffLibraryItem(ctx context.Context, actor identity.User, itemID string) (content.LibraryItem, error) {
	row, err := s.repo.GetLibraryItem(ctx, strings.TrimSpace(itemID))
	if err != nil {
		return content.LibraryItem{}, err
	}
	if !canEdit(actor, row.OwnerType, row.OwnerUserID, row.AssignedTeacherID) {
		return content.LibraryItem{}, ErrForbidden
	}
	if err := s.requireAuthorGrant(ctx, actor, row.PathID, row.SubjectID, libraryGrant); err != nil {
		return content.LibraryItem{}, err
	}
	return row, nil
}

func (s *Service) ListLibraryItems(ctx context.Context, actor identity.User, query content.ListQuery) (content.LibraryPage, error) {
	if err := normalizeList(actor, &query); err != nil {
		return content.LibraryPage{}, err
	}
	if err := s.prepareTeacherListScope(ctx, actor, &query); err != nil {
		return content.LibraryPage{}, err
	}
	return s.repo.ListLibraryItems(ctx, query)
}

func (s *Service) ReorderLibraryCollectionItems(ctx context.Context, actor identity.User, collectionID string, orders []content.CollectionItemOrder) error {
	if !actor.HasRole(identity.RoleAdmin) || strings.TrimSpace(actor.ID) == "" {
		return ErrForbidden
	}
	collectionID = strings.TrimSpace(collectionID)
	if collectionID == "" || len(orders) == 0 || len(orders) > 200 {
		return ErrInvalidInput
	}
	seen := make(map[string]bool, len(orders))
	cleaned := make([]content.CollectionItemOrder, 0, len(orders))
	for _, o := range orders {
		id := strings.TrimSpace(o.ItemID)
		if id == "" || o.SortOrder < 0 || seen[id] {
			return ErrInvalidInput
		}
		seen[id] = true
		cleaned = append(cleaned, content.CollectionItemOrder{ItemID: id, SortOrder: o.SortOrder})
	}
	repo, ok := s.repo.(interface {
		ReorderLibraryCollectionItems(context.Context, string, string, []content.CollectionItemOrder) error
	})
	if !ok {
		return ErrInvalidInput
	}
	return repo.ReorderLibraryCollectionItems(ctx, actor.ID, collectionID, cleaned)
}

func (s *Service) ChangeLibraryCollectionMembers(ctx context.Context, actor identity.User, collectionID string, itemIDs []string, add bool) (int, error) {
	if !actor.HasRole(identity.RoleAdmin) || strings.TrimSpace(actor.ID) == "" {
		return 0, ErrForbidden
	}
	collectionID = strings.TrimSpace(collectionID)
	normalized := normalizeIDs(itemIDs)
	if collectionID == "" || len(normalized) == 0 || len(normalized) > 200 {
		return 0, ErrInvalidInput
	}
	repo, ok := s.repo.(interface {
		ChangeLibraryCollectionMembers(context.Context, string, string, []string, bool) (int, error)
	})
	if !ok {
		return 0, ErrInvalidInput
	}
	return repo.ChangeLibraryCollectionMembers(ctx, actor.ID, collectionID, normalized, add)
}

func normalizeLibrary(actor identity.User, input LibraryInput) (content.LibraryWrite, error) {
	var collectionIDs []string
	collectionIDsSet := input.CollectionIDs != nil
	if input.CollectionIDs != nil {
		collectionIDs = normalizeIDs(*input.CollectionIDs)
	}
	write := content.LibraryWrite{
		PathID: strings.TrimSpace(input.PathID), SubjectID: strings.TrimSpace(input.SubjectID),
		Title: strings.TrimSpace(input.Title), Description: strings.TrimSpace(input.Description), ItemType: input.ItemType,
		ExternalURL: strings.TrimSpace(input.ExternalURL), OwnerType: input.OwnerType, OwnerUserID: strings.TrimSpace(input.OwnerUserID),
		OwnerSchoolID: strings.TrimSpace(input.OwnerSchoolID), AssignedTeacherID: strings.TrimSpace(input.AssignedTeacherID),
		RevenueSharePercentage: input.RevenueSharePercentage, IsVisible: boolDefault(input.IsVisible, true), IsLocked: input.IsLocked,
		SkillIDs: normalizeIDs(input.SkillIDs), CollectionIDs: collectionIDs, CollectionIDsSet: collectionIDsSet, PrimaryAssetID: strings.TrimSpace(input.PrimaryAssetID),
	}
	if write.PathID == "" || write.SubjectID == "" || write.Title == "" || len(write.Title) > 240 || len(write.Description) > 12000 || len(write.ExternalURL) > 2048 || !content.ValidLibraryType(write.ItemType) || len(write.SkillIDs) == 0 || len(write.SkillIDs) > 50 || len(write.CollectionIDs) > 30 || (write.ExternalURL == "" && write.PrimaryAssetID == "") {
		return content.LibraryWrite{}, ErrInvalidInput
	}
	if write.ItemType == content.LibraryLink && write.ExternalURL == "" {
		return content.LibraryWrite{}, ErrInvalidInput
	}
	if write.RevenueSharePercentage != nil && (*write.RevenueSharePercentage < 0 || *write.RevenueSharePercentage > 100) {
		return content.LibraryWrite{}, ErrInvalidInput
	}
	if err := normalizeOwner(actor, &write.OwnerType, &write.OwnerUserID, &write.OwnerSchoolID, &write.AssignedTeacherID); err != nil {
		return content.LibraryWrite{}, err
	}
	return write, nil
}

func libraryPublishable(row content.LibraryItem) bool {
	return len(row.SkillIDs) > 0 && (strings.TrimSpace(row.ExternalURL) != "" || strings.TrimSpace(row.PrimaryAssetID) != "")
}
