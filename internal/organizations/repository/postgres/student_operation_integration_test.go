package postgres

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	communication "github.com/nasef6464/almeaago/internal/communication/domain"
	commrepo "github.com/nasef6464/almeaago/internal/communication/repository/postgres"
	identityrepo "github.com/nasef6464/almeaago/internal/identity/repository/postgres"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
	org "github.com/nasef6464/almeaago/internal/organizations/domain"
	parents "github.com/nasef6464/almeaago/internal/parents/domain"
	parentsrepo "github.com/nasef6464/almeaago/internal/parents/repository/postgres"
	"github.com/nasef6464/almeaago/internal/platform/security"
)

type r4AuditStub struct{}

func (r4AuditStub) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error { return nil }

// TestR4IdempotentOperationsPostgres proves the R4 contract on a real
// migrated PostgreSQL: stable operation identity, multipart resume without
// duplication, and Noor generated-password resolution without exposing a
// password on replay or duplicating the account.
//
// Requires a disposable migrated database in R4_TEST_DATABASE_URL.
func TestR4IdempotentOperationsPostgres(t *testing.T) {
	dsn := os.Getenv("R4_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("R4_TEST_DATABASE_URL not set")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	db, err := pgxpool.New(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	suffix := fmt.Sprint(time.Now().UnixNano())
	exec := func(sql string, args ...any) {
		t.Helper()
		if _, err := db.Exec(ctx, sql, args...); err != nil {
			t.Fatalf("%s: %v", sql, err)
		}
	}
	insertID := func(sql string, args ...any) string {
		t.Helper()
		var id string
		if err := db.QueryRow(ctx, sql+" RETURNING id::text", args...).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	director := insertID(`INSERT INTO users(email,name,password_hash,status) VALUES($1,'مدير R4','x','active')`,
		"r4-director-"+suffix+"@example.invalid")
	parent := insertID(`INSERT INTO users(email,name,password_hash,status) VALUES($1,'ولي R4','x','active')`,
		"r4-parent-"+suffix+"@example.invalid")
	school := insertID(`INSERT INTO schools(code,name) VALUES($1,'مدرسة R4')`, "R4-"+suffix)
	classID := insertID(`INSERT INTO classes(school_id,code,name) VALUES($1::uuid,'R4-A','فصل R4')`, school)
	otherClass := insertID(`INSERT INTO classes(school_id,code,name) VALUES($1::uuid,'R4-B','فصل آخر')`, school)

	repo := New(db, r4AuditStub{}, identityrepo.New(db))
	op := func(n int) string { return fmt.Sprintf("018f0000-0000-7000-b000-%012d", n) }
	// Unique operation ids per run so the test is rerunnable on one database.
	base := int(time.Now().UnixNano() % 1_000_000_000)
	opID := func(n int) string { return op(base + n) }

	// 1. Generated-password creation discloses the password exactly once.
	write := org.DirectorStudentCreate{
		Name: "طالب نور", Email: "r4-noor-" + suffix + "@example.invalid",
		Password: "Noor-OriginalPass1", ClassID: classID,
		OperationID: opID(1), PasswordMode: org.PasswordModeGenerated,
	}
	created, err := repo.DirectorAddStudent(ctx, director, school, write)
	if err != nil {
		t.Fatal(err)
	}
	if !created.Created || created.CredentialState != org.CredentialGeneratedIssued ||
		created.GeneratedPassword != write.Password {
		t.Fatalf("created=%+v", created)
	}
	studentID := created.Student.StudentID

	// 2. Lost response: replay with a freshly generated candidate password
	// must not duplicate the account, rotate the password, or expose one.
	replayWrite := write
	replayWrite.Password = "Noor-DifferentPass2"
	replayed, err := repo.DirectorAddStudent(ctx, director, school, replayWrite)
	if err != nil {
		t.Fatal(err)
	}
	if !replayed.Replayed || !replayed.Created ||
		replayed.CredentialState != org.CredentialGeneratedUndelivered ||
		replayed.GeneratedPassword != "" || replayed.Student.StudentID != studentID {
		t.Fatalf("replayed=%+v", replayed)
	}
	var userCount int
	var passwordHash string
	if err := db.QueryRow(ctx, `SELECT count(*)::int FROM users WHERE lower(email)=lower($1)`, write.Email).Scan(&userCount); err != nil {
		t.Fatal(err)
	}
	if userCount != 1 {
		t.Fatalf("users for email=%d, want exactly 1", userCount)
	}
	if err := db.QueryRow(ctx, `SELECT password_hash FROM users WHERE id=$1::uuid`, studentID).Scan(&passwordHash); err != nil {
		t.Fatal(err)
	}
	if !security.VerifyPassword(passwordHash, write.Password) {
		t.Fatal("replay rotated the original generated password")
	}
	// The persisted operation must not contain either password.
	var storedResult string
	if err := db.QueryRow(ctx, `
		SELECT result::text FROM idempotent_operations
		WHERE scope='school_student_add' AND operation_key=$1`, write.OperationID).Scan(&storedResult); err != nil {
		t.Fatal(err)
	}
	if strings.Contains(storedResult, write.Password) || strings.Contains(storedResult, replayWrite.Password) {
		t.Fatal("operation result persisted a generated password")
	}

	// 3. Same operation identity with a different intent is a conflict.
	conflictWrite := write
	conflictWrite.ClassID = otherClass
	if _, err := repo.DirectorAddStudent(ctx, director, school, conflictWrite); !errors.Is(err, org.ErrConflict) {
		t.Fatalf("fingerprint mismatch err=%v, want conflict", err)
	}

	// 4. Reissue resolves undelivered: old password dies, new one returned
	// once, replay neither rotates nor exposes.
	reissued, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, studentID, opID(2), "Noor-ReissuedPass3")
	if err != nil {
		t.Fatal(err)
	}
	if reissued.CredentialState != org.CredentialGeneratedIssued || reissued.GeneratedPassword != "Noor-ReissuedPass3" {
		t.Fatalf("reissued=%+v", reissued)
	}
	if err := db.QueryRow(ctx, `SELECT password_hash FROM users WHERE id=$1::uuid`, studentID).Scan(&passwordHash); err != nil {
		t.Fatal(err)
	}
	if security.VerifyPassword(passwordHash, write.Password) || !security.VerifyPassword(passwordHash, "Noor-ReissuedPass3") {
		t.Fatal("reissue did not rotate the password exactly to the new one")
	}
	reissueReplay, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, studentID, opID(2), "Noor-AnotherPass4")
	if err != nil {
		t.Fatal(err)
	}
	if !reissueReplay.Replayed || reissueReplay.GeneratedPassword != "" ||
		reissueReplay.CredentialState != org.CredentialGeneratedUndelivered {
		t.Fatalf("reissueReplay=%+v", reissueReplay)
	}
	if err := db.QueryRow(ctx, `SELECT password_hash FROM users WHERE id=$1::uuid`, studentID).Scan(&passwordHash); err != nil {
		t.Fatal(err)
	}
	if !security.VerifyPassword(passwordHash, "Noor-ReissuedPass3") {
		t.Fatal("reissue replay rotated the password again")
	}

	// 5. Ack marks delivery; replaying the original add then reports
	// delivered instead of triggering another rotation.
	state, err := repo.AckGeneratedStudentPassword(ctx, director, school, studentID, opID(2))
	if err != nil || state != org.CredentialGeneratedDelivered {
		t.Fatalf("ack state=%q err=%v", state, err)
	}
	if state, err = repo.AckGeneratedStudentPassword(ctx, director, school, studentID, opID(2)); err != nil ||
		state != org.CredentialGeneratedDelivered {
		t.Fatalf("second ack state=%q err=%v", state, err)
	}
	afterAck, err := repo.DirectorAddStudent(ctx, director, school, replayWrite)
	if err != nil {
		t.Fatal(err)
	}
	if afterAck.CredentialState != org.CredentialGeneratedDelivered || afterAck.GeneratedPassword != "" {
		t.Fatalf("afterAck=%+v", afterAck)
	}

	// 6. Provided-password rows replay only with the same password.
	provided := org.DirectorStudentCreate{
		Name: "طالب بكلمة", Email: "r4-provided-" + suffix + "@example.invalid",
		Password: "ProvidedPass123", ClassID: classID,
		OperationID: opID(3), PasswordMode: org.PasswordModeProvided,
	}
	if _, err := repo.DirectorAddStudent(ctx, director, school, provided); err != nil {
		t.Fatal(err)
	}
	providedReplay, err := repo.DirectorAddStudent(ctx, director, school, provided)
	if err != nil || !providedReplay.Replayed || providedReplay.CredentialState != org.CredentialProvided {
		t.Fatalf("providedReplay=%+v err=%v", providedReplay, err)
	}
	wrong := provided
	wrong.Password = "WrongPass12345"
	if _, err := repo.DirectorAddStudent(ctx, director, school, wrong); !errors.Is(err, org.ErrConflict) {
		t.Fatalf("provided mismatch err=%v, want conflict", err)
	}
	// A generated-mode import of that pre-existing account invents no
	// credential, and reissue refuses to hijack its chosen password.
	linkGenerated := provided
	linkGenerated.Password = "Noor-ShouldNotApply5"
	linkGenerated.OperationID = opID(4)
	linkGenerated.PasswordMode = org.PasswordModeGenerated
	linked, err := repo.DirectorAddStudent(ctx, director, school, linkGenerated)
	if err != nil {
		t.Fatal(err)
	}
	if linked.Created || linked.CredentialState != org.CredentialExistingAccount || linked.GeneratedPassword != "" {
		t.Fatalf("linked=%+v", linked)
	}
	if _, err := repo.ReissueGeneratedStudentPassword(ctx, director, school, linked.Student.StudentID, opID(5), "Noor-HijackPass6"); !errors.Is(err, org.ErrConflict) {
		t.Fatalf("reissue of provided account err=%v, want conflict", err)
	}

	// 7. Parent weekly-report operation: snapshot claim, completion, and
	// replay return the stored result; campaign parts dedupe by key.
	parentsRepo := parentsrepo.NewRepository(db)
	bodies := []string{"جزء أول " + suffix, "جزء ثانٍ " + suffix}
	operation, err := parentsRepo.ClaimWeeklyReportOperation(ctx, parent, opID(6), bodies, 55)
	if err != nil {
		t.Fatal(err)
	}
	if operation.Completed || len(operation.Bodies) != 2 {
		t.Fatalf("operation=%+v", operation)
	}
	// A competing claim with different bodies keeps the first snapshot.
	competing, err := parentsRepo.ClaimWeeklyReportOperation(ctx, parent, opID(6), []string{"مختلف"}, 1)
	if err != nil {
		t.Fatal(err)
	}
	if len(competing.Bodies) != 2 || competing.Bodies[0] != bodies[0] {
		t.Fatalf("competing claim replaced snapshot: %+v", competing)
	}
	result := parents.WeeklyReportSendResult{
		OK: true, OperationID: opID(6), CampaignID: "campaign-" + suffix,
		Recipients: 1, Created: 2, Parts: 2, StudentsReported: 55,
	}
	if err := parentsRepo.CompleteWeeklyReportOperation(ctx, parent, opID(6), result); err != nil {
		t.Fatal(err)
	}
	stored, found, err := parentsRepo.WeeklyReportOperationByID(ctx, parent, opID(6))
	if err != nil || !found || !stored.Completed || stored.Result.Created != 2 {
		t.Fatalf("stored=%+v found=%v err=%v", stored, found, err)
	}

	comm := commrepo.New(db)
	partKey := fmt.Sprintf("parent-weekly-manual:%s:%s:part-1", parent, opID(6))
	command := communication.CampaignCommand{
		IdempotencyKey:     partKey,
		RequestFingerprint: strings.Repeat("a", 64),
		Message: communication.CampaignMessage{
			Title: "ملخص التقرير الأسبوعي للأبناء (1/2)", Body: bodies[0],
			Channels: []communication.Channel{communication.ChannelInApp},
		},
		Recipients: []communication.CampaignRecipient{{UserID: parent, Name: "ولي R4"}},
	}
	first, err := comm.CreateCampaign(ctx, command)
	if err != nil {
		t.Fatal(err)
	}
	second, err := comm.CreateCampaign(ctx, command)
	if err != nil {
		t.Fatal(err)
	}
	if first.Reused || !second.Reused || first.CampaignID != second.CampaignID {
		t.Fatalf("campaign dedupe first=%+v second=%+v", first, second)
	}
	var deliveries int
	if err := db.QueryRow(ctx, `SELECT count(*)::int FROM notification_deliveries WHERE campaign_id=$1::uuid`, first.CampaignID).Scan(&deliveries); err != nil {
		t.Fatal(err)
	}
	if deliveries != 1 {
		t.Fatalf("deliveries=%d, want exactly 1 after resume", deliveries)
	}
	exec(`SELECT 1`)
}
