package postgres

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

func (r *Repository) DirectorAddStudent(
	ctx context.Context,
	actorUserID string,
	schoolID string,
	write org.DirectorStudentCreate,
) (org.DirectorStudentMutationResult, error) {
	if r.studentAccounts == nil {
		return org.DirectorStudentMutationResult{}, errStudentAccountWriterUnavailable
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Serialize with ack/reissue on the existing student's user row before
	// claiming or purging idempotent operations: the same user-then-operation
	// lock order as ack and reissue. Claiming first would hold the purge's
	// expired-operation row locks while waiting for the user row in the
	// account upsert below, deadlocking against an ack/reissue that holds
	// the user row and then purges those same expired operations. A student
	// who does not exist yet has no user row ack/reissue could hold, so
	// creation proceeds to the claim as before.
	if write.OperationID != "" {
		if err := lockExistingUserByEmailTx(ctx, tx, write.Email); err != nil {
			return org.DirectorStudentMutationResult{}, err
		}
	}

	// A stable operation identity makes an uncertain retry safe: the claim
	// and the account mutation commit together, so a replay either finds
	// the completed result or executes the whole intent exactly once.
	if write.OperationID != "" {
		stored, claimErr := claimStudentOperation(
			ctx, tx, studentAddOperationScope, actorUserID, write.OperationID,
			studentAddFingerprint(actorUserID, schoolID, write),
		)
		if claimErr != nil {
			return org.DirectorStudentMutationResult{}, claimErr
		}
		if stored != nil {
			if write.PasswordMode == org.PasswordModeProvided && stored.Created {
				var passwordHash string
				if err := tx.QueryRow(ctx, `SELECT password_hash FROM users WHERE id = $1::uuid`, stored.StudentID).Scan(&passwordHash); err != nil {
					return org.DirectorStudentMutationResult{}, err
				}
				if !security.VerifyPassword(passwordHash, write.Password) {
					return org.DirectorStudentMutationResult{}, org.ErrConflict
				}
			}
			credentialState, err := replayCredentialStateTx(ctx, tx, schoolID, stored.StudentID, stored.CredentialState)
			if err != nil {
				return org.DirectorStudentMutationResult{}, err
			}
			if err := tx.Commit(ctx); err != nil {
				return org.DirectorStudentMutationResult{}, err
			}
			return org.DirectorStudentMutationResult{
				Student:         stored.student(),
				Created:         stored.Created,
				Replayed:        true,
				CredentialState: credentialState,
			}, nil
		}
	}

	var grantID string
	var grantLimit int
	if write.DelegatedSupervisor {
		grantID, grantLimit, err = lockSupervisorEnrollmentTx(ctx, tx, schoolID, actorUserID, write.ClassID)
		if err != nil {
			return org.DirectorStudentMutationResult{}, err
		}
	}
	className, err := activeClassNameTx(ctx, tx, schoolID, write.ClassID)
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	account, created, err := r.studentAccounts.UpsertSchoolStudentTx(
		ctx,
		tx,
		write.Name,
		write.Email,
		write.Password,
	)
	if errors.Is(err, identity.ErrConflict) {
		return org.DirectorStudentMutationResult{}, org.ErrConflict
	}
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	var outside bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM school_memberships sm
			WHERE sm.user_id = $1::uuid
			  AND sm.role = 'student'
			  AND sm.status = 'active'
			  AND sm.school_id <> $2::uuid
		)
	`, account.UserID, schoolID).Scan(&outside); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	if outside {
		return org.DirectorStudentMutationResult{}, org.ErrConflict
	}
	// The director's ADD permission grants new membership, not transfer or
	// reactivation of an existing account. Platform administrators retain the
	// distinct explicit administrative workflow, including cross-school transfer.
	if !created {
		var platformAdmin, otherClass, inactiveMembership bool
		if err := tx.QueryRow(ctx, `
			SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=$1::uuid AND role='admin'),
				EXISTS(SELECT 1 FROM class_memberships cm JOIN classes c ON c.id=cm.class_id
					WHERE cm.user_id=$2::uuid AND c.school_id=$3::uuid AND c.status='active'
					AND cm.status='active' AND cm.class_id<>$4::uuid),
				EXISTS(SELECT 1 FROM school_memberships sm
					WHERE sm.user_id=$2::uuid AND sm.school_id=$3::uuid
					AND sm.role='student' AND sm.status<>'active')
		`, actorUserID, account.UserID, schoolID, write.ClassID).Scan(&platformAdmin, &otherClass, &inactiveMembership); err != nil {
			return org.DirectorStudentMutationResult{}, err
		}
		if (write.DelegatedSupervisor || !platformAdmin) && (!account.Active || otherClass || inactiveMembership) {
			return org.DirectorStudentMutationResult{}, org.ErrConflict
		}
	}
	var claimQuota bool
	if write.DelegatedSupervisor {
		claimQuota, err = claimSupervisorEnrollmentTx(ctx, tx, schoolID, account.UserID, grantID, grantLimit)
		if err != nil {
			return org.DirectorStudentMutationResult{}, err
		}
	}
	if err := enforceSchoolCapacityTx(ctx, tx, schoolID, "student", account.UserID); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	if !account.Active {
		account, err = r.studentAccounts.SetSchoolStudentActiveTx(ctx, tx, account.UserID, true)
		if err != nil {
			return org.DirectorStudentMutationResult{}, err
		}
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO school_memberships (school_id, user_id, role, status)
		VALUES ($1::uuid, $2::uuid, 'student', 'active')
		ON CONFLICT (school_id, user_id, role)
		DO UPDATE SET status = 'active', updated_at = now()
	`, schoolID, account.UserID); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	if err := replaceStudentClassTx(ctx, tx, schoolID, account.UserID, write.ClassID); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	if claimQuota {
		if _, err = tx.Exec(ctx, `INSERT INTO school_supervisor_enrollment_usage(membership_id,student_id) VALUES($1::uuid,$2::uuid)`, grantID, account.UserID); err != nil {
			return org.DirectorStudentMutationResult{}, err
		}
	}
	credentialState := org.CredentialExistingAccount
	if created && write.PasswordMode == org.PasswordModeGenerated {
		credentialState = org.CredentialGeneratedIssued
	} else if created {
		credentialState = org.CredentialProvided
	} else if write.PasswordMode == org.PasswordModeGenerated {
		// Linking a pre-existing account must not invent a credential. Only
		// an account whose generated password is still unacknowledged is
		// reported undelivered, so the client reissues instead of assuming
		// the roster password (or a fresh guess) works.
		origin, originErr := currentGeneratedCredentialState(ctx, tx, schoolID, account.UserID)
		if originErr != nil {
			return org.DirectorStudentMutationResult{}, originErr
		}
		switch origin {
		case org.CredentialGeneratedIssued:
			credentialState = org.CredentialGeneratedUndelivered
		case org.CredentialGeneratedDelivered:
			credentialState = org.CredentialGeneratedDelivered
		}
		// existing_account (student changed the password) and "" (never
		// generated here) both stay existing_account: no rotation.
	}

	if credentialState == org.CredentialGeneratedIssued {
		// Durable minimal origin record: survives operation expiry so ack
		// and the delivered/student-changed rotation bans keep working.
		var passwordChangedAt *time.Time
		if err := tx.QueryRow(ctx, `SELECT password_changed_at FROM users WHERE id = $1::uuid`,
			account.UserID).Scan(&passwordChangedAt); err != nil {
			return org.DirectorStudentMutationResult{}, err
		}
		if err := recordGeneratedCredentialIssuedTx(ctx, tx, schoolID, account.UserID, write.OperationID, passwordChangedAt); err != nil {
			return org.DirectorStudentMutationResult{}, err
		}
	}

	action := "schools.director.student.add"
	if write.DelegatedSupervisor {
		action = "schools.supervisor.student.add"
	}
	metadata := map[string]any{
		"schoolId": schoolID,
		"classId":  write.ClassID,
		"created":  created,
	}
	if write.OperationID != "" {
		metadata["operationId"] = write.OperationID
		metadata["passwordMode"] = write.PasswordMode
		metadata["credentialState"] = credentialState
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       action,
		ResourceType: "student",
		ResourceID:   account.UserID,
		Metadata:     metadata,
	}); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	student := directorStudentFromAccount(account, write.ClassID, className)
	if write.OperationID != "" {
		storedCredentialState := credentialState
		if storedCredentialState == org.CredentialGeneratedUndelivered {
			// Persist the origin state, not this response's view of it, so
			// the next lookup still sees an unacknowledged password.
			storedCredentialState = org.CredentialGeneratedIssued
		}
		if err := completeStudentOperation(ctx, tx, studentAddOperationScope, actorUserID, write.OperationID, studentOperationResult{
			StudentID: student.StudentID, Name: student.Name, Email: student.Email,
			Phone: student.Phone, IsActive: student.Active, ClassID: student.ClassID,
			ClassName: student.ClassName, SchoolID: schoolID, Created: created,
			PasswordMode: write.PasswordMode, CredentialState: storedCredentialState,
		}); err != nil {
			return org.DirectorStudentMutationResult{}, err
		}
	}

	result := org.DirectorStudentMutationResult{
		Student:         student,
		Created:         created,
		CredentialState: credentialState,
	}
	if credentialState == org.CredentialGeneratedIssued {
		// The one and only disclosure of the generated password.
		result.GeneratedPassword = write.Password
	}
	if err := tx.Commit(ctx); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	return result, nil
}

