package postgres

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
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
		CREATE TEMP TABLE users(id uuid PRIMARY KEY, status text NOT NULL);
		CREATE TEMP TABLE user_roles(user_id uuid NOT NULL, role text NOT NULL);
		CREATE TEMP TABLE paths(id uuid PRIMARY KEY, status text NOT NULL);
		CREATE TEMP TABLE subjects(id uuid PRIMARY KEY, path_id uuid NOT NULL, status text NOT NULL);
		CREATE TEMP TABLE content_trainer_path_scopes(user_id uuid NOT NULL, path_id uuid NOT NULL);
		CREATE TEMP TABLE content_trainer_subject_scopes(user_id uuid NOT NULL, subject_id uuid NOT NULL);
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
}
