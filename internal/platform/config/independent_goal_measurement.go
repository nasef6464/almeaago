package config

import (
	"encoding/json"
	"errors"
	"io"
	"net/netip"
	"regexp"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
)

type IndependentGoalMeasurementShadow struct {
	GoalID  string
	Version string
	From    time.Time
	Until   time.Time
	Minimum int
}

var independentGoalUUID = regexp.MustCompile("(?i)^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")

func loadIndependentGoalMeasurementShadow(raw, environment, dsn string) (IndependentGoalMeasurementShadow, error) {
	if strings.TrimSpace(raw) == "" {
		return IndependentGoalMeasurementShadow{}, nil
	}
	invalid := errors.New("INDEPENDENT_GOAL_MEASUREMENT_SHADOW requires development, loopback PostgreSQL, and a valid fixed goal, UTC start date and minimum")
	if environment != "development" {
		return IndependentGoalMeasurementShadow{}, invalid
	}
	db, err := pgx.ParseConfig(dsn)
	if err != nil || !independentGoalLoopback(db.Host) {
		return IndependentGoalMeasurementShadow{}, invalid
	}
	for _, fallback := range db.Fallbacks {
		if !independentGoalLoopback(fallback.Host) {
			return IndependentGoalMeasurementShadow{}, invalid
		}
	}
	var input struct {
		GoalID  string `json:"goalId"`
		Version string `json:"version"`
		From    string `json:"from"`
		Minimum int    `json:"minimum"`
	}
	decoder := json.NewDecoder(strings.NewReader(raw))
	decoder.DisallowUnknownFields()
	var trailing json.RawMessage
	if decoder.Decode(&input) != nil || decoder.Decode(&trailing) != io.EOF {
		return IndependentGoalMeasurementShadow{}, invalid
	}
	from, err := time.Parse(time.DateOnly, input.From)
	if err != nil || !independentGoalUUID.MatchString(input.GoalID) || input.Version == "" ||
		strings.TrimSpace(input.Version) != input.Version || len([]rune(input.Version)) > 128 ||
		strings.IndexFunc(input.Version, unicode.IsControl) >= 0 || input.Minimum < 2 {
		return IndependentGoalMeasurementShadow{}, invalid
	}
	return IndependentGoalMeasurementShadow{
		GoalID: strings.ToLower(input.GoalID), Version: input.Version, From: from, Until: from.AddDate(0, 0, 28), Minimum: input.Minimum,
	}, nil
}

func independentGoalLoopback(host string) bool {
	address, err := netip.ParseAddr(host)
	return host == "localhost" || (err == nil && address.IsLoopback())
}
