package domain

import (
	"encoding/json"
	"errors"
	"math"
	"strings"
	"testing"
	"time"
)

func calibrationFixture() (CalibrationManifest, []CalibrationObservation) {
	at := time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC)
	threshold := 0.5
	m := CalibrationManifest{ModelVersion: "model-1", GoalVersion: "goal-1", OutcomeVersion: "binary-1", PolicyVersion: "backtest-1", TrainingDataRevision: "train-fixture", DataRevision: "fixture",
		OutcomeSource: CalibrationVerifiedInternal, HoldoutDesign: CalibrationFutureNewSchools, TrainingEndedAt: at, EvaluatedAt: at.AddDate(0, 1, 0),
		TrainingLearnerIDs: []string{"training-learner"}, TrainingSchoolIDs: []string{"training-school"}, Threshold: &threshold,
		ReliabilityBins: 2, MinSubgroupObservations: 4, MinSubgroupPerOutcome: 2}
	obs := []CalibrationObservation{}
	for i, p := range []float64{0.1, 0.9, 0.7, 0.4} {
		prediction := p
		outcome := i == 1 || i == 3
		obs = append(obs, CalibrationObservation{ObservationID: "row-" + string(rune('a'+i)), LearnerID: "learner-" + string(rune('a'+i)), SchoolID: "holdout-school", SubgroupID: "group-a",
			ModelVersion: m.ModelVersion, GoalVersion: m.GoalVersion, OutcomeVersion: m.OutcomeVersion, OutcomeSource: m.OutcomeSource,
			PredictedAt: at.AddDate(0, 0, 1), OutcomeAt: at.AddDate(0, 0, 2), Probability: &prediction, Outcome: &outcome})
	}
	return m, obs
}
func requireCalibrationNumber(t *testing.T, p *float64, want float64) {
	t.Helper()
	if p == nil || math.Abs(*p-want) > 1e-12 {
		t.Fatalf("number %v != %v", p, want)
	}
}
func TestCalibrationKnownBrierReliabilityAndOperatingPoint(t *testing.T) {
	m, obs := calibrationFixture()
	result, err := EvaluateCalibrationBacktest(m, obs)
	if err != nil {
		t.Fatal(err)
	}
	s := result.Summary
	requireCalibrationNumber(t, s.BrierScore, .2175)
	if s.Observations != 4 || s.ActualPositive != 2 || s.ActualNegative != 2 || s.PredictedPositive != 2 || s.PredictedNegative != 2 ||
		s.TruePositive != 1 || s.FalsePositive != 1 || s.TrueNegative != 1 || s.FalseNegative != 1 {
		t.Fatalf("confusion counts: %+v", s)
	}
	requireCalibrationNumber(t, s.Sensitivity, .5)
	requireCalibrationNumber(t, s.Specificity, .5)
	requireCalibrationNumber(t, s.FalseReadyFraction, .5)
	requireCalibrationNumber(t, s.FalsePositiveRate, .5)
	low, high := result.Reliability[0], result.Reliability[1]
	if low.Lower != 0 || low.Upper != .5 || high.Lower != .5 || high.Upper != 1 || low.Observations != 2 || high.Observations != 2 {
		t.Fatalf("bin bounds/denominators: %+v", result.Reliability)
	}
	requireCalibrationNumber(t, low.MeanPrediction, .25)
	requireCalibrationNumber(t, low.ObservedFraction, .5)
	requireCalibrationNumber(t, high.MeanPrediction, .8)
	requireCalibrationNumber(t, high.ObservedFraction, .5)
	if result.ValidatedForReadiness || len(result.Subgroups) != 1 || result.Subgroups[0].SubgroupID != "group-a" {
		t.Fatalf("diagnostic only: %+v", result)
	}
}
func TestCalibrationNullableDenominatorsAndBinBoundary(t *testing.T) {
	m, obs := calibrationFixture()
	zero, one, half := 0.0, 1.0, .5
	no := false
	obs[0].Probability = &zero
	obs[0].Outcome = &no
	obs[1].Probability = &one
	obs[1].Outcome = &no
	obs[2].Probability = &half
	obs[2].Outcome = &no
	result, err := EvaluateCalibrationBacktest(m, obs[:3])
	if err != nil {
		t.Fatal(err)
	}
	s := result.Summary
	if s.Sensitivity != nil || s.ActualPositive != 0 || s.PredictedPositive != 2 || result.Reliability[1].Observations != 2 {
		t.Fatalf("zero denominator/boundary: %+v", result)
	}
	requireCalibrationNumber(t, s.FalseReadyFraction, 1)
	requireCalibrationNumber(t, s.FalsePositiveRate, 2.0/3)
	result, err = EvaluateCalibrationBacktest(m, obs[:1])
	if err != nil || result.Summary.FalseReadyFraction != nil || result.Reliability[1].MeanPrediction != nil || result.Reliability[1].ObservedFraction != nil {
		t.Fatalf("empty bin/predictions: %+v %v", result, err)
	}
	result, err = EvaluateCalibrationBacktest(m, nil)
	if err != nil || result.Summary.BrierScore != nil || result.Summary.Sensitivity != nil || result.Summary.FalsePositiveRate != nil {
		t.Fatalf("empty holdout: %+v %v", result, err)
	}
}

