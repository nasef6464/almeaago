package application

import (
	"context"
	"errors"
	"strings"
	"time"

	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

// The daily speed drill bank lives on the server. It used to ship inside the
// web bundle with correctAnswerIndex and speedTrick per question, so the key
// and the trick were readable before any attempt and grading was local.
// Questions below are the same authored items, moved verbatim; only the
// learner-safe projection leaves the server before grading.
type speedDrillItem struct {
	question     learning.SpeedDrillQuestion
	correctIndex int
	speedTrick   string
}

var speedDrillBank = []speedDrillItem{
	{
		question: learning.SpeedDrillQuestion{
			ID: "spd_q1", Category: "كمي", Skill: "حساب ذهني وتناسب",
			Question:      "إذا كان ثمن 4 أقلام ودفتر = 14 ريال، وثمن 8 أقلام ودفترين = ؟",
			Options:       []string{"24 ريال", "28 ريال", "32 ريال", "26 ريال"},
			TargetSeconds: 20,
		},
		correctIndex: 1,
		speedTrick:   "تكتيك المضاعفة السريعة: ضرب الكميات كاملة في 2 مباشرة (14 × 2 = 28) دون حساب سعر القلم والدفتر منفرداً!",
	},
	{
		question: learning.SpeedDrillQuestion{
			ID: "spd_q2", Category: "لفظي", Skill: "تناظر لفظي",
			Question:      "غصن : شجرة",
			Options:       []string{"جذر : تربة", "ورقة : كتاب", "شارع : مدينة", "شراع : سفينة"},
			TargetSeconds: 15,
		},
		correctIndex: 1,
		speedTrick:   "علاقة (جزء من كل): الغصن جزء من الشجرة، والورقة جزء من الكتاب. الإجابة فورية بأقل من 10 ثوانٍ!",
	},
	{
		question: learning.SpeedDrillQuestion{
			ID: "spd_q3", Category: "كمي", Skill: "مقارنات سريعة",
			Question:      "قارن بين: القيمة الأولى (0.40) والقيمة الثانية (2 / 5)",
			Options:       []string{"القيمة الأولى أكبر", "القيمة الثانية أكبر", "القيمتان متساويتان", "المعطيات غير كافية"},
			TargetSeconds: 15,
		},
		correctIndex: 2,
		speedTrick:   "تحويل الكسر المألوف: 2/5 تكافئ دائماً 0.40 أو 40%؛ إذن القيمتان متساويتان فوراً دون قسمة مطولة!",
	},
	{
		question: learning.SpeedDrillQuestion{
			ID: "spd_q4", Category: "لفظي", Skill: "إكمال الجمل",
			Question:      "إن سر النجاح هو أن تكون مستعداً للـ (...) عندما تأتيك.",
			Options:       []string{"المكافأة", "الفرصة", "النتيجة", "المغامرة"},
			TargetSeconds: 20,
		},
		correctIndex: 1,
		speedTrick:   "التوافق السياقي المشهور: مقولة شائعة في اختبارات قياس، الفرص تتطلب استعداداً مسبقاً لاستثمارها.",
	},
	{
		question: learning.SpeedDrillQuestion{
			ID: "spd_q5", Category: "تحصيلي", Skill: "رياضيات - هندسة وإحداثيات",
			Question:      "ما ميل المستقيم الموازي للمستقيم y = 3x - 5 ؟",
			Options:       []string{"-3", "3", "1/3", "-1/3"},
			TargetSeconds: 15,
		},
		correctIndex: 1,
		speedTrick:   "خاصية التوازي: المستقيمات المتوازية لها نفس الميل تماماً (m = 3). حل خاطف بالنظر!",
	},
	{
		question: learning.SpeedDrillQuestion{
			ID: "spd_q6", Category: "كمي", Skill: "النسب المئوية السريعة",
			Question:      "ما قيمة 15% من العدد 400؟",
			Options:       []string{"45", "50", "60", "75"},
			TargetSeconds: 20,
		},
		correctIndex: 2,
		speedTrick:   "تفكيك النسبة: 10% من 400 = 40، ونصفها 5% = 20، إذن 40 + 20 = 60 في ثانيتين فقط!",
	},
	{
		question: learning.SpeedDrillQuestion{
			ID: "spd_q7", Category: "لفظي", Skill: "الخطأ السياقي",
			Question:      "العظمة في هذه الحياة ليست في التعثر، بل في الاستسلام بعد كل عثرة.",
			Options:       []string{"الحياة", "التعثر", "الاستسلام", "عثرة"},
			TargetSeconds: 25,
		},
		correctIndex: 2,
		speedTrick:   "عكس المعنى المنطقي: العظمة تكون في (النهوض) بعد كل عثرة، فكلمة الاستسلام هي الكلمة المعكوسة.",
	},
	{
		question: learning.SpeedDrillQuestion{
			ID: "spd_q8", Category: "كمي", Skill: "متتابعات سريعة",
			Question:      "أكمل المتتابعة التالية: 3 ، 7 ، 15 ، 31 ، (...)",
			Options:       []string{"47", "55", "63", "65"},
			TargetSeconds: 25,
		},
		correctIndex: 2,
		speedTrick:   "قاعدة (اضرب في 2 واجمع 1): 31 × 2 + 1 = 63، أو مضاعفة الفارق المتزايد (+4, +8, +16, +32).",
	},
	{
		question: learning.SpeedDrillQuestion{
			ID: "spd_q9", Category: "تحصيلي", Skill: "فيزياء - تسارع وقوة",
			Question:      "جسم كتلته 5 كجم يؤثر عليه قوة مقدارها 20 نيوتن، فما تسارعه؟",
			Options:       []string{"2 م/ث²", "4 م/ث²", "10 م/ث²", "100 م/ث²"},
			TargetSeconds: 15,
		},
		correctIndex: 1,
		speedTrick:   "قانون نيوتن الثاني المباشر: a = F / m = 20 / 5 = 4 م/ث² فوراً.",
	},
	{
		question: learning.SpeedDrillQuestion{
			ID: "spd_q10", Category: "لفظي", Skill: "المفردة الشاذة",
			Question:      "اختر الكلمة الشاذة من بين الآتي: (الأسد ، النمر ، الفهد ، الغزال)",
			Options:       []string{"الأسد", "النمر", "الفهد", "الغزال"},
			TargetSeconds: 15,
		},
		correctIndex: 3,
		speedTrick:   "تصنيف المجموعات: الغزال حيوان عاشب، بينما البقية من الضواري آكلة اللحوم.",
	},
}

const speedDrillDailyCount = 5

// Saudi Arabia stays on UTC+3 year-round, so a fixed zone is exact and does
// not depend on tzdata being present in the runtime image.
var speedDrillZone = time.FixedZone("Asia/Riyadh", 3*60*60)

func speedDrillDateKey(now time.Time) string {
	return now.In(speedDrillZone).Format("2006-01-02")
}

// Same deterministic daily rotation the client used: hash the date key,
// then take five consecutive bank items wrapping around.
func speedDrillItemsFor(dateKey string) []speedDrillItem {
	var hash int32
	for i := 0; i < len(dateKey); i++ {
		hash = (hash << 5) - hash + int32(dateKey[i])
	}
	abs := int64(hash)
	if abs < 0 {
		abs = -abs
	}
	start := int(abs % int64(len(speedDrillBank)))
	items := make([]speedDrillItem, 0, speedDrillDailyCount)
	for i := 0; i < speedDrillDailyCount; i++ {
		items = append(items, speedDrillBank[(start+i)%len(speedDrillBank)])
	}
	return items
}

func (s *Service) DailySpeedDrill(ctx context.Context, actor identity.User, now time.Time) (learning.SpeedDrillDay, error) {
	if requireStudent(actor) != nil {
		return learning.SpeedDrillDay{}, ErrForbidden
	}
	if s.repo == nil {
		return learning.SpeedDrillDay{}, errors.New("speed drill attempt store unavailable")
	}
	dateKey := speedDrillDateKey(now)
	// Today's saved attempt (if any) rides along so a reload or a second
	// device reviews the original result instead of starting a fresh,
	// key-revealing attempt. Without a stored attempt nothing here carries
	// the key or the trick.
	attempt, err := s.repo.GetSpeedDrillAttempt(ctx, actor.ID, dateKey)
	if err != nil {
		return learning.SpeedDrillDay{}, err
	}
	if attempt != nil {
		attempt.Recorded = false
	}
	day := learning.SpeedDrillDay{
		DateKey: dateKey, Questions: []learning.SpeedDrillQuestion{},
		Attempt: attempt,
	}
	for _, item := range speedDrillItemsFor(dateKey) {
		question := item.question
		question.Options = append([]string(nil), item.question.Options...)
		day.Questions = append(day.Questions, question)
	}
	return day, nil
}

// GradeSpeedDrill grades only today's drill as a whole, exactly once per
// student/day. The graded attempt is persisted (INSERT ... ON CONFLICT
// (student_id, date_key) DO NOTHING in the repository) before the key and
// trick are returned, and the returned result is the stored row: a replay
// with different answers returns the original attempt unchanged instead of
// acting as an answer-key oracle. No mastery evidence, reward or ranking
// is written here; the stored attempt is the sole side effect.
func (s *Service) GradeSpeedDrill(ctx context.Context, actor identity.User, now time.Time, write learning.SpeedDrillGradeWrite) (learning.SpeedDrillGradeResult, error) {
	if requireStudent(actor) != nil {
		return learning.SpeedDrillGradeResult{}, ErrForbidden
	}
	if s.repo == nil {
		return learning.SpeedDrillGradeResult{}, errors.New("speed drill attempt store unavailable")
	}
	dateKey := speedDrillDateKey(now)
	if strings.TrimSpace(write.DateKey) != dateKey {
		return learning.SpeedDrillGradeResult{}, ErrInvalidInput
	}
	// Idempotent replay: an already-stored attempt is returned as-is,
	// whatever answers the replay carries.
	existing, err := s.repo.GetSpeedDrillAttempt(ctx, actor.ID, dateKey)
	if err != nil {
		return learning.SpeedDrillGradeResult{}, err
	}
	if existing != nil {
		existing.Recorded = false
		return *existing, nil
	}
	if len(write.Answers) != speedDrillDailyCount {
		return learning.SpeedDrillGradeResult{}, ErrInvalidInput
	}
	items := speedDrillItemsFor(dateKey)
	candidate := learning.SpeedDrillGradeResult{
		DateKey: dateKey, TotalQuestions: len(items),
		Items: make([]learning.SpeedDrillGradeItem, 0, len(items)),
	}
	for i, item := range items {
		selected := write.Answers[i]
		if selected < -1 || selected >= len(item.question.Options) {
			return learning.SpeedDrillGradeResult{}, ErrInvalidInput
		}
		correct := selected == item.correctIndex
		if correct {
			candidate.Score++
		}
		candidate.Items = append(candidate.Items, learning.SpeedDrillGradeItem{
			QuestionID: item.question.ID, SelectedOptionIndex: selected,
			Correct: correct, CorrectOptionIndex: item.correctIndex,
			SpeedTrick: item.speedTrick,
		})
	}
	// Persist before revealing: on a concurrent first submission the
	// conflict loser receives the winner's stored attempt, never its own
	// freshly graded key. A store failure reveals nothing.
	stored, inserted, err := s.repo.RecordSpeedDrillAttempt(ctx, actor.ID, candidate)
	if err != nil {
		return learning.SpeedDrillGradeResult{}, err
	}
	stored.Recorded = inserted
	return stored, nil
}
