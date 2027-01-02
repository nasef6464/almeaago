package postgres

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

const (
	studentAddOperationScope     = "school_student_add"
	studentReissueOperationScope = "school_student_password_reissue"
)

// studentOperationResult is what an idempotent operation persists. It never
// contains a password: only the credential state needed to resolve an
// uncertain delivery without exposing or duplicating the account.
type studentOperationResult struct {
	StudentID       string `json:"studentId"`
	Name            string `json:"name"`
	Email           string `json:"email"`
	Phone           string `json:"phone"`
	IsActive        bool   `json:"isActive"`
	ClassID         string `json:"classId"`
	ClassName       string `json:"className"`
	SchoolID        string `json:"schoolId"`
	Created         bool   `json:"created"`
	PasswordMode    string `json:"passwordMode"`
	CredentialState string `json:"credentialState"`
}

func (r studentOperationResult) student() org.DirectorStudent {
	return org.DirectorStudent{
		StudentID: r.StudentID,
		Name:      r.Name,
		Email:     r.Email,
		Phone:     r.Phone,
		Active:    r.IsActive,
		ClassID:   r.ClassID,
		ClassName: r.ClassName,
	}
}

func operationFingerprint(parts ...string) string {
	sum := sha256.Sum256([]byte(strings.Join(parts, "|")))
	return hex.EncodeToString(sum[:])
}

func studentAddFingerprint(actorUserID, schoolID string, write org.DirectorStudentCreate) string {
	// The password itself is deliberately excluded: a fast hash of a
	// roster-supplied password would be an offline guessing oracle if the
	// operations table leaked. Provided-password mismatches on replay are
	// detected against the account's Argon2id hash instead.
	return operationFingerprint(
		studentAddOperationScope, actorUserID, schoolID, write.ClassID,
		write.Email, write.Name, write.PasswordMode,
	)
}

// claimStudentOperation inserts the operation row inside the caller's
// transaction. It returns the stored result when this exact operation
// already completed (replay), or nil when the caller owns execution. The
// insert waits on a concurrent identical operation, so a duplicate submit
// converges on the first result instead of creating a second account.
func claimStudentOperation(
	ctx context.Context,
	tx pgx.Tx,
	scope, actorUserID, operationID, fingerprint string,
) (*studentOperationResult, error) {
	// Retention: expired operations are purged opportunistically (bounded).
	// Deleting them is safe: the credential-origin record, not the operation
	// row, carries ack/reissue state past expiry.
	if err := purgeExpiredStudentOperationsTx(ctx, tx); err != nil {
		return nil, err
	}
	var inserted string
	err := tx.QueryRow(ctx, `
		INSERT INTO idempotent_operations (scope, actor_id, operation_key, request_fingerprint)
		VALUES ($1, $2::uuid, $3, $4)
		ON CONFLICT (scope, actor_id, operation_key) DO NOTHING
		RETURNING operation_key
	`, scope, actorUserID, operationID, fingerprint).Scan(&inserted)
	if err == nil {
		return nil, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	var storedFingerprint, status string
	var resultRaw []byte
	err = tx.QueryRow(ctx, `
		SELECT request_fingerprint, status, result
		FROM idempotent_operations
		WHERE scope = $1 AND actor_id = $2::uuid AND operation_key = $3
		FOR UPDATE
	`, scope, actorUserID, operationID).Scan(&storedFingerprint, &status, &resultRaw)
	if err != nil {
		return nil, err
	}
	if storedFingerprint != fingerprint {
		return nil, org.ErrConflict
	}
	if status != "completed" || len(resultRaw) == 0 {
		// Visible in-progress rows should not exist for student operations
		// (claim and completion share one transaction); fail closed.
		return nil, org.ErrConflict
	}
	var result studentOperationResult
	if err := json.Unmarshal(resultRaw, &result); err != nil {
		return nil, fmt.Errorf("decode student operation result: %w", err)
	}
	return &result, nil
}

func completeStudentOperation(
	ctx context.Context,
	tx pgx.Tx,
	scope, actorUserID, operationID string,
	result studentOperationResult,
) error {
	encoded, err := json.Marshal(result)
	if err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `
		UPDATE idempotent_operations
		SET status = 'completed', result = $4::jsonb, updated_at = now()
		WHERE scope = $1 AND actor_id = $2::uuid AND operation_key = $3
		  AND status = 'in_progress'
	`, scope, actorUserID, operationID, encoded)
	if err != nil {
		return err
	}
	if tag.RowsAffected() != 1 {
		return errors.New("student operation completion lost its claim")
	}
	return nil
}