func TestCalibrationRejectsNonIndependentAndMalformedInputs(t *testing.T) {
	type change func(*CalibrationManifest, []CalibrationObservation)
	tests := map[string]change{
		"case alias of training learner": func(m *CalibrationManifest, o []CalibrationObservation) {
			o[0].LearnerID = strings.ToUpper(m.TrainingLearnerIDs[0])
		},
		"case alias of duplicate observation": func(m *CalibrationManifest, o []CalibrationObservation) {
			o[1].ObservationID = strings.ToUpper(o[0].ObservationID)
		},
		"training learner":                func(m *CalibrationManifest, o []CalibrationObservation) { o[0].LearnerID = m.TrainingLearnerIDs[0] },
		"training school":                 func(m *CalibrationManifest, o []CalibrationObservation) { o[0].SchoolID = m.TrainingSchoolIDs[0] },
		"missing school in school design": func(m *CalibrationManifest, o []CalibrationObservation) { o[0].SchoolID = "" },
		"duplicate observation":           func(m *CalibrationManifest, o []CalibrationObservation) { o[1].ObservationID = o[0].ObservationID },
		"repeat learner":                  func(m *CalibrationManifest, o []CalibrationObservation) { o[1].LearnerID = o[0].LearnerID },
		"duplicate training manifest id": func(m *CalibrationManifest, o []CalibrationObservation) {
			m.TrainingLearnerIDs = append(m.TrainingLearnerIDs, m.TrainingLearnerIDs[0])
		},
		"same training and holdout data revision": func(m *CalibrationManifest, o []CalibrationObservation) { m.TrainingDataRevision = m.DataRevision },
		"missing training ids":                    func(m *CalibrationManifest, o []CalibrationObservation) { m.TrainingLearnerIDs = nil },
		"prediction before training cutoff":       func(m *CalibrationManifest, o []CalibrationObservation) { o[0].PredictedAt = m.TrainingEndedAt },
		"outcome before forecast":                 func(m *CalibrationManifest, o []CalibrationObservation) { o[0].OutcomeAt = o[0].PredictedAt },
		"future outcome": func(m *CalibrationManifest, o []CalibrationObservation) {
			o[0].OutcomeAt = m.EvaluatedAt.Add(time.Second)
		},
		"missing prediction":       func(m *CalibrationManifest, o []CalibrationObservation) { o[0].Probability = nil },
		"missing verified outcome": func(m *CalibrationManifest, o []CalibrationObservation) { o[0].Outcome = nil },
		"negative probability":     func(m *CalibrationManifest, o []CalibrationObservation) { p := -.001; o[0].Probability = &p },
		"probability above one":    func(m *CalibrationManifest, o []CalibrationObservation) { p := 1.001; o[0].Probability = &p },
		"NaN probability":          func(m *CalibrationManifest, o []CalibrationObservation) { p := math.NaN(); o[0].Probability = &p },
		"infinite probability":     func(m *CalibrationManifest, o []CalibrationObservation) { p := math.Inf(1); o[0].Probability = &p },
		"implicit threshold":       func(m *CalibrationManifest, o []CalibrationObservation) { m.Threshold = nil },
		"mixed model":              func(m *CalibrationManifest, o []CalibrationObservation) { o[0].ModelVersion = "model-2" },
		"mixed goal":               func(m *CalibrationManifest, o []CalibrationObservation) { o[0].GoalVersion = "goal-2" },
		"mixed outcome":            func(m *CalibrationManifest, o []CalibrationObservation) { o[0].OutcomeVersion = "outcome-2" },
		"self report":              func(m *CalibrationManifest, o []CalibrationObservation) { o[0].OutcomeSource = "self_reported" },
		"unknown source manifest":  func(m *CalibrationManifest, o []CalibrationObservation) { m.OutcomeSource = "unknown" },
		"unsafe subgroup alias":    func(m *CalibrationManifest, o []CalibrationObservation) { o[0].SubgroupID = o[1].LearnerID },
	}
	for name, change := range tests {
		t.Run(name, func(t *testing.T) {
			m, o := calibrationFixture()
			change(&m, o)
			r, err := EvaluateCalibrationBacktest(m, o)
			if !errors.Is(err, ErrInvalidCalibration) || r.Summary.Observations != 0 {
				t.Fatalf("must reject entire batch: %+v %v", r, err)
			}
		})
	}
}
func TestCalibrationSubgroupsAreDescriptiveAndSuppressSmallOrUnknown(t *testing.T) {
	m, obs := calibrationFixture()
	add := func(id, group string, y bool) {
		x := obs[0]
		x.ObservationID = "extra-row-" + id
		x.LearnerID = "extra-learner-" + id
		x.SubgroupID = group
		x.Outcome = &y
		obs = append(obs, x)
	}
	add("1", "small-hidden", true)
	add("2", "", false)
	for i := 0; i < 4; i++ {
		add(string(rune('3'+i)), "no-negative-events", true)
	}
	report, err := EvaluateCalibrationBacktest(m, obs)
	if err != nil || report.UnknownSubgroupObservations != 1 || report.SuppressedSubgroups != 2 || len(report.Subgroups) != 1 || report.Subgroups[0].SubgroupID != "group-a" {
		t.Fatalf("subgroup policy: %+v %v", report, err)
	}
	bytes, err := json.Marshal(report)
	if err != nil {
		t.Fatal(err)
	}
	for _, private := range []string{"small-hidden", "no-negative-events", "extra-learner", "training-learner", "row-a", "holdout-school"} {
		if strings.Contains(string(bytes), private) {
			t.Fatalf("private/suppressed subgroup identifier escaped: %q", private)
		}
	}
	// Explicit learner-only temporal split does not assert school separation.
	m.HoldoutDesign = CalibrationFutureNewLearners
	obs[0].SchoolID = m.TrainingSchoolIDs[0]
	if report, err = EvaluateCalibrationBacktest(m, obs); err != nil || report.HoldoutDesign != CalibrationFutureNewLearners || report.ValidatedForReadiness {
		t.Fatalf("learner-only design not distinguished: %+v %v", report, err)
	}
}
