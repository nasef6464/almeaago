package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/netip"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	"github.com/nasef6464/almeaago/internal/learning/repository/postgres"
)

func run(ctx context.Context, input io.Reader, output io.Writer, usePostgres, published bool) error {
	decoder := json.NewDecoder(input)
	decoder.DisallowUnknownFields()
	var snapshot learning.GoalReadinessInput
	if err := decoder.Decode(&snapshot); err != nil {
		return fmt.Errorf("decode goal snapshot: %w", err)
	}
	if err := decoder.Decode(new(json.RawMessage)); !errors.Is(err, io.EOF) {
		return errors.New("expected exactly one goal snapshot")
	}

	encoder := json.NewEncoder(output)
	encoder.SetIndent("", "  ")
	if published {
		if len(snapshot.Evidence) != 0 || len(snapshot.Goal.Skills) != 0 || snapshot.Goal.PathID != "" ||
			snapshot.Policy != (learning.GoalReadinessPolicy{}) {
			return errors.New("published comparison accepts a goal ID and version without scope, policy, skills or evidence overrides")
		}
		if snapshot.StudentID == "" || snapshot.Goal.ID == "" || snapshot.Goal.Version == "" ||
			snapshot.DataRevision == "" || snapshot.EvaluatedAt.IsZero() {
			return learning.ErrInvalidGoalReadiness
		}
		ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
		defer cancel()
		db, err := openReadOnly(ctx)
		if err != nil {
			return err
		}
		defer db.Close()
		result, err := postgres.New(db).ComparePublishedCoverageGoal(ctx, snapshot)
		if err != nil {
			return err
		}
		return encoder.Encode(result)
	}

	if usePostgres && len(snapshot.Evidence) != 0 {
		return errors.New("a PostgreSQL run requires an input without evidence rows")
	}
	result, err := learning.EvaluateGoalReadiness(snapshot)
	if err != nil {
		return err
	}
	if usePostgres {
		ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
		defer cancel()
		db, err := openReadOnly(ctx)
		if err != nil {
			return err
		}
		defer db.Close()
		snapshot.Evidence, err = postgres.New(db).ReadGoalSkillEvidence(ctx, snapshot)
		if err != nil {
			return err
		}
		result, err = learning.EvaluateGoalReadiness(snapshot)
		if err != nil {
			return err
		}
	}
	return encoder.Encode(result)
}

func openReadOnly(ctx context.Context) (*pgxpool.Pool, error) {
	dsn := os.Getenv("GOAL_COVERAGE_DATABASE_URL")
	if dsn == "" {
		return nil, errors.New("GOAL_COVERAGE_DATABASE_URL is required for a PostgreSQL run")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return nil, errors.New("invalid GOAL_COVERAGE_DATABASE_URL")
	}
	local := func(host string) bool {
		ip, err := netip.ParseAddr(host)
		return host == "localhost" || err == nil && ip.IsLoopback()
	}
	if !local(cfg.ConnConfig.Host) {
		return nil, errors.New("goal coverage requires a loopback PostgreSQL host")
	}
	for _, fallback := range cfg.ConnConfig.Fallbacks {
		if !local(fallback.Host) {
			return nil, errors.New("a non-local PostgreSQL fallback is not allowed")
		}
	}
	cfg.MaxConns = 1
	cfg.ConnConfig.RuntimeParams["default_transaction_read_only"] = "on"
	return pgxpool.NewWithConfig(ctx, cfg)
}

func main() {
	usePostgres := flag.Bool("postgres", false, "use read-only evidence from GOAL_COVERAGE_DATABASE_URL")
	published := flag.Bool("published", false, "compare a published goal revision with current path readiness")
	flag.Parse()
	if *usePostgres && *published {
		fmt.Fprintln(os.Stderr, "use either -postgres or -published")
		os.Exit(1)
	}
	if err := run(context.Background(), os.Stdin, os.Stdout, *usePostgres, *published); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