func (r *Repository) DirectorMoveStudent(
	ctx context.Context,
	actorUserID string,
	schoolID string,
	studentID string,
	classID string,
) (org.DirectorStudentMutationResult, error) {
	if r.studentAccounts == nil {
		return org.DirectorStudentMutationResult{}, errStudentAccountWriterUnavailable
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := requireStudentMembershipTx(ctx, tx, schoolID, studentID); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	className, err := activeClassNameTx(ctx, tx, schoolID, classID)
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	// Serialize moves before checking idempotency. Concurrent director sessions
	// must observe the committed class membership of the preceding move.
	if err := lockStudentClassMembershipTx(ctx, tx, studentID); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	var already bool
	if err := tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1
			FROM class_memberships cm
			WHERE cm.class_id = $1::uuid
			  AND cm.user_id = $2::uuid
			  AND cm.status = 'active'
		)
	`, classID, studentID).Scan(&already); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	if err := replaceStudentClassTx(ctx, tx, schoolID, studentID, classID); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	account, err := r.studentAccounts.SchoolStudentAccountTx(ctx, tx, studentID)
	if errors.Is(err, identity.ErrNotFound) {
		return org.DirectorStudentMutationResult{}, org.ErrNotFound
	}
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "schools.director.student.move_class",
		ResourceType: "student",
		ResourceID:   studentID,
		Metadata: map[string]any{
			"schoolId":   schoolID,
			"classId":    classID,
			"idempotent": already,
		},
	}); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	result := org.DirectorStudentMutationResult{
		Student:    directorStudentFromAccount(account, classID, className),
		Idempotent: already,
	}
	if err := tx.Commit(ctx); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	return result, nil
}

func (r *Repository) DirectorUpdateStudentBasic(
	ctx context.Context,
	actorUserID string,
	schoolID string,
	studentID string,
	patch org.DirectorStudentBasicPatch,
) (org.DirectorStudentMutationResult, error) {
	if r.studentAccounts == nil {
		return org.DirectorStudentMutationResult{}, errStudentAccountWriterUnavailable
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := requireStudentMembershipTx(ctx, tx, schoolID, studentID); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	account, err := r.studentAccounts.UpdateSchoolStudentBasicTx(
		ctx,
		tx,
		studentID,
		patch.Name,
		patch.Phone,
	)
	if errors.Is(err, identity.ErrConflict) {
		return org.DirectorStudentMutationResult{}, org.ErrConflict
	}
	if errors.Is(err, identity.ErrNotFound) {
		return org.DirectorStudentMutationResult{}, org.ErrNotFound
	}
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	classID, className, err := currentStudentClassTx(ctx, tx, schoolID, studentID)
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "schools.director.student.update_basic",
		ResourceType: "student",
		ResourceID:   studentID,
		Metadata: map[string]any{
			"schoolId": schoolID,
			"name":     patch.Name != nil,
			"phone":    patch.Phone != nil,
		},
	}); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	result := org.DirectorStudentMutationResult{
		Student: directorStudentFromAccount(account, classID, className),
	}
	if err := tx.Commit(ctx); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	return result, nil
}

func (r *Repository) DirectorSetStudentActive(
	ctx context.Context,
	actorUserID string,
	schoolID string,
	studentID string,
	active bool,
) (org.DirectorStudentMutationResult, error) {
	if r.studentAccounts == nil {
		return org.DirectorStudentMutationResult{}, errStudentAccountWriterUnavailable
	}

	tx, err := r.db.Begin(ctx)
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	if err := requireStudentMembershipTx(ctx, tx, schoolID, studentID); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	if active {
		if err := enforceSchoolCapacityTx(ctx, tx, schoolID, "student", studentID); err != nil {
			return org.DirectorStudentMutationResult{}, err
		}
	}

	// A delegated school director manages school enrollment only. Identity
	// remains independent, including any personal purchase or prior history.
	// Only the platform administrator can change global account status.
	var platformAdmin bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=$1::uuid AND role='admin')`, actorUserID).Scan(&platformAdmin); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	var account identity.SchoolStudentAccount
	if platformAdmin {
		account, err = r.studentAccounts.SetSchoolStudentActiveTx(ctx, tx, studentID, active)
	} else {
		account, err = r.studentAccounts.SchoolStudentAccountTx(ctx, tx, studentID)
		if err == nil && active && !account.Active {
			return org.DirectorStudentMutationResult{}, org.ErrConflict
		}
	}
	if errors.Is(err, identity.ErrNotFound) {
		return org.DirectorStudentMutationResult{}, org.ErrNotFound
	}
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	membershipStatus := "suspended"
	if active {
		membershipStatus = "active"
	}
	if _, err := tx.Exec(ctx, `
		UPDATE school_memberships
		SET status = $3, updated_at = now()
		WHERE school_id = $1::uuid
		  AND user_id = $2::uuid
		  AND role = 'student'
	`, schoolID, studentID, membershipStatus); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	classID, className, err := currentStudentClassTx(ctx, tx, schoolID, studentID)
	if err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	action := "schools.director.student.deactivate"
	if active {
		action = "schools.director.student.reactivate"
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       action,
		ResourceType: "student",
		ResourceID:   studentID,
		Metadata: map[string]any{
			"schoolId": schoolID,
		},
	}); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}

	result := org.DirectorStudentMutationResult{
		Student: directorStudentFromAccount(account, classID, className),
	}
	result.Student.Active = account.Active && active
	if err := tx.Commit(ctx); err != nil {
		return org.DirectorStudentMutationResult{}, err
	}
	return result, nil
}