// credentialOrigin is the minimal durable record of a generated password:
// its state, the operation that issued the current password, and the
// users.password_changed_at value observed at issue time. It carries no
// student PII and no password material, and it survives idempotent-operation
// expiry so ack/reissue never break when operation rows are purged.
type credentialOrigin struct {
	State                    string
	LatestOperationKey       *string
	IssuedPasswordChangedAt  *time.Time
	CurrentPasswordChangedAt *time.Time
}

// passwordChangedSinceIssue reports whether the account password was changed
// after the generated password was issued (by the student or an admin
// reset). From then on the password is the student's own and generated
// rotation must never touch it again.
func (o *credentialOrigin) passwordChangedSinceIssue() bool {
	if o == nil {
		return false
	}
	a, b := o.IssuedPasswordChangedAt, o.CurrentPasswordChangedAt
	if a == nil || b == nil {
		return (a == nil) != (b == nil)
	}
	return !a.Equal(*b)
}

func credentialOriginTx(
	ctx context.Context,
	tx pgx.Tx,
	schoolID, studentID string,
	forUpdate bool,
) (*credentialOrigin, error) {
	query := `
		SELECT o.state, o.latest_operation_key, o.password_changed_at,
		       u.password_changed_at
		FROM generated_student_credential_origins o
		JOIN users u ON u.id = o.student_id
		WHERE o.school_id = $1::uuid AND o.student_id = $2::uuid`
	if forUpdate {
		query += `
		FOR UPDATE OF o`
	}
	var origin credentialOrigin
	err := tx.QueryRow(ctx, query, schoolID, studentID).Scan(
		&origin.State, &origin.LatestOperationKey,
		&origin.IssuedPasswordChangedAt, &origin.CurrentPasswordChangedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &origin, nil
}

// currentGeneratedCredentialState returns the live credential state for a
// student in a school: generated_issued, generated_delivered,
// existing_account when the student has since changed the password, or ""
// when the account did not originate from a generated password there.
func currentGeneratedCredentialState(
	ctx context.Context,
	tx pgx.Tx,
	schoolID, studentID string,
) (string, error) {
	origin, err := credentialOriginTx(ctx, tx, schoolID, studentID, false)
	if err != nil {
		return "", err
	}
	if origin == nil {
		return "", nil
	}
	if origin.passwordChangedSinceIssue() {
		return org.CredentialExistingAccount, nil
	}
	return origin.State, nil
}

// replayCredentialStateTx translates a stored operation state for a replayed
// response using the live origin: a password issued in an earlier response
// is undelivered from this response's point of view, a stale operation
// replayed after a newer issue still reports undelivered, and a delivered
// or student-changed credential never triggers rotation again.
func replayCredentialStateTx(
	ctx context.Context,
	tx pgx.Tx,
	schoolID, studentID, stored string,
) (string, error) {
	if stored != org.CredentialGeneratedIssued &&
		stored != org.CredentialGeneratedDelivered &&
		stored != org.CredentialGeneratedUndelivered {
		return stored, nil
	}
	current, err := currentGeneratedCredentialState(ctx, tx, schoolID, studentID)
	if err != nil {
		return "", err
	}
	switch current {
	case org.CredentialGeneratedIssued:
		return org.CredentialGeneratedUndelivered, nil
	case org.CredentialGeneratedDelivered, org.CredentialExistingAccount:
		return current, nil
	default:
		// No origin record (operation predates it): fall back to the
		// stored state, treating issued as undelivered on replay.
		if stored == org.CredentialGeneratedIssued {
			return org.CredentialGeneratedUndelivered, nil
		}
		return stored, nil
	}
}

// recordGeneratedCredentialIssuedTx upserts the origin for a freshly issued
// generated password. passwordChangedAt is the users.password_changed_at
// value that belongs to this password (nil for a just-created account).
func recordGeneratedCredentialIssuedTx(
	ctx context.Context,
	tx pgx.Tx,
	schoolID, studentID, operationKey string,
	passwordChangedAt *time.Time,
) error {
	var key *string
	if operationKey != "" {
		key = &operationKey
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO generated_student_credential_origins (
			school_id, student_id, state, latest_operation_key,
			password_changed_at, issued_at, delivered_at
		) VALUES ($1::uuid, $2::uuid, 'generated_issued', $3, $4, now(), NULL)
		ON CONFLICT (school_id, student_id) DO UPDATE SET
			state = 'generated_issued',
			latest_operation_key = EXCLUDED.latest_operation_key,
			password_changed_at = EXCLUDED.password_changed_at,
			issued_at = now(),
			delivered_at = NULL,
			updated_at = now()
	`, schoolID, studentID, key, passwordChangedAt)
	return err
}

// purgeExpiredStudentOperationsTx enforces the 30-day operation retention in
// bounded batches. Safe by design: credential state lives in the origin
// record, and an expired add replay re-executes against the existing
// account instead of duplicating it.
func purgeExpiredStudentOperationsTx(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, `
		DELETE FROM idempotent_operations
		WHERE ctid IN (
			SELECT ctid FROM idempotent_operations
			WHERE scope IN ($1, $2) AND expires_at <= now()
			ORDER BY expires_at
			LIMIT 200
		)
	`, studentAddOperationScope, studentReissueOperationScope)
	return err
}

func studentInSchoolTx(
	ctx context.Context,
	tx pgx.Tx,
	schoolID, studentID string,
) (org.DirectorStudent, error) {
	var student org.DirectorStudent
	err := tx.QueryRow(ctx, `
		SELECT u.id::text, u.name, COALESCE(u.email, ''), COALESCE(u.phone, ''),
		       u.status = 'active', COALESCE(cm.class_id::text, ''), COALESCE(c.name, '')
		FROM users u
		JOIN school_memberships sm
		  ON sm.user_id = u.id AND sm.school_id = $1::uuid
		 AND sm.role = 'student' AND sm.status = 'active'
		LEFT JOIN class_memberships cm
		  ON cm.user_id = u.id AND cm.status = 'active'
		LEFT JOIN classes c
		  ON c.id = cm.class_id AND c.school_id = $1::uuid AND c.status = 'active'
		WHERE u.id = $2::uuid
		ORDER BY cm.joined_at DESC
		LIMIT 1
		FOR UPDATE OF u
	`, schoolID, studentID).Scan(
		&student.StudentID, &student.Name, &student.Email, &student.Phone,
		&student.Active, &student.ClassID, &student.ClassName,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return org.DirectorStudent{}, org.ErrNotFound
	}
	if err != nil {
		return org.DirectorStudent{}, err
	}
	if !student.Active {
		return org.DirectorStudent{}, org.ErrConflict
	}
	return student, nil
}

// ReissueGeneratedStudentPassword rotates a generated student password. It
// is the resolution for an undelivered generated password: the account is
// reused, the old password stops working, sessions are revoked, and the new
// password is returned once. Only the latest issued-undelivered credential
// may rotate: after delivery, or after the student changed the password,
// rotation is refused so a re-import can never hijack a working password.
// Replaying the same reissue operation returns the stored state without
// rotating again or exposing a password, even after the operation row
// expired and was purged.
func (r *Repository) ReissueGeneratedStudentPassword(
	ctx context.Context,
	actorUserID, schoolID, studentID, operationID, newPassword string,
) (org.GeneratedPasswordReissueResult, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Serialize with ack and student password changes on the user row
	// first, then the credential origin: the same lock order as ack.
	// Reading the origin (including users.password_changed_at) or claiming
	// the operation before this lock would let an open student password
	// change or a concurrent ack interleave, rotating a password the
	// student already chose or deadlocking ack against reissue.
	var lockedID string
	err = tx.QueryRow(ctx, `SELECT id::text FROM users WHERE id = $1::uuid FOR UPDATE`, studentID).Scan(&lockedID)
	if errors.Is(err, pgx.ErrNoRows) {
		return org.GeneratedPasswordReissueResult{}, org.ErrNotFound
	}
	if err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}

	// Replay of the operation that issued the current password, resolved
	// from the origin record so it also works after operation expiry.
	origin, err := credentialOriginTx(ctx, tx, schoolID, studentID, true)
	if err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	if origin != nil && origin.LatestOperationKey != nil &&
		*origin.LatestOperationKey == operationID {
		student, err := studentInSchoolTx(ctx, tx, schoolID, studentID)
		if err != nil {
			return org.GeneratedPasswordReissueResult{}, err
		}
		state, err := replayCredentialStateTx(ctx, tx, schoolID, studentID, origin.State)
		if err != nil {
			return org.GeneratedPasswordReissueResult{}, err
		}
		if err := tx.Commit(ctx); err != nil {
			return org.GeneratedPasswordReissueResult{}, err
		}
		return org.GeneratedPasswordReissueResult{
			Student: student, Replayed: true, CredentialState: state,
		}, nil
	}

	fingerprint := operationFingerprint(studentReissueOperationScope, actorUserID, schoolID, studentID)
	stored, err := claimStudentOperation(ctx, tx, studentReissueOperationScope, actorUserID, operationID, fingerprint)
	if err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	if stored != nil {
		state, err := replayCredentialStateTx(ctx, tx, schoolID, studentID, stored.CredentialState)
		if err != nil {
			return org.GeneratedPasswordReissueResult{}, err
		}
		if err := tx.Commit(ctx); err != nil {
			return org.GeneratedPasswordReissueResult{}, err
		}
		return org.GeneratedPasswordReissueResult{
			Student:         stored.student(),
			Replayed:        true,
			CredentialState: state,
		}, nil
	}

	student, err := studentInSchoolTx(ctx, tx, schoolID, studentID)
	if err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	origin, err = credentialOriginTx(ctx, tx, schoolID, studentID, true)
	if err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	if origin == nil || origin.State != org.CredentialGeneratedIssued ||
		origin.passwordChangedSinceIssue() {
		// Not the latest issued-undelivered generated credential: either it
		// was already delivered, the student changed the password, or the
		// account never had a generated password in this school. Rotating
		// here would hijack a password someone already holds.
		return org.GeneratedPasswordReissueResult{}, org.ErrConflict
	}
	passwordHash, err := security.HashPassword(newPassword)
	if err != nil {
		return org.GeneratedPasswordReissueResult{}, fmt.Errorf("hash reissued password: %w", err)
	}
	var passwordChangedAt *time.Time
	if err := tx.QueryRow(ctx, `
		UPDATE users
		SET password_hash = $2, password_changed_at = now(),
		    failed_login_attempts = 0, last_failed_login_at = NULL,
		    login_locked_until = NULL, updated_at = now()
		WHERE id = $1::uuid
		RETURNING password_changed_at
	`, studentID, passwordHash).Scan(&passwordChangedAt); err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	if _, err := tx.Exec(ctx, `
		UPDATE auth_sessions
		SET revoked_at = COALESCE(revoked_at, now())
		WHERE user_id = $1::uuid AND revoked_at IS NULL
	`, studentID); err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	if err := recordGeneratedCredentialIssuedTx(ctx, tx, schoolID, studentID, operationID, passwordChangedAt); err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	result := studentOperationResult{
		StudentID: student.StudentID, Name: student.Name, Email: student.Email,
		Phone: student.Phone, IsActive: student.Active, ClassID: student.ClassID,
		ClassName: student.ClassName, SchoolID: schoolID, Created: false,
		PasswordMode: org.PasswordModeGenerated, CredentialState: org.CredentialGeneratedIssued,
	}
	if err := completeStudentOperation(ctx, tx, studentReissueOperationScope, actorUserID, operationID, result); err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	if err := r.writeAudit(ctx, tx, operations.AuditEvent{
		ActorUserID:  actorUserID,
		Action:       "schools.student.generated_password.reissue",
		ResourceType: "student",
		ResourceID:   studentID,
		Metadata: map[string]any{
			"schoolId": schoolID, "operationId": operationID,
		},
	}); err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return org.GeneratedPasswordReissueResult{}, err
	}
	return org.GeneratedPasswordReissueResult{
		Student:           student,
		CredentialState:   org.CredentialGeneratedIssued,
		GeneratedPassword: newPassword,
	}, nil
}

// AckGeneratedStudentPassword marks a generated password as delivered. The
// caller (application layer) has already required the director's explicit
// credential-file confirmation; receiving the issuing response alone never
// reaches this method. The ack is bound to its operation and everything
// issued before it: a stale ack for an earlier operation cannot mark a
// later issued password delivered. It is idempotent, scoped to the
// school/student, and keeps working from the origin record after the
// operation row expired. The returned state is the live credential state,
// so a stale ack truthfully reports generated_undelivered.
func (r *Repository) AckGeneratedStudentPassword(
	ctx context.Context,
	actorUserID, schoolID, studentID, operationID string,
) (string, error) {
	tx, err := r.db.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// Serialize with reissue and student password changes on the user row.
	var lockedID string
	err = tx.QueryRow(ctx, `SELECT id::text FROM users WHERE id = $1::uuid FOR UPDATE`, studentID).Scan(&lockedID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", org.ErrNotFound
	}
	if err != nil {
		return "", err
	}
	if err := purgeExpiredStudentOperationsTx(ctx, tx); err != nil {
		return "", err
	}

	origin, err := credentialOriginTx(ctx, tx, schoolID, studentID, true)
	if err != nil {
		return "", err
	}
	isLatest := origin != nil && origin.LatestOperationKey != nil &&
		*origin.LatestOperationKey == operationID

	var targetState string
	var targetCreatedAt time.Time
	err = tx.QueryRow(ctx, `
		SELECT result ->> 'credentialState', created_at
		FROM idempotent_operations
		WHERE scope IN ($1, $2)
		  AND operation_key = $3
		  AND result ->> 'studentId' = $4
		  AND result ->> 'schoolId' = $5
		  AND result ->> 'passwordMode' = 'generated'
		ORDER BY created_at DESC, operation_key DESC
		LIMIT 1
		FOR UPDATE
	`, studentAddOperationScope, studentReissueOperationScope, operationID, studentID, schoolID).Scan(&targetState, &targetCreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		if !isLatest {
			return "", org.ErrNotFound
		}
		// Operation row expired and was purged; the origin still knows this
		// operation issued the current password.
		targetState = origin.State
	} else if err != nil {
		return "", err
	}
	if targetState != org.CredentialGeneratedIssued &&
		targetState != org.CredentialGeneratedDelivered {
		return "", org.ErrConflict
	}

	transitioned := false
	if targetState == org.CredentialGeneratedIssued {
		// Mark this operation and every earlier generated operation for the
		// student delivered. Later operations are untouched: their password
		// superseded the acknowledged one and may still be undelivered.
		if _, err := tx.Exec(ctx, `
			UPDATE idempotent_operations
			SET result = jsonb_set(result, '{credentialState}', '"generated_delivered"'),
			    updated_at = now()
			WHERE scope IN ($1, $2)
			  AND result ->> 'studentId' = $3
			  AND result ->> 'schoolId' = $4
			  AND result ->> 'passwordMode' = 'generated'
			  AND result ->> 'credentialState' = 'generated_issued'
			  AND (created_at < $5 OR (created_at = $5 AND operation_key <= $6))
		`, studentAddOperationScope, studentReissueOperationScope, studentID, schoolID,
			targetCreatedAt, operationID); err != nil {
			return "", err
		}
		transitioned = true
	}
	if isLatest && origin.State == org.CredentialGeneratedIssued {
		if _, err := tx.Exec(ctx, `
			UPDATE generated_student_credential_origins
			SET state = 'generated_delivered', delivered_at = now(), updated_at = now()
			WHERE school_id = $1::uuid AND student_id = $2::uuid
		`, schoolID, studentID); err != nil {
			return "", err
		}
		origin.State = org.CredentialGeneratedDelivered
		transitioned = true
	}
	if transitioned {
		if err := r.writeAudit(ctx, tx, operations.AuditEvent{
			ActorUserID:  actorUserID,
			Action:       "schools.student.generated_password.ack",
			ResourceType: "student",
			ResourceID:   studentID,
			Metadata:     map[string]any{"schoolId": schoolID, "operationId": operationID},
		}); err != nil {
			return "", err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	if origin != nil && origin.State == org.CredentialGeneratedIssued {
		// A newer password was issued after the acknowledged operation and
		// is still undelivered.
		return org.CredentialGeneratedUndelivered, nil
	}
	return org.CredentialGeneratedDelivered, nil
}
