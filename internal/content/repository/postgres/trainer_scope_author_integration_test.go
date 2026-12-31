package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	content "github.com/nasef6464/almeaago/internal/content/domain"
	operations "github.com/nasef6464/almeaago/internal/operations/domain"
)

func TestTrainerScopeCanAuthorRequiresSubjectInActivePathPostgres(t *testing.T) {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL required; Database CI applies public migrations")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	const (
		teacher               = "31000000-0000-4000-8000-000000000001"
		subjectTeacher        = "31000000-0000-4000-8000-000000000002"
		path1                 = "31000000-0000-4000-8000-000000000011"
		path2                 = "31000000-0000-4000-8000-000000000012"
		path3Inactive         = "31000000-0000-4000-8000-000000000013"
		subject1              = "31000000-0000-4000-8000-000000000021"
		subject2              = "31000000-0000-4000-8000-000000000022"
		subjectInactive       = "31000000-0000-4000-8000-000000000023"
		subjectOnInactivePath = "31000000-0000-4000-8000-000000000024"
		unknownSubject        = "31000000-0000-4000-8000-000000000029"
	)
	_, err = db.Exec(ctx, `
		CREATE TEMP TABLE content_trainer_permissions(user_id uuid PRIMARY KEY, permissions jsonb NOT NULL, updated_by uuid, updated_at timestamptz);
 CREATE TEMP TABLE users(id uuid PRIMARY KEY, status text NOT NULL);
		CREATE TEMP TABLE user_roles(user_id uuid NOT NULL, role text NOT NULL);
		CREATE TEMP TABLE paths(id uuid PRIMARY KEY, status text NOT NULL);
		CREATE TEMP TABLE subjects(id uuid PRIMARY KEY, path_id uuid NOT NULL, status text NOT NULL);
		CREATE TEMP TABLE content_trainer_path_scopes(user_id uuid NOT NULL, path_id uuid NOT NULL,created_by uuid);
		CREATE TEMP TABLE content_trainer_subject_scopes(user_id uuid NOT NULL, subject_id uuid NOT NULL,created_by uuid);
		INSERT INTO users VALUES ('`+teacher+`','active'), ('`+subjectTeacher+`','active');
		INSERT INTO user_roles VALUES ('`+teacher+`','teacher'), ('`+subjectTeacher+`','teacher');
		INSERT INTO paths VALUES ('`+path1+`','active'), ('`+path2+`','active'), ('`+path3Inactive+`','inactive');
		INSERT INTO subjects VALUES
			('`+subject1+`','`+path1+`','active'),
			('`+subject2+`','`+path2+`','active'),
			('`+subjectInactive+`','`+path1+`','inactive'),
			('`+subjectOnInactivePath+`','`+path3Inactive+`','active');
		INSERT INTO content_trainer_path_scopes VALUES ('`+teacher+`','`+path1+`'), ('`+teacher+`','`+path3Inactive+`');
		INSERT INTO content_trainer_subject_scopes VALUES ('`+subjectTeacher+`','`+subject2+`');
	`)
	if err != nil {
		t.Fatal(err)
	}
	repo := New(db, nil)
	cases := []struct {
		name           string
		userID, pathID string
		subjectID      string
		want           bool
	}{
		{"path scope with active subject in same path", teacher, path1, subject1, true},
		{"path scope cannot use subject from another path", teacher, path1, subject2, false},
		{"path scope cannot use inactive subject", teacher, path1, subjectInactive, false},
		{"path scope cannot use active subject on inactive path", teacher, path3Inactive, subjectOnInactivePath, false},
		{"path scope cannot use unknown subject", teacher, path1, unknownSubject, false},
		{"subject scope with active subject in its path", subjectTeacher, path2, subject2, true},
		{"subject scope cannot use the wrong path", subjectTeacher, path1, subject2, false},
	}
	for _, tc := range cases {
		got, err := repo.CanAuthor(ctx, tc.userID, tc.pathID, tc.subjectID)
		if err != nil {
			t.Fatalf("%s: %v", tc.name, err)
		}
		if got != tc.want {
			t.Fatalf("%s: CanAuthor() = %v, want %v", tc.name, got, tc.want)
		}
	}
	check := func(who, path, subject string, want bool) {
		t.Helper()
		got, err := repo.CanReviewQuestions(ctx, who, path, subject)
		if err != nil || got != want {
			t.Fatalf("review %s %s %s: got %v want %v err %v", who, path, subject, got, want, err)
		}
	}
	check(teacher, path1, subject1, false)
	writer := New(db, trainerGrantAudit{})
	grant := content.TrainerPermissions{ManageQuestions: true, CanPublish: true}
	if _, err := writer.SetTrainerScope(ctx, subjectTeacher, teacher, []string{path1}, nil, &grant); err != nil {
		t.Fatal(err)
	}
	check(teacher, path1, subject1, true)
	check(teacher, path1, subject2, false)
	check(teacher, path1, subjectInactive, false)
	check(subjectTeacher, path2, subject2, false)
	courseOnly := content.TrainerPermissions{ManageCourses: true, ManageLessons: true}
	// Missing audit writer must roll back both assignments and rights.
	if _, err := repo.SetTrainerScope(ctx, subjectTeacher, teacher, nil, []string{subject2}, &courseOnly); err == nil {
		t.Fatal("expected audit failure")
	}
	check(teacher, path1, subject1, true)
	if _, err := writer.SetTrainerScope(ctx, subjectTeacher, teacher, nil, []string{subject2}, &courseOnly); err != nil {
		t.Fatal(err)
	}
	check(teacher, path1, subject1, false)
	check(teacher, path2, subject2, false)
	scope, err := repo.GetTrainerScope(ctx, teacher)
	if err != nil || scope.Permissions != courseOnly || len(scope.SubjectIDs) != 1 || scope.SubjectIDs[0] != subject2 || len(scope.PathIDs) != 0 {
		t.Fatalf("reload: %+v %v", scope, err)
	}
	if _, err := writer.SetTrainerScope(ctx, subjectTeacher, teacher, nil, []string{subject2}, &grant); err != nil {
		t.Fatal(err)
	}
	check(teacher, path2, subject2, true)
	grant.CanPublish = false
	if _, err := writer.SetTrainerScope(ctx, subjectTeacher, teacher, nil, []string{subject2}, &grant); err != nil {
		t.Fatal(err)
	}
	check(teacher, path2, subject2, false)
}

type trainerGrantAudit struct{}

func (trainerGrantAudit) WriteTx(context.Context, pgx.Tx, operations.AuditEvent) error { return nil }
