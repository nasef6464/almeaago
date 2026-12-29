package domain

import (
	"errors"
	"math"
	"sort"
	"strings"
	"time"
	"unicode"
)

// CalibrationBacktest is an offline, descriptive evaluator of supplied
// predictions. It does not fit a model, infer learner readiness, publish
// predictions, or establish scientific calibration by itself.
var ErrInvalidCalibration = errors.New("invalid or non-independent calibration holdout")
var ErrCalibrationLimit = errors.New("calibration input exceeds offline evaluator bounds")

const (
	calibrationMaxTrainingIDs = 100000
	calibrationMaxHoldout     = 10000
)

type CalibrationHoldoutDesign string

const (
	CalibrationFutureNewLearners CalibrationHoldoutDesign = "future_new_learners"
	CalibrationFutureNewSchools  CalibrationHoldoutDesign = "future_new_schools"
)

type CalibrationOutcomeSource string

const (
	CalibrationVerifiedInternal CalibrationOutcomeSource = "verified_internal"
	CalibrationVerifiedExternal CalibrationOutcomeSource = "verified_external"
)

// Every version and outcome definition is explicit, and predictions are scored
// against the exact same binary outcome only. A threshold is supplied for
// retrospective diagnostic operating-point metrics, not a readiness decision.
type CalibrationManifest struct {
	ModelVersion, GoalVersion, OutcomeVersion, PolicyVersion, TrainingDataRevision, DataRevision string
	OutcomeSource                                                                                CalibrationOutcomeSource
	HoldoutDesign                                                                                CalibrationHoldoutDesign
	TrainingEndedAt, EvaluatedAt                                                                 time.Time
	TrainingLearnerIDs, TrainingSchoolIDs                                                        []string
	Threshold                                                                                    *float64
	ReliabilityBins                                                                              int
	MinSubgroupObservations, MinSubgroupPerOutcome                                               int
}

type CalibrationObservation struct {
	ObservationID, LearnerID, SchoolID, SubgroupID string
	ModelVersion, GoalVersion, OutcomeVersion      string
	OutcomeSource                                  CalibrationOutcomeSource
	PredictedAt, OutcomeAt                         time.Time
	Probability                                    *float64 // nil is missing, not a zero prediction
	Outcome                                        *bool    // nil is unverified/missing, not a negative outcome
}

type CalibrationSummary struct {
	Observations, ActualPositive, ActualNegative, PredictedPositive, PredictedNegative int
	TruePositive, FalsePositive, TrueNegative, FalseNegative                           int
	BrierScore                                                                         *float64
	Sensitivity                                                                        *float64 // true positives / actual positives
	Specificity                                                                        *float64 // true negatives / actual negatives
	FalseReadyFraction                                                                 *float64 // false positives / predicted positives
	FalsePositiveRate                                                                  *float64 // false positives / actual negatives
}

type CalibrationReliabilityBin struct {
	// Intervals [Lower, Upper), except the final bin includes 1.
	Lower, Upper                     float64
	Observations, OutcomesPositive   int
	MeanPrediction, ObservedFraction *float64
}

type CalibrationSubgroup struct {
	SubgroupID string
	Summary    CalibrationSummary
}

type CalibrationReport struct {
	ModelVersion, GoalVersion, OutcomeVersion, PolicyVersion, TrainingDataRevision, DataRevision string
	OutcomeSource                                                                                CalibrationOutcomeSource
	HoldoutDesign                                                                                CalibrationHoldoutDesign
	TrainingEndedAt, EvaluatedAt                                                                 time.Time
	Threshold                                                                                    float64
	MinSubgroupObservations, MinSubgroupPerOutcome                                               int
	Summary                                                                                      CalibrationSummary
	Reliability                                                                                  []CalibrationReliabilityBin
	Subgroups                                                                                    []CalibrationSubgroup
	UnknownSubgroupObservations, SuppressedSubgroups                                             int
	// Always false: a descriptive offline diagnostic is not proof of
	// calibrated readiness, subgroup equivalence, privacy or causal effects.
	ValidatedForReadiness bool
}

func calibrationIdentity(value string) bool {
	return value != "" && value == strings.TrimSpace(value) && len(value) <= 256 && strings.IndexFunc(value, unicode.IsControl) == -1
}

// Case-fold identifiers conservatively so alternate UUID casing cannot evade a holdout split.
func calibrationKey(value string) string { return strings.ToLower(value) }

func calibrationUnit(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0) && value >= 0 && value <= 1
}
func calibrationRate(n, d int) *float64 {
	if d == 0 {
		return nil
	}
	value := float64(n) / float64(d)
	return &value
}

type calibrationAccumulator struct {
	summary      CalibrationSummary
	squaredError float64
}

