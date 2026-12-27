package main

import (
	"context"
	"strings"
	"testing"
)

func TestGoalCoverageRejectsRemoteDatabase(t *testing.T) {
	t.Setenv("GOAL_COVERAGE_DATABASE_URL", "postgres://fixture@remote.invalid/test")
	pool, err := openReadOnly(context.Background())
	if pool != nil {
		pool.Close()
	}
	if err == nil || !strings.Contains(err.Error(), "loopback PostgreSQL host") {
		t.Fatalf("expected remote database to be rejected before connecting; got %v", err)
	}
}