func requireStudentMembershipTx(
	ctx context.Context,
	tx pgx.Tx,
	schoolID string,
	studentID string,
) error {
	// Archive and school moves must not race a roster mutation. Lock school
	// before the stable account row; student onboarding locks the same account.
	var lockedSchool string
	err := tx.QueryRow(ctx, `SELECT id::text FROM schools WHERE id=$1::uuid AND status='active' FOR SHARE`, schoolID).Scan(&lockedSchool)
	if errors.Is(err, pgx.ErrNoRows) {
		return org.ErrForbidden
	}
	if err != nil {
		return err
	}
	if err := lockStudentClassMembershipTx(ctx, tx, studentID); err != nil {
		return err
	}

	var exists bool
	if err := tx.QueryRow(ctx, `
   SELECT EXISTS (
     SELECT 1 FROM school_memberships sm
     WHERE sm.school_id=$1::uuid AND sm.user_id=$2::uuid
       AND sm.role='student' AND sm.status IN ('active','suspended')
   )
 `, schoolID, studentID).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return org.ErrNotFound
	}

	// A previous suspended membership is retained for history, not authority
	// to mutate an account currently enrolled in a different school.
	var outside bool
	if err := tx.QueryRow(ctx, `
   SELECT EXISTS (
     SELECT 1 FROM school_memberships sm
     WHERE sm.school_id<>$1::uuid AND sm.user_id=$2::uuid
       AND sm.role='student' AND sm.status='active'
   )
 `, schoolID, studentID).Scan(&outside); err != nil {
		return err
	}
	if outside {
		return org.ErrConflict
	}
	return nil
}

