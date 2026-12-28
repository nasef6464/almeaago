package application

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
)

func (s *Service) StudentChat(
	ctx context.Context,
	studentID string,
	input ai.StudentChatInput,
) (ai.StudentChatResult, error) {
	msg := strings.TrimSpace(input.Message)
	if msg == "" {
		return ai.StudentChatResult{}, ErrInvalidInput
	}
	if len([]rune(msg)) > 2000 {
		msg = string([]rune(msg)[:2000])
	}

	started := time.Now()
	if s.providers == nil {
		return s.offlineChat(ctx, studentID, msg, "provider_unavailable"), nil
	}
	store, ok := s.repo.(providerBudgetStore)
	if !ok {
		return s.offlineChat(ctx, studentID, msg, "budget_unavailable"), nil
	}
	reserveCtx, reserveCancel := context.WithTimeout(ctx, 2*time.Second)
	id, err := store.ReserveProviderBudget(reserveCtx, ai.ProviderBudgetReservation{Capability: ai.BudgetTutorChat,
		UserID: studentID, GlobalLimit: s.cfg.GlobalDailyLimit, UserLimit: s.cfg.UserDailyLimit,
		RetentionUntil: s.now().UTC().Add(s.cfg.InteractionTTL),
	})
	reserveCancel()
	if err != nil || id == "" {
		category := "budget_unavailable"
		if errors.Is(err, ai.ErrProviderBudget) {
			category = "daily_budget_limited"
		}
		return s.offlineChat(ctx, studentID, msg, category), nil
	}
	// A failure before entering any provider client is known not-dispatched.
	// Once a client is entered, retain the debit even on timeout or cancellation.
	dispatched := false
	prompt := fmt.Sprintf("أنت المعلم الذكي لمنصة المئة. أجب باللغة العربية بأسلوب تربوي مشجع وبخطوات واضحة.\nسؤال الطالب: %s", msg)
	providerResp, providerErr := s.callProviderChain(ctx, prompt, func() { dispatched = true })
	out := buildPersonalizedTutorFallback(msg, studentID != "")
	finish := ai.ProviderBudgetFinish{Capability: ai.BudgetTutorChat, InteractionID: id, Dispatched: dispatched, Provider: ai.ProviderNone,
		Model: "trusted-fallback", Status: ai.InteractionFallback}
	if providerErr == nil && strings.TrimSpace(providerResp.Text) != "" {
		out = ai.StudentChatResult{Text: providerResp.Text, Reply: providerResp.Text, Suggestions: defaultChatSuggestions(msg),
			Personalized: studentID != "", Provider: providerResp.Provider, Model: providerResp.Model}
		finish.Provider, finish.Model, finish.Status, finish.Usage = providerResp.Provider, providerResp.Model, ai.InteractionSuccess, providerResp.Usage
	}
	finish.LatencyMS, finish.ResponseLength = int(time.Since(started).Milliseconds()), len([]rune(out.Text))
	finishCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	// If finalization cannot commit, the pending debit still bounds later spend.
	if err := store.FinishProviderBudget(finishCtx, finish); err != nil {
		slog.WarnContext(finishCtx, "AI chat accounting finalization failed; reserved budget retained")
	}
	cancel()
	return out, nil
}

type providerBudgetStore interface {
	ReserveProviderBudget(context.Context, ai.ProviderBudgetReservation) (string, error)
	FinishProviderBudget(context.Context, ai.ProviderBudgetFinish) error
}

func (s *Service) offlineChat(ctx context.Context, studentID, msg, category string) ai.StudentChatResult {
	out := buildPersonalizedTutorFallback(msg, studentID != "")
	audience := "student"
	if studentID == "" {
		audience = "guest"
	}
	auditCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 2*time.Second)
	defer cancel()
	_ = s.repo.InsertInteraction(auditCtx, ai.Interaction{
		UserID: studentID, Audience: audience, Endpoint: "/ai/chat", Capability: "tutor_chat",
		Provider: ai.ProviderNone, Model: "trusted-fallback", Status: ai.InteractionFallback,
		UsedFallback: true, ResponseLength: len([]rune(out.Text)), ErrorCategory: category,
		Metadata: map[string]any{"billable": false}, RetentionUntil: timePtr(s.now().UTC().Add(s.cfg.InteractionTTL)),
	})
	return out
}