func (a *calibrationAccumulator) add(p float64, outcome bool, threshold float64) {
	s := &a.summary
	s.Observations++
	y := 0.0
	if outcome {
		s.ActualPositive++
		y = 1
	} else {
		s.ActualNegative++
	}
	if p >= threshold {
		s.PredictedPositive++
		if outcome {
			s.TruePositive++
		} else {
			s.FalsePositive++
		}
	} else {
		s.PredictedNegative++
		if outcome {
			s.FalseNegative++
		} else {
			s.TrueNegative++
		}
	}
	e := p - y
	a.squaredError += e * e
}
func (a calibrationAccumulator) summarize() CalibrationSummary {
	s := a.summary
	if s.Observations > 0 {
		value := a.squaredError / float64(s.Observations)
		s.BrierScore = &value
	}
	s.Sensitivity = calibrationRate(s.TruePositive, s.ActualPositive)
	s.Specificity = calibrationRate(s.TrueNegative, s.ActualNegative)
	s.FalseReadyFraction = calibrationRate(s.FalsePositive, s.PredictedPositive)
	s.FalsePositiveRate = calibrationRate(s.FalsePositive, s.ActualNegative)
	return s
}

// EvaluateCalibrationBacktest rejects an entire inconsistent batch instead
// of silently dropping invalid or overlapping observations. Training IDs
// and strict time ordering are both required. One row per held-out learner
// reduces repeated-person leakage; school-cluster dependence still needs
// separate scientific analysis. Input IDs never appear in returned reports
// except the approved subgroup labels that pass the policy gates.
func EvaluateCalibrationBacktest(manifest CalibrationManifest, observations []CalibrationObservation) (CalibrationReport, error) {
	empty := CalibrationReport{}
	if len(manifest.TrainingLearnerIDs) > calibrationMaxTrainingIDs || len(manifest.TrainingSchoolIDs) > calibrationMaxTrainingIDs || len(observations) > calibrationMaxHoldout {
		return empty, ErrCalibrationLimit
	}
	if !calibrationIdentity(manifest.ModelVersion) || !calibrationIdentity(manifest.GoalVersion) ||
		!calibrationIdentity(manifest.OutcomeVersion) || !calibrationIdentity(manifest.PolicyVersion) || !calibrationIdentity(manifest.TrainingDataRevision) || !calibrationIdentity(manifest.DataRevision) || manifest.TrainingDataRevision == manifest.DataRevision ||
		(manifest.OutcomeSource != CalibrationVerifiedInternal && manifest.OutcomeSource != CalibrationVerifiedExternal) ||
		(manifest.HoldoutDesign != CalibrationFutureNewLearners && manifest.HoldoutDesign != CalibrationFutureNewSchools) ||
		manifest.TrainingEndedAt.IsZero() || !manifest.EvaluatedAt.After(manifest.TrainingEndedAt) ||
		len(manifest.TrainingLearnerIDs) == 0 || manifest.Threshold == nil || !calibrationUnit(*manifest.Threshold) ||
		manifest.ReliabilityBins < 1 || manifest.ReliabilityBins > 20 ||
		manifest.MinSubgroupObservations < 2 || manifest.MinSubgroupObservations > calibrationMaxHoldout ||
		manifest.MinSubgroupPerOutcome < 1 || manifest.MinSubgroupPerOutcome > calibrationMaxHoldout {
		return empty, ErrInvalidCalibration
	}
	if manifest.HoldoutDesign == CalibrationFutureNewSchools && len(manifest.TrainingSchoolIDs) == 0 {
		return empty, ErrInvalidCalibration
	}
	trainingLearners := map[string]bool{}
	trainingSchools := map[string]bool{}
	for _, id := range manifest.TrainingLearnerIDs {
		if !calibrationIdentity(id) || trainingLearners[calibrationKey(id)] {
			return empty, ErrInvalidCalibration
		}
		trainingLearners[calibrationKey(id)] = true
	}
	for _, id := range manifest.TrainingSchoolIDs {
		if !calibrationIdentity(id) || trainingSchools[calibrationKey(id)] {
			return empty, ErrInvalidCalibration
		}
		trainingSchools[calibrationKey(id)] = true
	}
	result := CalibrationReport{
		ModelVersion: manifest.ModelVersion, GoalVersion: manifest.GoalVersion, OutcomeVersion: manifest.OutcomeVersion,
		PolicyVersion: manifest.PolicyVersion, TrainingDataRevision: manifest.TrainingDataRevision, DataRevision: manifest.DataRevision, OutcomeSource: manifest.OutcomeSource,
		HoldoutDesign: manifest.HoldoutDesign, TrainingEndedAt: manifest.TrainingEndedAt.UTC(), EvaluatedAt: manifest.EvaluatedAt.UTC(),
		Threshold: *manifest.Threshold, MinSubgroupObservations: manifest.MinSubgroupObservations, MinSubgroupPerOutcome: manifest.MinSubgroupPerOutcome,
		Reliability: make([]CalibrationReliabilityBin, manifest.ReliabilityBins), Subgroups: []CalibrationSubgroup{},
	}
	binPrediction := make([]float64, manifest.ReliabilityBins)
	for i := range result.Reliability {
		result.Reliability[i].Lower = float64(i) / float64(manifest.ReliabilityBins)
		result.Reliability[i].Upper = float64(i+1) / float64(manifest.ReliabilityBins)
	}
	seenRows, seenLearners, seenSchools := map[string]bool{}, map[string]bool{}, map[string]bool{}
	groups := map[string]*calibrationAccumulator{}
	var all calibrationAccumulator
	for _, row := range observations {
		rowKey, learnerKey, schoolKey, groupKey := calibrationKey(row.ObservationID), calibrationKey(row.LearnerID), calibrationKey(row.SchoolID), calibrationKey(row.SubgroupID)
		if !calibrationIdentity(row.ObservationID) || !calibrationIdentity(row.LearnerID) || seenRows[rowKey] || seenLearners[learnerKey] || trainingLearners[learnerKey] ||
			row.ModelVersion != manifest.ModelVersion || row.GoalVersion != manifest.GoalVersion || row.OutcomeVersion != manifest.OutcomeVersion || row.OutcomeSource != manifest.OutcomeSource ||
			!row.PredictedAt.After(manifest.TrainingEndedAt) || !row.OutcomeAt.After(row.PredictedAt) || row.OutcomeAt.After(manifest.EvaluatedAt) ||
			row.Probability == nil || !calibrationUnit(*row.Probability) || row.Outcome == nil ||
			(row.SchoolID != "" && !calibrationIdentity(row.SchoolID)) || (row.SubgroupID != "" && !calibrationIdentity(row.SubgroupID)) {
			return empty, ErrInvalidCalibration
		}
		if manifest.HoldoutDesign == CalibrationFutureNewSchools && (!calibrationIdentity(row.SchoolID) || trainingSchools[schoolKey]) {
			return empty, ErrInvalidCalibration
		}
		// Never accept subgroup labels that directly duplicate known private IDs.
		if row.SubgroupID != "" && (groupKey == learnerKey || groupKey == rowKey || groupKey == schoolKey || trainingLearners[groupKey] || trainingSchools[groupKey]) {
			return empty, ErrInvalidCalibration
		}
		seenRows[rowKey] = true
		seenLearners[learnerKey] = true
		if schoolKey != "" {
			seenSchools[schoolKey] = true
		}
		p, y := *row.Probability, *row.Outcome
		all.add(p, y, result.Threshold)
		bin := min(manifest.ReliabilityBins-1, sort.Search(manifest.ReliabilityBins, func(i int) bool { return p < result.Reliability[i].Upper }))
		result.Reliability[bin].Observations++
		binPrediction[bin] += p
		if y {
			result.Reliability[bin].OutcomesPositive++
		}
		if row.SubgroupID == "" {
			result.UnknownSubgroupObservations++
			continue
		}
		if groups[groupKey] == nil {
			groups[groupKey] = &calibrationAccumulator{}
		}
		groups[groupKey].add(p, y, result.Threshold)
	}
	result.Summary = all.summarize()
	for i := range result.Reliability {
		bin := &result.Reliability[i]
		if bin.Observations > 0 {
			mean := binPrediction[i] / float64(bin.Observations)
			bin.MeanPrediction = &mean
			bin.ObservedFraction = calibrationRate(bin.OutcomesPositive, bin.Observations)
		}
	}
	keys := make([]string, 0, len(groups))
	for group := range groups {
		keys = append(keys, group)
	}
	sort.Strings(keys)
	for _, group := range keys {
		// Cross-observation identifier aliases must also fail closed.
		if seenRows[group] || seenLearners[group] || seenSchools[group] {
			return empty, ErrInvalidCalibration
		}
		summary := groups[group].summary
		// This is only an offline computational gate, not PDPL small-cell
		// release approval or a statistical power/fairness determination.
		if summary.Observations < manifest.MinSubgroupObservations ||
			summary.ActualPositive < manifest.MinSubgroupPerOutcome ||
			summary.ActualNegative < manifest.MinSubgroupPerOutcome {
			result.SuppressedSubgroups++
			continue
		}
		result.Subgroups = append(result.Subgroups, CalibrationSubgroup{SubgroupID: group, Summary: groups[group].summarize()})
	}
	return result, nil
}