func activeClassNameTx(
	ctx context.Context,
	tx pgx.Tx,
	schoolID string,
	classID string,
) (string, error) {
	var name string
	err := tx.QueryRow(ctx, `
		SELECT c.name
		FROM classes c
		JOIN schools s ON s.id = c.school_id
		WHERE c.id = $2::uuid
		  AND c.school_id = $1::uuid
		  AND c.status = 'active'
		  AND s.status = 'active'
	`, schoolID, classID).Scan(&name)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", org.ErrNotFound
	}
	return name, err
}

// lockExistingUserByEmailTx locks the user row for an email when the
// account already exists, using the same case-insensitive email identity
// as the account upsert. No row is not an error: the account will be
// created later in the transaction.
func lockExistingUserByEmailTx(ctx context.Context, tx pgx.Tx, email string) error {
	var lockedID string
	err := tx.QueryRow(ctx, `
		SELECT id::text FROM users
		WHERE lower(email) = lower($1)
		FOR UPDATE
	`, strings.TrimSpace(email)).Scan(&lockedID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	return err
}

func lockStudentClassMembershipTx(ctx context.Context, tx pgx.Tx, studentID string) error {
	var lockedID string
	err := tx.QueryRow(ctx, `SELECT id::text FROM users WHERE id = $1::uuid FOR UPDATE`, studentID).Scan(&lockedID)
	if errors.Is(err, pgx.ErrNoRows) {
		return org.ErrNotFound
	}
	return err
}

func replaceStudentClassTx(
	ctx context.Context,
	tx pgx.Tx,
	schoolID string,
	studentID string,
	classID string,
) error {
	// Lock the stable student row before reading/updating class memberships.
	// Locking only existing memberships cannot protect a concurrent INSERT.
	if err := lockStudentClassMembershipTx(ctx, tx, studentID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE class_memberships cm
		SET status = 'inactive',
		    left_at = COALESCE(cm.left_at, now())
		FROM classes c
		WHERE cm.class_id = c.id
		  AND c.school_id = $1::uuid
		  AND cm.user_id = $2::uuid
		  AND cm.status = 'active'
		  AND cm.class_id <> $3::uuid
	`, schoolID, studentID, classID); err != nil {
		return err
	}

	tag, err := tx.Exec(ctx, `
		INSERT INTO class_memberships (
			class_id, user_id, status, joined_at, left_at
		)
		SELECT c.id, $2::uuid, 'active', now(), NULL
		FROM classes c
		WHERE c.id = $3::uuid
		  AND c.school_id = $1::uuid
		  AND c.status = 'active'
		ON CONFLICT (class_id, user_id)
		DO UPDATE SET
			status = 'active',
			joined_at = now(),
			left_at = NULL
	`, schoolID, studentID, classID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return org.ErrNotFound
	}
	return nil
}

func currentStudentClassTx(
	ctx context.Context,
	tx pgx.Tx,
	schoolID string,
	studentID string,
) (string, string, error) {
	var classID string
	var className string
	err := tx.QueryRow(ctx, `
		SELECT c.id::text, c.name
		FROM class_memberships cm
		JOIN classes c ON c.id = cm.class_id
		WHERE cm.user_id = $2::uuid
		  AND cm.status = 'active'
		  AND c.school_id = $1::uuid
		  AND c.status = 'active'
		ORDER BY cm.joined_at DESC
		LIMIT 1
	`, schoolID, studentID).Scan(&classID, &className)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", "", nil
	}
	return classID, className, err
}

func directorStudentFromAccount(
	account identity.SchoolStudentAccount,
	classID string,
	className string,
) org.DirectorStudent {
	return org.DirectorStudent{
		StudentID: account.UserID,
		Name:      account.Name,
		Email:     account.Email,
		Phone:     account.Phone,
		Active:    account.Active,
		ClassID:   classID,
		ClassName: className,
	}
}
