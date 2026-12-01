package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	"github.com/nasef6464/almeaago/internal/learning/repository/postgres"
)

func run(ctx context.Context, input io.Reader, output io.Writer, usePostgres bool) error {
	decoder := json.NewDecoder(input)
	decoder.DisallowUnknownFields()
	var snapshot learning.GoalReadinessInput
	if err := decoder.Decode(&snapshot); err != nil {
		return fmt.Errorf("decode goal snapshot: %w", err)
	}
	if err := decoder.Decode(new(json.RawMessage)); !errors.Is(err, io.EOF) {
		return errors.New("expected exactly one goal snapshot")
	}

	if usePostgres && len(snapshot.Evidence) != 0 {
		return errors.New("a PostgreSQL run requires an input without evidence rows")
	}
	result, err := learning.EvaluateGoalReadiness(snapshot)
	if err != nil {
		return err
	}
	if usePostgres {
		snapshot.Evidence, err = readEvidence(ctx, snapshot)
		if err != nil {
			return err
		}
		result, err = learning.EvaluateGoalReadiness(snapshot)
		if err != nil {
			return err
		}
	}
	encoder := json.NewEncoder(output)
	encoder.SetIndent("", "  ")
	return encoder.Encode(result)
}

func readEvidence(ctx context.Context, input learning.GoalReadinessInput) ([]learning.GoalSkillEvidence, error) {
	dsn := os.Getenv("GOAL_COVERAGE_DATABASE_URL")
	if dsn == "" {
		return nil, errors.New("GOAL_COVERAGE_DATABASE_URL is required for a PostgreSQL run")
	}
	cfg, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return nil, errors.New("invalid GOAL_COVERAGE_DATABASE_URL")
	}
	cfg.MaxConns = 1
	cfg.ConnConfig.RuntimeParams["default_transaction_read_only"] = "on"
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	db, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}
	defer db.Close()
	return postgres.New(db).ReadGoalSkillEvidence(ctx, input)
}

func main() {
	usePostgres := flag.Bool("postgres", false, "use read-only evidence from GOAL_COVERAGE_DATABASE_URL")
	flag.Parse()
	if err := run(context.Background(), os.Stdin, os.Stdout, *usePostgres); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
