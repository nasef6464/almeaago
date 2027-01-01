package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	identityrepo "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

// TestR4ReissueConcurrencyPostgres proves reissue serializes on the user
// row before reading the credential origin, in the same user-then-origin
// order as ack:
//
//  1. A student password change that is still open (uncommitted) while
//     reissue runs must win: once it commits, reissue ends in conflict and
//     the student's chosen password stays in place.
//  2. Ack queued ahead of reissue on the user row, with an expired
//     idempotent operation waiting to be purged, must not deadlock: ack
//     delivers, reissue then conflicts, and the delivered password stays.
//
// Requires a disposable migrated database in R4_TEST_DATABASE_URL.
func TestR4ReissueConcurrencyPostgres(t *testing.T) {
	dsn := os.Getenv("R4_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("R4_TEST_DATABASE_URL not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	suffix := fmt.Sprint(time.Now().UnixNano())
	insertID := func(sql string, args ...any) string {
		t.Helper()
		var id string
		if err := db.QueryRow(ctx, sql+" RETURNING id::text", args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	director := insertID(`INSERT INTO users(email,name,password_hash,status) VALUES($1,'مدير تزامن R4','x','active')`,
		"r4c-director-"+suffix+"@example.invalid")
	school := insertID(`INSERT INTO schools(code,name) VALUES($1,'مدرسة تزامن R4')`, "R4C-"+suffix)
	classID := insertID(`INSERT INTO classes(school_id,code,name) VALUES($1::uuid,'R4C-A','فصل تزامن')`, school)

	repo := New(db, r4AuditStub{}, identityrepo.New(db))
	base := int(time.Now().UnixNano() % 1_000_000_000)
	opID := func(n int) string {
		return fmt.Sprintf("018f0000-0000-7000-c000-%012d", base+n)
	}
	addGenerated := func(n int, email, password string) string {
		t.Helper()
		result, err := repo.DirectorAddStudent(ctx, director, school, org.DirectorStudentCreate{
			Name: "طالب تزامن", Email: email, Password: password, ClassID: classID,
			OperationID: opID(n), PasswordMode: org.PasswordModeGenerated,
		})
		if err != nil {
			t.Fatal(err)
		}
		if result.CredentialState != org.CredentialGeneratedIssued {
			t.Fatalf("addGenerated=%+v", result)
		}
		return result.Student.StudentID
	}
	passwordMatches := func(studentID, password string) bool {
		t.Helper()
		var hash string
		if err := db.QueryRow(ctx, `SELECT password_hash FROM users WHERE id=$1::uuid`, studentID).Scan(&hash); err != nil {
			t.Fatal(err)
		}
		return security.VerifyPassword(hash, password)
	}
	// waitLockWaiters blocks until at least want backends in this database
	// are waiting on a lock, so the staged interleavings below are real
	// instead of sleep-based guesses.
	waitLockWaiters := func(want int) {
		t.Helper()
		deadline := time.Now().Add(10 * time.Second)
		for {
			var waiters int
			err := db.QueryRow(ctx, `
				SELECT count(*)::int FROM pg_stat_activity
				WHERE datname = current_database()
				  AND pid <> pg_backend_pid()
				  AND wait_event_type = 'Lock'`).Scan(&waiters)
			if err != nil {
				t.Fatal(err)
			}
			if waiters >= want {
				return
			}
			if time.Now().After(deadline) {
				t.Fatalf("lock waiters=%d, want at least %d", waiters, want)
			}
			time.Sleep(20 * time.Millisecond)
		}
	}
	isDeadlock := func(err error) bool {
		return err != nil && strings.Contains(err.Error(), "40P01")
	}

	// 1. Open student password change during reissue.
	studentA := addGenerated(1, "r4c-student-a-"+suffix+"@example.invalid", "Noor-ConcPass1")
	studentHash, err := security.HashPassword("StudentChosenConc1")
	if err != nil {
		t.Fatal(err)
	}
	changeTx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	// The student's own change, still uncommitted: it holds the user row.
	if _, err := changeTx.Exec(ctx, `
		UPDATE users SET password_hash=$2, password_changed_at=now(), updated_at=now()
		WHERE id=$1::uuid`, studentA, studentHash); err != nil {
		t.Fatal(err)
	}
	reissueErr := make(chan error, 1)
	go func() {
		_, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, studentA, opID(2), "Noor-HijackConc2")
		reissueErr <- err
	}()
	waitLockWaiters(1)
	select {
	case err := <-reissueErr:
		t.Fatalf("reissue finished while the student change was still open: err=%v", err)
	default:
	}
	if err := changeTx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	select {
	case err := <-reissueErr:
		if isDeadlock(err) {
			t.Fatalf("reissue deadlocked against the student change: %v", err)
		}
		if !errors.Is(err, org.ErrConflict) {
			t.Fatalf("reissue after open student change err=%v, want conflict", err)
		}
	case <-time.After(15 * time.Second):
		t.Fatal("reissue did not finish after the student change committed")
	}
	if !passwordMatches(studentA, "StudentChosenConc1") {
		t.Fatal("reissue rotated the student's chosen password")
	}
	if passwordMatches(studentA, "Noor-HijackConc2") {
		t.Fatal("reissued password became active despite the student change")
	}

	// 2. Ack queued ahead of reissue, with an expired operation to purge.
	studentB := addGenerated(3, "r4c-student-b-"+suffix+"@example.invalid", "Noor-ConcPass3")
	if _, err := db.Exec(ctx, `
		INSERT INTO idempotent_operations
			(scope, actor_id, operation_key, request_fingerprint, status, result, expires_at)
		VALUES ('school_student_add', $1::uuid, $2, $3, 'completed', '{}'::jsonb,
		        now() - interval '1 minute')`,
		director, opID(4), strings.Repeat("a", 64)); err != nil {
		t.Fatal(err)
	}
	// Stage both calls behind an external user-row lock, ack first, so ack
	// is granted the row before reissue when the lock is released.
	stageTx, err := db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var stagedID string
	if err := stageTx.QueryRow(ctx,
		`SELECT id::text FROM users WHERE id=$1::uuid FOR UPDATE`, studentB).Scan(&stagedID); err != nil {
		t.Fatal(err)
	}
	type ackOutcome struct {
		state string
		err   error
	}
	ackDone := make(chan ackOutcome, 1)
	go func() {
		state, err := repo.AckGeneratedStudentPassword(ctx, director, school, studentB, opID(3))
		ackDone <- ackOutcome{state, err}
	}()
	waitLockWaiters(1)
	reissueDone := make(chan error, 1)
	go func() {
		_, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, studentB, opID(5), "Noor-HijackConc5")
		reissueDone <- err
	}()
	waitLockWaiters(2)
	if err := stageTx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
	select {
	case ack := <-ackDone:
		if isDeadlock(ack.err) {
			t.Fatalf("ack deadlocked against reissue: %v", ack.err)
		}
		if ack.err != nil || ack.state != org.CredentialGeneratedDelivered {
			t.Fatalf("ack state=%q err=%v, want delivered", ack.state, ack.err)
		}
	case <-time.After(15 * time.Second):
		t.Fatal("ack did not finish after the staging lock was released")
	}
	select {
	case err := <-reissueDone:
		if isDeadlock(err) {
			t.Fatalf("reissue deadlocked against ack: %v", err)
		}
		if !errors.Is(err, org.ErrConflict) {
			t.Fatalf("reissue after ack err=%v, want conflict", err)
		}
	case <-time.After(15 * time.Second):
		t.Fatal("reissue did not finish after ack")
	}
	if !passwordMatches(studentB, "Noor-ConcPass3") {
		t.Fatal("delivered password rotated by the concurrent reissue")
	}
	var expiredLeft int
	if err := db.QueryRow(ctx, `
		SELECT count(*)::int FROM idempotent_operations
		WHERE scope='school_student_add' AND operation_key=$1`, opID(4)).Scan(&expiredLeft); err != nil {
		t.Fatal(err)
	}
	if expiredLeft != 0 {
		t.Fatal("expired idempotent operation was not purged")
	}
}

// TestR4DirectorAddStudentConcurrencyPostgres proves DirectorAddStudent
// locks the existing student's user row before claiming/purging idempotent
// operations, the same user-then-operation order as ack and reissue:
//
//  1. Ack queued ahead of a re-add of the same student, with an expired
//     idempotent operation waiting to be purged, must not deadlock: ack
//     delivers, the re-add then links the existing account and reports the
//     delivered credential, and the delivered password stays.
//  2. Reissue queued ahead of a re-add of the same student, with an expired
//     operation waiting to be purged, must not deadlock: reissue rotates,
//     the re-add then links the existing account and reports the new
//     password undelivered.
//
// Claiming/purging before the user lock would hold the expired-operation
// row lock while waiting for the user row that ack/reissue already hold,
// and ack/reissue would then wait on that row in their own purge: 40P01.
//
// Requires a disposable migrated database in R4_TEST_DATABASE_URL.
func TestR4DirectorAddStudentConcurrencyPostgres(t *testing.T) {
	dsn := os.Getenv("R4_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("R4_TEST_DATABASE_URL not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	suffix := fmt.Sprint(time.Now().UnixNano())
	insertID := func(sql string, args ...any) string {
		t.Helper()
		var id string
		if err := db.QueryRow(ctx, sql+" RETURNING id::text", args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	director := insertID(`INSERT INTO users(email,name,password_hash,status) VALUES($1,'مدير إضافة R4','x','active')`,
		"r4a-director-"+suffix+"@example.invalid")
	school := insertID(`INSERT INTO schools(code,name) VALUES($1,'مدرسة إضافة R4')`, "R4A-"+suffix)
	classID := insertID(`INSERT INTO classes(school_id,code,name) VALUES($1::uuid,'R4A-A','فصل إضافة')`, school)

	repo := New(db, r4AuditStub{}, identityrepo.New(db))
	base := int(time.Now().UnixNano() % 1_000_000_000)
	opID := func(n int) string {
		return fmt.Sprintf("018f0000-0000-7000-d000-%012d", base+n)
	}
	addGenerated := func(n int, email, password string) org.DirectorStudentMutationResult {
		t.Helper()
		result, err := repo.DirectorAddStudent(ctx, director, school, org.DirectorStudentCreate{
			Name: "طالب إضافة", Email: email, Password: password, ClassID: classID,
			OperationID: opID(n), PasswordMode: org.PasswordModeGenerated,
		})
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	passwordMatches := func(studentID, password string) bool {
		t.Helper()
		var hash string
		if err := db.QueryRow(ctx, `SELECT password_hash FROM users WHERE id=$1::uuid`, studentID).Scan(&hash); err != nil {
			t.Fatal(err)
		}
		return security.VerifyPassword(hash, password)
	}
	waitLockWaiters := func(want int) {
		t.Helper()
		deadline := time.Now().Add(10 * time.Second)
		for {
			var waiters int
			err := db.QueryRow(ctx, `
				SELECT count(*)::int FROM pg_stat_activity
				WHERE datname = current_database()
				  AND pid <> pg_backend_pid()
				  AND wait_event_type = 'Lock'`).Scan(&waiters)
			if err != nil {
				t.Fatal(err)
			}
			if waiters >= want {
				return
			}
			if time.Now().After(deadline) {
				t.Fatalf("lock waiters=%d, want at least %d", waiters, want)
			}
			time.Sleep(20 * time.Millisecond)
		}
	}
	isDeadlock := func(err error) bool {
		return err != nil && strings.Contains(err.Error(), "40P01")
	}
	insertExpiredOperation := func(n int) {
		t.Helper()
		if _, err := db.Exec(ctx, `
			INSERT INTO idempotent_operations
				(scope, actor_id, operation_key, request_fingerprint, status, result, expires_at)
			VALUES ('school_student_add', $1::uuid, $2, $3, 'completed', '{}'::jsonb,
			        now() - interval '1 minute')`,
			director, opID(n), strings.Repeat("b", 64)); err != nil {
			t.Fatal(err)
		}
	}
	expiredLeft := func(n int) int {
		t.Helper()
		var left int
		if err := db.QueryRow(ctx, `
			SELECT count(*)::int FROM idempotent_operations
			WHERE scope='school_student_add' AND operation_key=$1`, opID(n)).Scan(&left); err != nil {
			t.Fatal(err)
		}
		return left
	}
	// stageUserLock holds the student row so the next two calls queue on it
	// in launch order: the first launched is granted the row first.
	stageUserLock := func(studentID string) func() {
		t.Helper()
		stageTx, err := db.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		var stagedID string
		if err := stageTx.QueryRow(ctx,
			`SELECT id::text FROM users WHERE id=$1::uuid FOR UPDATE`, studentID).Scan(&stagedID); err != nil {
			t.Fatal(err)
		}
		return func() {
			t.Helper()
			if err := stageTx.Commit(ctx); err != nil {
				t.Fatal(err)
			}
		}
	}
	type addOutcome struct {
		result org.DirectorStudentMutationResult
		err    error
	}
	launchReAdd := func(n int, email string) chan addOutcome {
		done := make(chan addOutcome, 1)
		go func() {
			result, err := repo.DirectorAddStudent(ctx, director, school, org.DirectorStudentCreate{
				Name: "طالب إضافة", Email: email, Password: "Noor-ReAddGuess", ClassID: classID,
				OperationID: opID(n), PasswordMode: org.PasswordModeGenerated,
			})
			done <- addOutcome{result, err}
		}()
		return done
	}
	awaitReAdd := func(done chan addOutcome, studentID, wantState string) {
		t.Helper()
		select {
		case add := <-done:
			if isDeadlock(add.err) {
				t.Fatalf("DirectorAddStudent deadlocked: %v", add.err)
			}
			if add.err != nil {
				t.Fatalf("DirectorAddStudent err=%v", add.err)
			}
			if add.result.Created || add.result.Replayed ||
				add.result.Student.StudentID != studentID ||
				add.result.CredentialState != wantState ||
				add.result.GeneratedPassword != "" {
				t.Fatalf("re-add=%+v, want existing student %s state %s no password",
					add.result, studentID, wantState)
			}
		case <-time.After(15 * time.Second):
			t.Fatal("DirectorAddStudent did not finish")
		}
	}

	// 1. Ack queued ahead of the re-add, expired operation to purge.
	emailA := "r4a-student-a-" + suffix + "@example.invalid"
	createdA := addGenerated(1, emailA, "Noor-AddConcPass1")
	if !createdA.Created || createdA.CredentialState != org.CredentialGeneratedIssued {
		t.Fatalf("createdA=%+v", createdA)
	}
	studentA := createdA.Student.StudentID
	insertExpiredOperation(2)
	releaseA := stageUserLock(studentA)
	type ackOutcome struct {
		state string
		err   error
	}
	ackDone := make(chan ackOutcome, 1)
	go func() {
		state, err := repo.AckGeneratedStudentPassword(ctx, director, school, studentA, opID(1))
		ackDone <- ackOutcome{state, err}
	}()
	waitLockWaiters(1)
	addDoneA := launchReAdd(3, emailA)
	waitLockWaiters(2)
	releaseA()
	select {
	case ack := <-ackDone:
		if isDeadlock(ack.err) {
			t.Fatalf("ack deadlocked against DirectorAddStudent: %v", ack.err)
		}
		if ack.err != nil || ack.state != org.CredentialGeneratedDelivered {
			t.Fatalf("ack state=%q err=%v, want delivered", ack.state, ack.err)
		}
	case <-time.After(15 * time.Second):
		t.Fatal("ack did not finish after the staging lock was released")
	}
	awaitReAdd(addDoneA, studentA, org.CredentialGeneratedDelivered)
	if !passwordMatches(studentA, "Noor-AddConcPass1") {
		t.Fatal("delivered password rotated by the concurrent re-add")
	}
	if expiredLeft(2) != 0 {
		t.Fatal("expired idempotent operation was not purged (ack scenario)")
	}

	// 2. Reissue queued ahead of the re-add, expired operation to purge.
	emailB := "r4a-student-b-" + suffix + "@example.invalid"
	createdB := addGenerated(4, emailB, "Noor-AddConcPass4")
	if !createdB.Created || createdB.CredentialState != org.CredentialGeneratedIssued {
		t.Fatalf("createdB=%+v", createdB)
	}
	studentB := createdB.Student.StudentID
	insertExpiredOperation(5)
	releaseB := stageUserLock(studentB)
	type reissueOutcome struct {
		result org.GeneratedPasswordReissueResult
		err    error
	}
	reissueDone := make(chan reissueOutcome, 1)
	go func() {
		result, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, studentB, opID(6), "Noor-AddConcPass6")
		reissueDone <- reissueOutcome{result, err}
	}()
	waitLockWaiters(1)
	addDoneB := launchReAdd(7, emailB)
	waitLockWaiters(2)
	releaseB()
	select {
	case reissue := <-reissueDone:
		if isDeadlock(reissue.err) {
			t.Fatalf("reissue deadlocked against DirectorAddStudent: %v", reissue.err)
		}
		if reissue.err != nil || reissue.result.CredentialState != org.CredentialGeneratedIssued ||
			reissue.result.GeneratedPassword != "Noor-AddConcPass6" {
			t.Fatalf("reissue=%+v err=%v, want issued with the new password", reissue.result, reissue.err)
		}
	case <-time.After(15 * time.Second):
		t.Fatal("reissue did not finish after the staging lock was released")
	}
	awaitReAdd(addDoneB, studentB, org.CredentialGeneratedUndelivered)
	if !passwordMatches(studentB, "Noor-AddConcPass6") {
		t.Fatal("reissued password is not active after the concurrent re-add")
	}
	if passwordMatches(studentB, "Noor-AddConcPass4") {
		t.Fatal("superseded password became active again after the concurrent re-add")
	}
	if expiredLeft(5) != 0 {
		t.Fatal("expired idempotent operation was not purged (reissue scenario)")
	}
	var userCount int
	if err := db.QueryRow(ctx, `
		SELECT count(*)::int FROM users WHERE lower(email) IN (lower($1), lower($2))`,
		emailA, emailB).Scan(&userCount); err != nil {
		t.Fatal(err)
	}
	if userCount != 2 {
		t.Fatalf("users for re-added emails=%d, want exactly 2 (no duplicates)", userCount)
	}
}
