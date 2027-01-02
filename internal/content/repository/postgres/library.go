package postgres

import (
	"context"
	"fmt"

	"github.com/jackc/pgx/v5"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

func (r *Repository) CreateLibraryItem(ctx context.Context, actorUserID string, write content.LibraryWrite) (content.LibraryItem, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return content.LibraryItem{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := r.validateContentRefsTx(ctx, tx, write.PathID, write.SubjectID, write.SkillIDs, []string{write.PrimaryAssetID}); err != nil {
		return content.LibraryItem{}, err
	}
	if err := validateOwnerTx(ctx, tx, write.PathID, write.SubjectID, write.OwnerType, write.OwnerUserID, write.OwnerSchoolID, write.AssignedTeacherID); err != nil {
		return content.LibraryItem{}, err
	}
	var id string
	err = tx.QueryRow(ctx, `
		INSERT INTO library_items (
			path_id,subject_id,title,description,item_type,external_url,owner_type,owner_user_id,owner_school_id,
			created_by,assigned_teacher_id,revenue_share_percentage,is_visible,is_locked
		) VALUES ($1::uuid,$2::uuid,$3,$4,$5,NULLIF($6,''),$7,NULLIF($8,'')::uuid,NULLIF($9,'')::uuid,
			$10::uuid,NULLIF($11,'')::uuid,$12,$13,$14)
		RETURNING id::text
	`, write.PathID, write.SubjectID, write.Title, write.Description, string(write.ItemType), write.ExternalURL,
		string(write.OwnerType), write.OwnerUserID, write.OwnerSchoolID, actorUserID, write.AssignedTeacherID,
		write.RevenueSharePercentage, write.IsVisible, write.IsLocked).Scan(&id)
	if err != nil {
		return content.LibraryItem{}, mapError(err)
	}
	if err := replaceLibraryLinksTx(ctx, tx, id, write.SkillIDs, write.PrimaryAssetID); err != nil {
		return content.LibraryItem{}, err
	}
	if write.CollectionIDsSet {
		if err := replaceLibraryCollectionsTx(ctx, tx, id, write.PathID, write.SubjectID, write.CollectionIDs); err != nil {
			return content.LibraryItem{}, err
		}
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{ActorUserID: actorUserID, Action: "content.library.create", ResourceType: "library_item", ResourceID: id}); err != nil {
		return content.LibraryItem{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return content.LibraryItem{}, err
	}
	return r.GetLibraryItem(ctx, id)
}

func (r *Repository) UpdateLibraryItem(ctx context.Context, actorUserID, itemID string, expectedRevision int, write content.LibraryWrite) (content.LibraryItem, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return content.LibraryItem{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := r.validateContentRefsTx(ctx, tx, write.PathID, write.SubjectID, write.SkillIDs, []string{write.PrimaryAssetID}); err != nil {
		return content.LibraryItem{}, err
	}
	if err := validateOwnerTx(ctx, tx, write.PathID, write.SubjectID, write.OwnerType, write.OwnerUserID, write.OwnerSchoolID, write.AssignedTeacherID); err != nil {
		return content.LibraryItem{}, err
	}
	var id string
	err = tx.QueryRow(ctx, `
		UPDATE library_items SET path_id=$3::uuid,subject_id=$4::uuid,title=$5,description=$6,item_type=$7,external_url=NULLIF($8,''),
			owner_type=$9,owner_user_id=NULLIF($10,'')::uuid,owner_school_id=NULLIF($11,'')::uuid,assigned_teacher_id=NULLIF($12,'')::uuid,
			revenue_share_percentage=$13,is_visible=$14,is_locked=$15,revision=revision+1,updated_at=now()
		WHERE id=$1::uuid AND revision=$2 AND workflow_status NOT IN ('approved','archived')
		RETURNING id::text
	`, itemID, expectedRevision, write.PathID, write.SubjectID, write.Title, write.Description, string(write.ItemType), write.ExternalURL,
		string(write.OwnerType), write.OwnerUserID, write.OwnerSchoolID, write.AssignedTeacherID, write.RevenueSharePercentage,
		write.IsVisible, write.IsLocked).Scan(&id)
	if err != nil {
		return content.LibraryItem{}, mapUpdateError(ctx, tx, "library_items", itemID, expectedRevision, err)
	}
	if err := replaceLibraryLinksTx(ctx, tx, id, write.SkillIDs, write.PrimaryAssetID); err != nil {
		return content.LibraryItem{}, err
	}
	if write.CollectionIDsSet {
		if err := replaceLibraryCollectionsTx(ctx, tx, id, write.PathID, write.SubjectID, write.CollectionIDs); err != nil {
			return content.LibraryItem{}, err
		}
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{ActorUserID: actorUserID, Action: "content.library.update", ResourceType: "library_item", ResourceID: id}); err != nil {
		return content.LibraryItem{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return content.LibraryItem{}, err
	}
	return r.GetLibraryItem(ctx, id)
}

func (r *Repository) SetLibraryWorkflow(ctx context.Context, actorUserID, itemID string, expectedRevision int, status content.WorkflowStatus, reviewerNotes string) (content.LibraryItem, error) {
	if err := r.setWorkflow(ctx, actorUserID, "library_items", "library_item", itemID, expectedRevision, status, reviewerNotes); err != nil {
		return content.LibraryItem{}, err
	}
	return r.GetLibraryItem(ctx, itemID)
}

func (r *Repository) GetLibraryItem(ctx context.Context, itemID string) (content.LibraryItem, error) {
	var row content.LibraryItem
	var ownerUserID, ownerSchoolID, createdBy, assignedTeacherID, approvedBy, externalURL string
	err := r.db.QueryRow(ctx, `
		SELECT id::text,path_id::text,subject_id::text,title,description,item_type,COALESCE(external_url,''),owner_type,
			COALESCE(owner_user_id::text,''),COALESCE(owner_school_id::text,''),COALESCE(created_by::text,''),
			COALESCE(assigned_teacher_id::text,''),workflow_status,COALESCE(approved_by::text,''),approved_at,reviewer_notes,
			revenue_share_percentage,is_visible,is_locked,revision,created_at,updated_at
		FROM library_items WHERE id=$1::uuid
	`, itemID).Scan(&row.ID, &row.PathID, &row.SubjectID, &row.Title, &row.Description, &row.ItemType, &externalURL,
		&row.OwnerType, &ownerUserID, &ownerSchoolID, &createdBy, &assignedTeacherID, &row.WorkflowStatus, &approvedBy,
		&row.ApprovedAt, &row.ReviewerNotes, &row.RevenueSharePercentage, &row.IsVisible, &row.IsLocked,
		&row.Revision, &row.CreatedAt, &row.UpdatedAt)
	if err != nil {
		return content.LibraryItem{}, mapError(err)
	}
	row.ExternalURL, row.OwnerUserID, row.OwnerSchoolID = externalURL, ownerUserID, ownerSchoolID
	row.CreatedBy, row.AssignedTeacherID, row.ApprovedBy = createdBy, assignedTeacherID, approvedBy
	row.SkillIDs, err = r.loadIDs(ctx, `SELECT skill_id::text FROM library_skill_links WHERE library_item_id=$1::uuid ORDER BY skill_id`, itemID)
	if err != nil {
		return content.LibraryItem{}, err
	}
	row.CollectionIDs, err = r.loadIDs(ctx, `SELECT collection_id::text FROM library_collection_members WHERE library_item_id=$1::uuid ORDER BY sort_order,collection_id`, itemID)
	if err != nil {
		return content.LibraryItem{}, err
	}
	if err := r.db.QueryRow(ctx, `
		SELECT COALESCE((
			SELECT asset_id::text
			FROM library_item_assets
			WHERE library_item_id=$1::uuid AND purpose='primary'
			ORDER BY sort_order,asset_id
			LIMIT 1
		),'')
	`, itemID).Scan(&row.PrimaryAssetID); err != nil {
		return content.LibraryItem{}, err
	}
	return row, nil
}

func (r *Repository) ListLibraryItems(ctx context.Context, query content.ListQuery) (content.LibraryPage, error) {
	where, args := buildListWhere(query, "li")
	joinClause := ""
	orderBy := "ORDER BY li.updated_at DESC,li.id DESC"
	if query.CollectionID != "" {
		args = append(args, query.CollectionID)
		joinClause = fmt.Sprintf("JOIN library_collection_members lcm_sort ON lcm_sort.library_item_id=li.id AND lcm_sort.collection_id=$%d::uuid", len(args))
		orderBy = "ORDER BY lcm_sort.sort_order ASC, li.updated_at DESC, li.id DESC"
	}
	args = append(args, query.Limit+1, (query.Page-1)*query.Limit)
	rows, err := r.db.Query(ctx, `
		SELECT li.id::text,li.path_id::text,li.subject_id::text,li.title,li.item_type,
			li.owner_type,COALESCE(li.owner_user_id::text,''),COALESCE(li.owner_school_id::text,''),
			COALESCE(li.assigned_teacher_id::text,''),li.workflow_status,li.is_visible,li.is_locked,li.revision,li.updated_at
		FROM library_items li `+joinClause+` WHERE `+where+`
		`+orderBy+`
		LIMIT $`+fmt.Sprint(len(args)-1)+` OFFSET $`+fmt.Sprint(len(args)), args...)
	if err != nil {
		return content.LibraryPage{}, err
	}
	defer rows.Close()
	items := make([]content.LibraryItem, 0, query.Limit+1)
	for rows.Next() {
		var row content.LibraryItem
		if err := rows.Scan(&row.ID, &row.PathID, &row.SubjectID, &row.Title, &row.ItemType,
			&row.OwnerType, &row.OwnerUserID, &row.OwnerSchoolID, &row.AssignedTeacherID,
			&row.WorkflowStatus, &row.IsVisible, &row.IsLocked, &row.Revision, &row.UpdatedAt); err != nil {
			return content.LibraryPage{}, err
		}
		items = append(items, row)
	}
	if err := rows.Err(); err != nil {
		return content.LibraryPage{}, err
	}
	hasMore := len(items) > query.Limit
	if hasMore {
		items = items[:query.Limit]
	}
	return content.LibraryPage{Items: items, Page: query.Page, Limit: query.Limit, HasMore: hasMore}, nil
}

func uniqueNonEmptyStrings(values []string) []string {
	seen := make(map[string]struct{}, len(values))
	out := make([]string, 0, len(values))
	for _, value := range values {
		if value == "" {
			continue
		}
		if _, ok := seen[value]; ok {
			continue
		}
		seen[value] = struct{}{}
		out = append(out, value)
	}
	return out
}

func replaceLibraryCollectionsTx(ctx context.Context, tx pgx.Tx, libraryItemID, pathID, subjectID string, collectionIDs []string) error {
	uniqueIDs := uniqueNonEmptyStrings(collectionIDs)
	if len(uniqueIDs) == 0 {
		_, err := tx.Exec(ctx, `DELETE FROM library_collection_members WHERE library_item_id=$1::uuid`, libraryItemID)
		return err
	}
	var matched int
	if err := tx.QueryRow(ctx, `
		SELECT COUNT(DISTINCT c.id)
		FROM unnest($1::text[]) AS u(cid)
		JOIN question_collections c ON c.id = CASE WHEN u.cid ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN u.cid::uuid END AND c.path_id = $2::uuid AND c.subject_id = $3::uuid AND NOT c.is_archived
	`, uniqueIDs, pathID, subjectID).Scan(&matched); err != nil {
		return mapError(err)
	}
	if matched != len(uniqueIDs) {
		return content.ErrConflict
	}
	if _, err := tx.Exec(ctx, `
		DELETE FROM library_collection_members
		WHERE library_item_id=$1::uuid AND NOT (collection_id = ANY(SELECT CASE WHEN x ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN x::uuid END FROM unnest($2::text[]) AS x))
	`, libraryItemID, uniqueIDs); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO library_collection_members (collection_id, library_item_id, path_id, subject_id, sort_order)
		SELECT c.id, $1::uuid, c.path_id, c.subject_id,
		       COALESCE((SELECT MAX(m.sort_order) + 1 FROM library_collection_members m WHERE m.collection_id = c.id), 0)
		FROM unnest($4::text[]) AS u(cid)
		JOIN question_collections c ON c.id = CASE WHEN u.cid ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN u.cid::uuid END AND c.path_id = $2::uuid AND c.subject_id = $3::uuid AND NOT c.is_archived
		ON CONFLICT (collection_id, library_item_id) DO NOTHING
	`, libraryItemID, pathID, subjectID, uniqueIDs); err != nil {
		return mapError(err)
	}
	return nil
}

func (r *Repository) ReorderLibraryCollectionItems(ctx context.Context, actorUserID, collectionID string, orders []content.CollectionItemOrder) error {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var pathID, subjectID string
	if err := tx.QueryRow(ctx, `SELECT path_id::text,subject_id::text FROM question_collections WHERE id=$1::uuid FOR SHARE`, collectionID).Scan(&pathID, &subjectID); err != nil {
		return mapError(err)
	}
	if len(orders) > 0 {
		itemIDs := make([]string, 0, len(orders))
		sortOrders := make([]int32, 0, len(orders))
		seen := make(map[string]struct{}, len(orders))
		for _, entry := range orders {
			if entry.ItemID == "" || entry.SortOrder < 0 {
				return content.ErrConflict
			}
			if _, dup := seen[entry.ItemID]; dup {
				return content.ErrConflict
			}
			seen[entry.ItemID] = struct{}{}
			itemIDs = append(itemIDs, entry.ItemID)
			sortOrders = append(sortOrders, int32(entry.SortOrder))
		}
		res, err := tx.Exec(ctx, `
			UPDATE library_collection_members lcm
			SET sort_order = u.sort_order
			FROM unnest($2::text[], $3::int4[]) AS u(item_id, sort_order)
			WHERE lcm.collection_id = $1::uuid AND lcm.library_item_id = CASE WHEN u.item_id ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN u.item_id::uuid END
		`, collectionID, itemIDs, sortOrders)
		if err != nil {
			return mapError(err)
		}
		if res.RowsAffected() != int64(len(orders)) {
			return content.ErrConflict
		}
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "content.library.collection.reorder",
		ResourceType: "question_collection",
		ResourceID:   collectionID,
		Metadata:     map[string]any{"count": len(orders)},
	}); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (r *Repository) ChangeLibraryCollectionMembers(ctx context.Context, actorUserID, collectionID string, itemIDs []string, add bool) (int, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var pathID, subjectID string
	if err := tx.QueryRow(ctx, `SELECT path_id::text,subject_id::text FROM question_collections WHERE id=$1::uuid FOR SHARE`, collectionID).Scan(&pathID, &subjectID); err != nil {
		return 0, mapError(err)
	}
	uniqueIDs := uniqueNonEmptyStrings(itemIDs)
	var updated int64
	if len(uniqueIDs) > 0 {
		if add {
			var matched int
			if err := tx.QueryRow(ctx, `
				SELECT COUNT(DISTINCT li.id)
				FROM unnest($1::text[]) AS u(iid)
				JOIN library_items li ON li.id = CASE WHEN u.iid ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN u.iid::uuid END AND li.path_id = $2::uuid AND li.subject_id = $3::uuid
			`, uniqueIDs, pathID, subjectID).Scan(&matched); err != nil {
				return 0, mapError(err)
			}
			if matched != len(uniqueIDs) {
				return 0, content.ErrConflict
			}
			res, err := tx.Exec(ctx, `
				INSERT INTO library_collection_members (collection_id, library_item_id, path_id, subject_id, sort_order)
				SELECT $1::uuid, li.id, $2::uuid, $3::uuid,
				       COALESCE((SELECT MAX(m.sort_order) + 1 FROM library_collection_members m WHERE m.collection_id = $1::uuid), 0) + (u.ord - 1)::integer
				FROM unnest($4::text[]) WITH ORDINALITY AS u(iid, ord)
				JOIN library_items li ON li.id = CASE WHEN u.iid ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN u.iid::uuid END AND li.path_id = $2::uuid AND li.subject_id = $3::uuid
				ON CONFLICT (collection_id, library_item_id) DO NOTHING
			`, collectionID, pathID, subjectID, uniqueIDs)
			if err != nil {
				return 0, mapError(err)
			}
			updated = res.RowsAffected()
		} else {
			res, err := tx.Exec(ctx, `
				DELETE FROM library_collection_members
				WHERE collection_id=$1::uuid AND library_item_id = ANY(SELECT CASE WHEN x ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' THEN x::uuid END FROM unnest($2::text[]) AS x)
			`, collectionID, uniqueIDs)
			if err != nil {
				return 0, mapError(err)
			}
			updated = res.RowsAffected()
		}
	}
	action := "content.library.collection.members_remove"
	if add {
		action = "content.library.collection.members_add"
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       action,
		ResourceType: "question_collection",
		ResourceID:   collectionID,
		Metadata:     map[string]any{"count": updated},
	}); err != nil {
		return 0, err
	}
	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}
	return int(updated), nil
}
