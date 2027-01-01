package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	identityrepo "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	parents "github.com/nasef6464/almeaago/internal/parents/domain"
	parentsrepo "github.com/nasef6464/almeaago/internal/parents/repository/postgres"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

// TestR4ReviewBlockersPostgres proves the R4 review fixes on a real migrated
// PostgreSQL: ack is bound to its operation and earlier ones only, reissue
// rotates only the latest issued-undelivered generated credential (never
// after delivery or a student password change), the guardian snapshot is
// wiped on completion, and expiring/deleting idempotent operations never
// breaks ack/reissue because a minimal credential-origin record survives.
//
// Requires a disposable migrated database in R4_TEST_DATABASE_URL.
func TestR4ReviewBlockersPostgres(t *testing.T) {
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
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	director := insertID(`INSERT INTO users(email,name,password_hash,status) VALUES($1,'مدير مراجعة R4','x','active')`,
		"r4r-director-"+suffix+"@example.invalid")
	parent := insertID(`INSERT INTO users(email,name,password_hash,status) VALUES($1,'ولي مراجعة R4','x','active')`,
		"r4r-parent-"+suffix+"@example.invalid")
	school := insertID(`INSERT INTO schools(code,name) VALUES($1,'مدرسة مراجعة R4')`, "R4R-"+suffix)
	classID := insertID(`INSERT INTO classes(school_id,code,name) VALUES($1::uuid,'R4R-A','فصل مراجعة')`, school)

	repo := New(db, r4AuditStub{}, identityrepo.New(db))
	base := int(time.Now().UnixNano() % 1_000_000_000)
	opID := func(n int) string {
		return fmt.Sprintf("018f0000-0000-7000-b000-%012d", base+n)
	}
	addGenerated := func(n int, email, password string) org.DirectorStudentMutationResult {
		t.Helper()
		result, err := repo.DirectorAddStudent(ctx, director, school, org.DirectorStudentCreate{
			Name: "طالب مراجعة", Email: email, Password: password, ClassID: classID,
			OperationID: opID(n), PasswordMode: org.PasswordModeGenerated,
		})
		if err != nil {
			t.Fatal(err)
		}
		if result.CredentialState != org.CredentialGeneratedIssued || result.GeneratedPassword != password {
			t.Fatalf("addGenerated=%+v", result)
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

	// 1. Reissue after delivery must not rotate the delivered password.
	delivered := addGenerated(1, "r4r-delivered-"+suffix+"@example.invalid", "Noor-DeliveredPass1")
	if state, err := repo.AckGeneratedStudentPassword(ctx, director, school, delivered.Student.StudentID, opID(1)); err != nil ||
		state != org.CredentialGeneratedDelivered {
		t.Fatalf("ack delivered state=%q err=%v", state, err)
	}
	if _, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, delivered.Student.StudentID, opID(2), "Noor-HijackPass2"); !errors.Is(err, org.ErrConflict) {
		t.Fatalf("reissue after delivered err=%v, want conflict", err)
	}
	if !passwordMatches(delivered.Student.StudentID, "Noor-DeliveredPass1") {
		t.Fatal("reissue after delivered rotated the password")
	}

	// 2. A stale ack for an earlier operation must not mark a later issued
	// password delivered: the later password stays reissuable.
	stale := addGenerated(3, "r4r-stale-"+suffix+"@example.invalid", "Noor-StalePass1")
	staleStudent := stale.Student.StudentID
	if _, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, staleStudent, opID(4), "Noor-StalePass2"); err != nil {
		t.Fatal(err)
	}
	staleState, err := repo.AckGeneratedStudentPassword(ctx, director, school, staleStudent, opID(3))
	if err != nil {
		t.Fatal(err)
	}
	if staleState == org.CredentialGeneratedDelivered {
		t.Fatal("stale ack reported the latest credential delivered")
	}
	replay, err := repo.DirectorAddStudent(ctx, director, school, org.DirectorStudentCreate{
		Name: "طالب مراجعة", Email: "r4r-stale-" + suffix + "@example.invalid",
		Password: "Noor-IgnoredPass9", ClassID: classID,
		OperationID: opID(3), PasswordMode: org.PasswordModeGenerated,
	})
	if err != nil {
		t.Fatal(err)
	}
	if replay.CredentialState != org.CredentialGeneratedUndelivered {
		t.Fatalf("replay after stale ack=%+v, want undelivered", replay)
	}
	// The latest issued password is still undelivered, so reissue works.
	if _, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, staleStudent, opID(5), "Noor-StalePass3"); err != nil {
		t.Fatalf("reissue of latest undelivered after stale ack: %v", err)
	}
	if state, err := repo.AckGeneratedStudentPassword(ctx, director, school, staleStudent, opID(5)); err != nil ||
		state != org.CredentialGeneratedDelivered {
		t.Fatalf("ack latest state=%q err=%v", state, err)
	}

	// 3. A student password change ends generated-credential rotation, even
	// while the generated password was never acknowledged.
	changed := addGenerated(6, "r4r-changed-"+suffix+"@example.invalid", "Noor-ChangedPass1")
	changedStudent := changed.Student.StudentID
	studentHash, err := security.HashPassword("StudentChosenPass1")
	if err != nil {
		t.Fatal(err)
	}
	exec(`UPDATE users SET password_hash=$2, password_changed_at=now(), updated_at=now() WHERE id=$1::uuid`,
		changedStudent, studentHash)
	if _, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, changedStudent, opID(7), "Noor-HijackPass3"); !errors.Is(err, org.ErrConflict) {
		t.Fatalf("reissue after student change err=%v, want conflict", err)
	}
	if !passwordMatches(changedStudent, "StudentChosenPass1") {
		t.Fatal("reissue after student change rotated the password")
	}
	linked, err := repo.DirectorAddStudent(ctx, director, school, org.DirectorStudentCreate{
		Name: "طالب مراجعة", Email: "r4r-changed-" + suffix + "@example.invalid",
		Password: "Noor-IgnoredPass8", ClassID: classID,
		OperationID: opID(8), PasswordMode: org.PasswordModeGenerated,
	})
	if err != nil {
		t.Fatal(err)
	}
	if linked.CredentialState != org.CredentialExistingAccount || linked.GeneratedPassword != "" {
		t.Fatalf("link after student change=%+v, want existing_account", linked)
	}

	// 4. Guardian snapshot is wiped on completion; only the result remains.
	parentsRepo := parentsrepo.NewRepository(db)
	bodies := []string{"ملخص حساس " + suffix}
	if _, err := parentsRepo.ClaimWeeklyReportOperation(ctx, parent, opID(9), bodies, 3); err != nil {
		t.Fatal(err)
	}
	if err := parentsRepo.CompleteWeeklyReportOperation(ctx, parent, opID(9), parents.WeeklyReportSendResult{
		OK: true, OperationID: opID(9), CampaignID: "campaign-" + suffix,
		Recipients: 1, Created: 1, Parts: 1, StudentsReported: 3,
	}); err != nil {
		t.Fatal(err)
	}
	var snapshot string
	if err := db.QueryRow(ctx, `
		SELECT snapshot::text FROM idempotent_operations
		WHERE scope='parent_weekly_report_manual' AND operation_key=$1`, opID(9)).Scan(&snapshot); err != nil {
		t.Fatal(err)
	}
	if snapshot != "{}" {
		t.Fatalf("completed guardian snapshot retained: %s", snapshot)
	}
	storedWeekly, found, err := parentsRepo.WeeklyReportOperationByID(ctx, parent, opID(9))
	if err != nil || !found || !storedWeekly.Completed || len(storedWeekly.Bodies) != 0 || storedWeekly.Result.Created != 1 {
		t.Fatalf("storedWeekly=%+v found=%v err=%v", storedWeekly, found, err)
	}

	// 5. Expiry/deletion of idempotent operations must not break reissue or
	// ack: the minimal credential-origin record survives on its own.
	expiring := addGenerated(10, "r4r-expiring-"+suffix+"@example.invalid", "Noor-ExpiringPass1")
	expiringStudent := expiring.Student.StudentID
	var originCount int
	if err := db.QueryRow(ctx, `
		SELECT count(*)::int FROM generated_student_credential_origins
		WHERE school_id=$1::uuid AND student_id=$2::uuid`, school, expiringStudent).Scan(&originCount); err != nil {
		t.Fatalf("credential origin lookup: %v", err)
	}
	if originCount != 1 {
		t.Fatalf("credential origins=%d, want exactly 1", originCount)
	}
	// Expire the add operation, then trigger another student operation:
	// expired rows are purged, yet reissue still resolves via the origin.
	exec(`UPDATE idempotent_operations SET expires_at=now()-interval '1 minute'
		WHERE scope='school_student_add' AND operation_key=$1`, opID(10))
	trigger := addGenerated(11, "r4r-trigger-"+suffix+"@example.invalid", "Noor-TriggerPass1")
	_ = trigger
	var expiredLeft int
	if err := db.QueryRow(ctx, `
		SELECT count(*)::int FROM idempotent_operations
		WHERE scope='school_student_add' AND operation_key=$1`, opID(10)).Scan(&expiredLeft); err != nil {
		t.Fatal(err)
	}
	if expiredLeft != 0 {
		t.Fatal("expired idempotent operation was not purged")
	}
	reissued, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, expiringStudent, opID(12), "Noor-ExpiringPass2")
	if err != nil {
		t.Fatalf("reissue after operation expiry: %v", err)
	}
	if reissued.GeneratedPassword != "Noor-ExpiringPass2" || !passwordMatches(expiringStudent, "Noor-ExpiringPass2") {
		t.Fatalf("reissued after expiry=%+v", reissued)
	}
	// Even with every operation row gone, ack of the latest operation and
	// the delivered-state rotation ban keep working from the origin.
	exec(`DELETE FROM idempotent_operations WHERE result->>'studentId'=$1`, expiringStudent)
	if state, err := repo.AckGeneratedStudentPassword(ctx, director, school, expiringStudent, opID(12)); err != nil ||
		state != org.CredentialGeneratedDelivered {
		t.Fatalf("ack after operation deletion state=%q err=%v", state, err)
	}
	if _, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, expiringStudent, opID(13), "Noor-HijackPass4"); !errors.Is(err, org.ErrConflict) {
		t.Fatalf("reissue after delivered+deletion err=%v, want conflict", err)
	}
	if !passwordMatches(expiringStudent, "Noor-ExpiringPass2") {
		t.Fatal("delivered password rotated after operation deletion")
	}

	// 6. An expired weekly-report operation is not replayed forever: a new
	// claim after expiry starts fresh instead of returning the old result.
	exec(`UPDATE idempotent_operations SET expires_at=now()-interval '1 minute'
		WHERE scope='parent_weekly_report_manual' AND operation_key=$1`, opID(9))
	if _, found, err := parentsRepo.WeeklyReportOperationByID(ctx, parent, opID(9)); err != nil || found {
		t.Fatalf("expired weekly operation found=%v err=%v, want absent", found, err)
	}
}
