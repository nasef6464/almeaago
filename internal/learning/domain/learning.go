package domain

import (
	"math"
	"time"

	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

type EvidenceType string

const (
	EvidenceAssessment     EvidenceType = "assessment"
	EvidencePractice       EvidenceType = "practice"
	EvidenceRemediation    EvidenceType = "remediation"
	EvidenceMasteryReview  EvidenceType = "mastery_review"
	EvidenceSmartClassroom EvidenceType = "smart_classroom"
)

type SkillTransition struct {
	PathID         string `json:"pathId"`
	SubjectID      string `json:"subjectId"`
	SkillID        string `json:"skillId"`
	PreviousStatus string `json:"previousStatus"`
	NewStatus      string `json:"newStatus"`
}

type ApplyResult struct {
	InsertedEvidence    int               `json:"insertedEvidence"`
	AffectedSkills      int               `json:"affectedSkills"`
	MasteredTransitions []SkillTransition `json:"masteredTransitions,omitempty"`
}

type SkillProgress struct {
	PathID            string    `json:"pathId"`
	SubjectID         string    `json:"subjectId"`
	SkillID           string    `json:"skillId"`
	Mastery           float64   `json:"mastery"`
	Status            string    `json:"status"`
	Attempts          int       `json:"attempts"`
	EvidenceCount     int       `json:"evidenceCount"`
	LastEvidenceAt    time.Time `json:"lastEvidenceAt"`
	RecommendedAction string    `json:"recommendedAction"`
	Action            string    `json:"action,omitempty"`
	Trend             string    `json:"trend,omitempty"`
	SkillTitle        string    `json:"skillTitle,omitempty"`
	TopicID           string    `json:"topicId,omitempty"`
	TopicTitle        string    `json:"topicTitle,omitempty"`
}

type SkillProgressPage struct {
	Items   []SkillProgress `json:"items"`
	Page    int             `json:"page"`
	Limit   int             `json:"limit"`
	HasMore bool            `json:"hasMore"`
}

type ReviewTab string

const (
	ReviewSaved    ReviewTab = "saved"
	ReviewMistakes ReviewTab = "mistakes"
	ReviewAll      ReviewTab = "all"
)

func ValidReviewTab(v ReviewTab) bool {
	return v == ReviewSaved || v == ReviewMistakes || v == ReviewAll
}

type ReviewCard struct {
	ID              string     `json:"cardId"`
	QuestionID      string     `json:"questionId"`
	QuestionVersion int        `json:"questionVersion"`
	PathID          string     `json:"pathId"`
	PathCode        string     `json:"pathCode,omitempty"`
	SubjectID       string     `json:"subjectId"`
	ReviewType      string     `json:"reviewType"`
	SavedForReview  bool       `json:"savedForReview"`
	SavedAt         *time.Time `json:"savedAt"`
	HasMistake      bool       `json:"hasMistake"`
	NextReviewAt    time.Time  `json:"nextReviewAt"`
	SkillIDs        []string   `json:"skillIds"`
	UpdatedAt       time.Time  `json:"updatedAt"`
}

type ReviewQuestionOption struct {
	Index   int    `json:"index"`
	Text    string `json:"text"`
	AssetID string `json:"assetId"`
}

type ReviewQuestion struct {
	ID                     string                        `json:"id"`
	Version                int                           `json:"version"`
	Type                   string                        `json:"type"`
	Text                   string                        `json:"text"`
	Passage                string                        `json:"passage,omitempty"`
	ImageAssetID           string                        `json:"imageAssetId"`
	ImageAlt               string                        `json:"imageAlt"`
	OptionsEmbeddedInImage bool                          `json:"optionsEmbeddedInImage"`
	VideoURL               string                        `json:"videoUrl"`
	Difficulty             string                        `json:"difficulty"`
	Options                []ReviewQuestionOption        `json:"options"`
	LearnerPresentation    *question.LearnerPresentation `json:"learnerPresentation,omitempty"`
	CorrectOptionIndex     *int                          `json:"correctOptionIndex,omitempty"`
	Explanation            string                        `json:"explanation"`
	Hint                   string                        `json:"hint"`
	SolvingStrategy        string                        `json:"solvingStrategy"`
}

type ReviewItem struct {
	Card     ReviewCard     `json:"card"`
	Question ReviewQuestion `json:"question"`
}

type ReviewPage struct {
	Items   []ReviewItem `json:"items"`
	Page    int          `json:"page"`
	Limit   int          `json:"limit"`
	HasMore bool         `json:"hasMore"`
}

type SM2Card struct {
	EaseFactor  float64
	Interval    int
	Repetitions int
}

type SM2Result struct {
	EaseFactor  float64
	Interval    int
	Repetitions int
	NextReview  time.Time
}

func NormalizeQuality(v int) int {
	if v < 0 {
		return 0
	}
	if v > 5 {
		return 5
	}
	return v
}

func SM2(card SM2Card, quality int, now time.Time) SM2Result {
	q := NormalizeQuality(quality)
	ease := card.EaseFactor
	interval := card.Interval
	repetitions := card.Repetitions
	if ease <= 0 {
		ease = 2.5
	}
	if interval < 0 {
		interval = 1
	}
	if repetitions < 0 {
		repetitions = 0
	}
	if q >= 3 {
		switch repetitions {
		case 0:
			interval = 1
		case 1:
			interval = 6
		default:
			interval = int(math.Round(float64(interval) * ease))
			if interval < 1 {
				interval = 1
			}
		}
		delta := float64(5 - q)
		ease = ease + 0.1 - delta*(0.08+delta*0.02)
		if ease < 1.3 {
			ease = 1.3
		}
		repetitions++
	} else {
		repetitions = 0
		interval = 1
	}
	ease = math.Round(ease*1000) / 1000
	return SM2Result{
		EaseFactor:  ease,
		Interval:    interval,
		Repetitions: repetitions,
		NextReview:  now.Add(time.Duration(interval) * 24 * time.Hour),
	}
}

// Mastery measurement policy (MEAS). One versioned policy governs the
// "mastered" label and the readiness index so screens cannot drift apart.
// Classroom/guest evidence weighting is deliberately unchanged here; that
// weight is an owner decision, not a measurement fix.
const (
	MasteryPolicyVersion = "mastery-policy-v2"
	// A skill is reliably measured with at least this much fresh evidence.
	MinReliableEvidence = 3
	// "Mastered" needs more than a high average: enough evidence, spread
	// over enough distinct questions (repeating one question proves
	// memory of that question, not the skill), and still recent.
	MinMasteredEvidence          = 5
	MinMasteredDistinctQuestions = 5
	MasteredMaxEvidenceAgeDays   = 60
	// Per-skill cap for confidence/mastery weighting: extra evidence on one
	// skill must not compensate for unmeasured skills.
	EvidenceCapPerSkill = MinReliableEvidence
	// Below this measured share of the skill universe, no readiness claim.
	MinReadinessCoverage = 0.3
)

func freshEvidence(last, now time.Time, maxAgeDays int) bool {
	return !last.IsZero() && !last.After(now) &&
		now.Sub(last) <= time.Duration(maxAgeDays)*24*time.Hour
}

// SkillStatusFor is the only route to "mastered". A high average on thin,
// repeated, stale, or future-dated evidence is capped at "good".
func SkillStatusFor(mastery float64, evidenceCount, distinctQuestions int, lastEvidenceAt, now time.Time) string {
	switch {
	case mastery >= 90 && evidenceCount >= MinMasteredEvidence &&
		distinctQuestions >= MinMasteredDistinctQuestions &&
		freshEvidence(lastEvidenceAt, now, MasteredMaxEvidenceAgeDays):
		return "mastered"
	case mastery >= 75:
		return "good"
	case mastery >= 50:
		return "average"
	default:
		return "weak"
	}
}

// EffectiveSkillStatus downgrades a stored "mastered" that no longer meets
// the evidence/recency gate (e.g. written before this policy, or gone
// stale since). Distinct-question count is not stored on progress rows, so
// legacy rows are checked on evidence count and recency only; the write
// path enforces the distinct-question gate for every new computation.
func EffectiveSkillStatus(status string, evidenceCount int, lastEvidenceAt, now time.Time) string {
	if status == "mastered" && (evidenceCount < MinMasteredEvidence ||
		!freshEvidence(lastEvidenceAt, now, MasteredMaxEvidenceAgeDays)) {
		return "good"
	}
	return status
}

func RecommendedAction(mastery float64, attempts int) string {
	switch {
	case mastery < 45:
		return "خطة علاج عاجلة: شرح + تدريب + اختبار موجه"
	case mastery < 65 && attempts >= 3:
		return "زيادة التدريب ثم اختبار ساهر علاجي"
	case mastery < 65:
		return "إضافة تدريب قصير ومتابعة الأداء"
	default:
		return "تثبيت المهارة بتدريب خفيف وإعادة قياس لاحقًا"
	}
}

type MasteryReadiness struct {
	Score              float64   `json:"score"`
	Status             string    `json:"status"`
	Mastery            float64   `json:"mastery"`
	Coverage           float64   `json:"coverage"`
	EvidenceConfidence float64   `json:"evidenceConfidence"`
	Recency            float64   `json:"recency"`
	TotalSkills        int       `json:"totalSkills"`
	ReliableSkills     int       `json:"reliableSkills"`
	TotalEvidence      int       `json:"totalEvidence"`
	Explanation        string    `json:"explanation"`
	PolicyVersion      string    `json:"policyVersion"`
	EvaluatedAt        time.Time `json:"evaluatedAt"`
}

// MasteryReadinessFrom measures only the supplied rows. Prefer
// MasteryReadinessInScope: without the skill universe, unmeasured skills
// are invisible and coverage/confidence read as complete.
func MasteryReadinessFrom(rows []SkillProgress, now time.Time) MasteryReadiness {
	return MasteryReadinessInScope(rows, len(rows), now)
}

// MasteryReadinessInScope computes readiness against every current active
// skill in scope, including skills with no evidence at all:
// totalSkillsInScope is the coverage/confidence denominator, not just the
// measured rows. Callers must supply numerator rows from that same current
// active universe; historical progress on deactivated skills is preserved
// elsewhere and must not enter this decision.
func MasteryReadinessInScope(rows []SkillProgress, totalSkillsInScope int, now time.Time) MasteryReadiness {
	total := totalSkillsInScope
	if total < len(rows) {
		// Defensive bound for inconsistent caller input: never report a
		// denominator below the measured rows actually supplied.
		total = len(rows)
	}
	reliable, evidence, cappedEvidence := 0, 0, 0
	weighted := 0.0
	latest := time.Time{}
	for _, row := range rows {
		// Filter before every aggregate: a future-dated row is not evidence
		// available at evaluation time, so it must not raise mastery,
		// confidence, evidence totals, coverage, or recency. Its skill
		// remains in the scope denominator above.
		if row.LastEvidenceAt.After(now) {
			continue
		}
		if row.EvidenceCount >= MinReliableEvidence &&
			freshEvidence(row.LastEvidenceAt, now, MasteredMaxEvidenceAgeDays) {
			reliable++
		}
		evidence += row.EvidenceCount
		// Cap each skill's contribution so drilling one skill cannot
		// inflate mastery or confidence for the whole scope.
		capped := row.EvidenceCount
		if capped > EvidenceCapPerSkill {
			capped = EvidenceCapPerSkill
		}
		if capped < 0 {
			capped = 0
		}
		cappedEvidence += capped
		weighted += row.Mastery * float64(capped)
		// Future-dated evidence is not a measurement made now; it must not
		// grant full recency or become the reported last activity.
		if !row.LastEvidenceAt.After(now) && row.LastEvidenceAt.After(latest) {
			latest = row.LastEvidenceAt
		}
	}
	mastery := 0.0
	if cappedEvidence > 0 {
		mastery = weighted / float64(cappedEvidence)
	}
	coverage := 0.0
	if total > 0 {
		coverage = float64(reliable) / float64(total)
	}
	confidence := 0.0
	if denom := total * EvidenceCapPerSkill; denom > 0 {
		confidence = float64(cappedEvidence) / float64(denom)
	}
	recency := 0.5
	if !latest.IsZero() {
		days := now.Sub(latest).Hours() / 24
		switch {
		case days <= 14:
			recency = 1
		case days <= 30:
			recency = .8
		case days <= 60:
			recency = .6
		default:
			recency = .4
		}
	}
	score := math.Round(mastery*.55 + coverage*100*.2 + confidence*100*.15 + recency*100*.1)
	status, explanation := "building", "استمر في العلاج والتدريب قبل إعادة القياس."
	if total == 0 || reliable == 0 || coverage < MinReadinessCoverage {
		status, explanation = "needs_measurement", "نحتاج أدلة أكثر قبل اتخاذ قرار انتقال."
	} else if score >= 80 && coverage >= .7 {
		status, explanation = "ready_to_advance", "الإتقان والتغطية والأدلة الحديثة تسمح بالانتقال بعد تثبيت قصير."
	} else if score >= 60 {
		status, explanation = "ready_for_recheck", "المستوى قريب من الجاهزية؛ أعد القياس بعد تدريب قصير."
	}
	return MasteryReadiness{Score: score, Status: status, Mastery: math.Round(mastery), Coverage: coverage, EvidenceConfidence: confidence, Recency: recency, TotalSkills: total, ReliableSkills: reliable, TotalEvidence: evidence, Explanation: explanation, PolicyVersion: MasteryPolicyVersion, EvaluatedAt: now.UTC()}
}