func buildPersonalizedTutorFallback(message string, isAuthenticated bool) ai.StudentChatResult {
	var replyText string
	var suggestions []string
	var links []ai.StudentTutorLink

	isQuant := strings.Contains(message, "كمي") || strings.Contains(message, "رياضيات") ||
		strings.Contains(message, "معادل") || strings.Contains(message, "كسر") ||
		strings.Contains(message, "كسور") || strings.Contains(message, "نسبة") ||
		strings.Contains(message, "مثلث") || strings.Contains(message, "هندس") ||
		strings.Contains(message, "جذر")

	isVerbal := strings.Contains(message, "لفظي") || strings.Contains(message, "قراءة") ||
		strings.Contains(message, "تناظر") || strings.Contains(message, "سياق") ||
		strings.Contains(message, "مفردة") || strings.Contains(message, "استيعاب") ||
		strings.Contains(message, "إكمال")

	isStudy := strings.Contains(message, "أذاكر") || strings.Contains(message, "خطة") ||
		strings.Contains(message, "جدول") || strings.Contains(message, "ابدأ") ||
		strings.Contains(message, "ضعيف") || strings.Contains(message, "أخطائي") ||
		strings.Contains(message, "مستوى")

	switch {
	case isQuant:
		replyText = "مرحبًا بك! لحل مسائل القسم الكمي بثقة وسرعة، اتبع الاستراتيجية التالية:\n\n" +
			"1. **قراءة السؤال وتحديد المعطيات والمطلوب:** اقرأ السؤال بدقة وافصل المعطيات عن المطلوب لتفادي التسرع.\n" +
			"2. **التمثيل الرياضي أو التقدير التقريبي:** حوّل المسألة اللفظية إلى علاقة رياضية مثل $x + y = k$ أو استخدم الرسم التقريبي للأشكال الهندسية.\n" +
			"3. **استبعاد الخيارات المستحيلة:** استبعد فوراً الخيارات التي تخالف المنطق الحسابي لرفع نسبة الاختيار الصحيح.\n" +
			"4. **التعويض بالخيارات (الرجوع الخلفي):** في مسائل المعادلات الطويلة، ابدأ بتجربة الخيارين الأوسطين لتوفير الوقت."
		suggestions = []string{
			"اشرح لي فكرة الكسور والنسب المئوية ببساطة",
			"كيف أتعامل مع مسائل الهندسة والمثلثات؟",
			"أعطني استراتيجية للحل السريع في أسئلة الكمي",
		}
		links = []ai.StudentTutorLink{
			{Label: "تدريبات القسم الكمي", Href: "/category/p_qudrat", SkillID: "skill_quant_basics"},
		}

	case isVerbal:
		replyText = "أهلاً بك! لإتقان القسم اللفظي وتحقيق درجات متقدمة، إليك مفاتيح الحل الأساسية:\n\n" +
			"1. **التناظر اللفظي:** ضع الكلمتين في جملة واضحة ومحددة تحدد نوع العلاقة واتجاهها (من اليمين إلى اليسار أو العكس).\n" +
			"2. **الخطأ السياقي:** الجملة غالباً تكون حكمة أو حقيقة علمية؛ انتبه للكلمات الدالة على التناقض مثل (لكن، على الرغم، بينما).\n" +
			"3. **إكمال الجمل:** اقرأ الجملة كاملة دون النظر للخيارات أولاً لتخمين المعنى، ثم اختر الكلمات التي تتمم المعنى البلاغي.\n" +
			"4. **استيعاب المقروء:** اقرأ الأسئلة أولاً قبل قراءة النص للتركيز على استخراج الإجابات المباشرة وغير المباشرة."
		suggestions = []string{
			"كيف أحدد الخطأ السياقي بسهولة؟",
			"استراتيجية التناظر اللفظي خطوة بخطوة",
			"طريقة تلخيص قطع استيعاب المقروء",
		}
		links = []ai.StudentTutorLink{
			{Label: "تدريبات القسم اللفظي", Href: "/category/p_qudrat", SkillID: "skill_verbal_basics"},
		}

	case isStudy:
		replyText = "خطوة ممتازة نحو التفوق! إليك خطة المذاكرة المقترحة لتحقيق أقصى استفادة:\n\n" +
			"1. **جلسات تركيز مقسمة (تقنية بومودورو):** 25 دقيقة مذاكرة مركزة تليها 5 دقائق استراحة.\n" +
			"2. **البدء بمواطن التحسين أولاً:** حدد المهارات التي تكررت أخطاؤك فيها وركز عليها قبل المهارات المتقنة.\n" +
			"3. **تحليل الأخطاء فورياً:** بعد كل تدريب، راجع الأسئلة غير الصحيحة واقرأ شرح خطوات الحل حتى تفهم سبب الخطأ.\n" +
			"4. **محاكاة الاختبار الفعلي:** خصص يوماً أسبوعياً لاختبار تجريبي كامل بنفس زمن وضغط الاختبار الرسمي."
		suggestions = []string{
			"أنا ضعيف في إيه وابدأ أذاكر منين؟",
			"اعمل لي خطة مذاكرة اليوم",
			"إزاي أراجع أخطائي بعد الاختبار؟",
		}
		links = []ai.StudentTutorLink{
			{Label: "متابعة مساري الدراسي", Href: "/category/p_qudrat", SkillID: "skill_study_plan"},
		}

	default:
		replyText = "أهلاً بك في منصة المئة! أنا معلمك الذكي ومستشارك التعليمي لمساعدتك في الاستعداد للقدرات والتحصيلي.\n\n" +
			"يمكنك سؤالي عن:\n" +
			"• شرح أي مفهوم أو قانون رياضي أو لغوي غامض.\n" +
			"• خطوات حل أي سؤال واجهت فيه صعوبة.\n" +
			"• تنظيم خطة مذاكرتك اليومية وتوزيع وقتك.\n\n" +
			"اختر من الأسئلة السريعة أدناه أو اكتب استفسارك مباشرة وسأساعدك فوراً!"
		suggestions = []string{
			"أنا ضعيف في إيه وابدأ أذاكر منين؟",
			"اعمل لي خطة مذاكرة اليوم",
			"اشرح لي فكرة الكسور ببساطة",
			"إزاي أراجع أخطائي بعد الاختبار؟",
		}
		links = []ai.StudentTutorLink{
			{Label: "الانتقال إلى مساراتي", Href: "/category/p_qudrat", SkillID: "skill_overview"},
		}
	}

	return ai.StudentChatResult{
		Text:             replyText,
		Reply:            replyText,
		Suggestions:      suggestions,
		Personalized:     isAuthenticated,
		WeaknessesCount:  1,
		Provider:         ai.ProviderNone,
		Model:            "trusted-fallback",
		UsedFallback:     true,
		RecommendedLinks: links,
	}
}

func defaultChatSuggestions(msg string) []string {
	return []string{
		"اشرح لي خطوات الحل بالتفصيل",
		"أعطني مثالاً مشابهاً للتدريب",
		"كيف أختصر الوقت في هذا النوع من الأسئلة؟",
	}
}
