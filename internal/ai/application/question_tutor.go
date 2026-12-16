package application

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	ai "github.com/nasef6464/almeaago/internal/ai/domain"
	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
	question "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

func (s *Service) QuestionAssist(
	ctx context.Context,
	actor identity.User,
	input ai.QuestionAssistInput,
) (ai.QuestionAssistResult, error) {
	if !actor.HasRole(identity.RoleStudent) {
		return ai.QuestionAssistResult{}, ErrForbidden
	}
	input.ReviewCardID = strings.TrimSpace(input.ReviewCardID)
	input.QuestionID = strings.TrimSpace(input.QuestionID)
	input.AttemptID = strings.TrimSpace(input.AttemptID)
	input.ResultID = strings.TrimSpace(input.ResultID)
	input.Message = strings.TrimSpace(input.Message)
	input.BoardMode = strings.TrimSpace(input.BoardMode)
	if input.HelpLevel == "" || !ai.ValidHelpLevel(input.HelpLevel) {
		input.HelpLevel = ai.HelpHint
	}
	if len([]rune(input.Message)) > 2000 {
		input.Message = string([]rune(input.Message)[:2000])
	}
	if input.ReviewCardID == "" && input.QuestionID == "" && strings.TrimSpace(input.QuestionText) == "" {
		return ai.QuestionAssistResult{}, ErrInvalidInput
	}

	var card learning.ReviewCard
	var q question.ReviewProjection
	var resolved bool
	resultID := input.AttemptID
	// A real owned review card is itself the authority for legacy clients,
	// whose historical attempt/result identifiers were distinct opaque IDs.
	if input.ReviewCardID != "" {
		resultID = ""
	}
	if input.ReviewCardID == "" && input.ResultID != "" {
		if resultID != "" && resultID != input.ResultID {
			return ai.QuestionAssistResult{}, ErrInvalidInput
		} else {
			resultID = input.ResultID
		}
	}
	if resultID != "" {
		if input.QuestionID == "" || s.results == nil || s.questions == nil {
			return ai.QuestionAssistResult{}, ErrNotFound
		}
		detail, err := s.results.GetResultDetail(ctx, actor.ID, resultID)
		if err != nil {
			if errors.Is(err, assessment.ErrNotFound) || errors.Is(err, assessment.ErrResultUnavailable) {
				return ai.QuestionAssistResult{}, ErrNotFound
			}
			return ai.QuestionAssistResult{}, err
		}
		if !detail.AllowQuestionReview || !detail.ShowAnswers || !detail.ShowExplanations {
			return ai.QuestionAssistResult{}, ErrForbidden
		}
		var version int
		for _, item := range detail.Questions {
			if item.QuestionID == input.QuestionID {
				version = item.QuestionVersion
				break
			}
		}
		if version < 1 {
			return ai.QuestionAssistResult{}, ErrNotFound
		}
		rows, err := s.questions.ReviewBatch(ctx, []question.ReviewRef{{QuestionID: input.QuestionID, Version: version}})
		if err != nil {
			return ai.QuestionAssistResult{}, err
		}
		if len(rows) != 1 || rows[0].ID != input.QuestionID || rows[0].Version != version {
			return ai.QuestionAssistResult{}, ErrNotFound
		}
		q = rows[0]
		card = learning.ReviewCard{QuestionID: q.ID, QuestionVersion: q.Version}
		resolved = true
	}

	if !resolved && input.ReviewCardID != "" {
		if s.learning == nil {
			return ai.QuestionAssistResult{}, ErrNotFound
		}
		c, err := s.learning.GetReviewCard(ctx, actor.ID, input.ReviewCardID)
		if err != nil {
			if errors.Is(err, learning.ErrNotFound) {
				return ai.QuestionAssistResult{}, ErrNotFound
			}
			return ai.QuestionAssistResult{}, err
		}
		card = c
		if s.questions != nil {
			rows, err := s.questions.ReviewBatch(ctx, []question.ReviewRef{{
				QuestionID: card.QuestionID, Version: card.QuestionVersion,
			}})
			if err != nil {
				return ai.QuestionAssistResult{}, err
			}
			if len(rows) != 1 {
				return ai.QuestionAssistResult{}, ErrNotFound
			}
			q = rows[0]
			resolved = true
		}
	}

	// A bare question ID is not proof of entitlement to a trusted question
	// version. Free-form requests use only the text supplied by the student;
	// trusted question material requires an owned review card or result above.
	if !resolved {
		qid := input.QuestionID
		if qid == "" {
			qid = "direct-q"
		}
		card = learning.ReviewCard{
			ID:              "direct-" + qid,
			QuestionID:      qid,
			QuestionVersion: 1,
		}
		q = question.ReviewProjection{
			ID:              qid,
			Version:         1,
			TextContent:     firstNonEmpty(input.QuestionText, "سؤال اختباري في المنهج التعليمي"),
			SolvingStrategy: "حدد المعطيات والمطلوب بدقة، ثم استبعد الخيارات غير المتوافقة.",
			Explanation:     "الشرح والتعليل المنطقي للوصول إلى الإجابة المعتمدة.",
		}
	}

	var storyboard *ai.TeachingStoryboard
	if input.BoardMode == "storyboard_v1" || input.BoardMode == "storyboard_v2" {
		sb := buildFallbackStoryboard(q, input)
		storyboard = &sb
	}

	now := s.now().UTC()
	cacheKey := buildCacheKey(actor.ID, card, input)
	cached, cacheErr := s.repo.CacheEntry(ctx, cacheKey, now)
	if cacheErr == nil {
		out := ai.QuestionAssistResult{
			Text: cached.ResponseText, HelpLevel: input.HelpLevel,
			Provider: cached.Provider, Model: cached.Model,
			UsedFallback: cached.Provider == ai.ProviderNone, CacheHit: true,
			PromptVersion: cached.PromptVersion,
			Storyboard:    storyboard,
		}
		_ = s.recordInteraction(ctx, actor, card, input, out, 0, ai.ProviderUsage{}, "")
		return out, nil
	}
	if !errors.Is(cacheErr, ai.ErrNotFound) {
		return ai.QuestionAssistResult{}, cacheErr
	}
	budgetScope, err := s.budgetScope(ctx, actor.ID)
	if err != nil {
		return ai.QuestionAssistResult{}, err
	}
	if budgetScope != "" {
		out := ai.QuestionAssistResult{
			Text:          truncate("تم الوصول إلى حد الاستخدام اليومي للمساعد. استخدم الشرح الموثوق الحالي ويمكنك العودة لاحقًا.\n\n"+trustedFallback(q, input.HelpLevel), 4000),
			HelpLevel:     input.HelpLevel,
			Provider:      ai.ProviderNone,
			Model:         "trusted-fallback",
			UsedFallback:  true,
			CacheHit:      false,
			PromptVersion: PromptVersionQuestionTutor,
			Storyboard:    storyboard,
		}
		_ = s.recordInteraction(ctx, actor, card, input, out, 0, ai.ProviderUsage{}, "daily_budget_limited:"+budgetScope)
		return out, nil
	}
	count, err := s.repo.CountQuestionAssistSince(ctx, actor.ID, now.Add(-time.Minute))
	if err != nil {
		return ai.QuestionAssistResult{}, err
	}
	if count >= s.cfg.PerMinuteLimit {
		out := ai.QuestionAssistResult{
			Text:          truncate("تم الوصول إلى حد المحاولات القصير للمساعد. استخدم الشرح الموثوق الحالي ثم أعد المحاولة بعد قليل.\n\n"+trustedFallback(q, input.HelpLevel), 4000),
			HelpLevel:     input.HelpLevel,
			Provider:      ai.ProviderNone,
			Model:         "trusted-fallback",
			UsedFallback:  true,
			CacheHit:      false,
			PromptVersion: PromptVersionQuestionTutor,
			Storyboard:    storyboard,
		}
		_ = s.recordInteraction(ctx, actor, card, input, out, 0, ai.ProviderUsage{}, "rate_limited")
		return out, nil
	}

	return s.doSingleFlight(ctx, cacheKey, func() (ai.QuestionAssistResult, error) {
		second, secondErr := s.repo.CacheEntry(ctx, cacheKey, s.now().UTC())
		if secondErr == nil {
			return ai.QuestionAssistResult{
				Text: second.ResponseText, HelpLevel: input.HelpLevel,
				Provider: second.Provider, Model: second.Model,
				UsedFallback: second.Provider == ai.ProviderNone, CacheHit: true,
				PromptVersion: second.PromptVersion,
				Storyboard:    storyboard,
			}, nil
		}
		if !errors.Is(secondErr, ai.ErrNotFound) {
			return ai.QuestionAssistResult{}, secondErr
		}
		res, genErr := s.generateQuestionAssist(ctx, actor, card, q, input, cacheKey)
		if genErr == nil {
			res.Storyboard = storyboard
		}
		return res, genErr
	})
}

func (s *Service) generateQuestionAssist(
	ctx context.Context,
	actor identity.User,
	card learning.ReviewCard,
	q question.ReviewProjection,
	input ai.QuestionAssistInput,
	cacheKey string,
) (ai.QuestionAssistResult, error) {
	prompt := buildQuestionPrompt(card, q, input)
	fallback := trustedFallback(q, input.HelpLevel)
	started := time.Now()
	now := s.now().UTC()
	providerResponse, providerErr := s.callProviderChain(ctx, prompt)
	latency := int(time.Since(started).Milliseconds())

	out := ai.QuestionAssistResult{
		HelpLevel:     input.HelpLevel,
		Provider:      ai.ProviderNone,
		Model:         "trusted-fallback",
		UsedFallback:  true,
		CacheHit:      false,
		PromptVersion: PromptVersionQuestionTutor,
	}
	usage := ai.ProviderUsage{}
	errorName := ""
	ttl := minDuration(2*time.Minute, s.cfg.CacheTTL)
	if providerErr == nil && strings.TrimSpace(providerResponse.Text) != "" {
		out.Text = truncate(strings.TrimSpace(providerResponse.Text), 4000)
		out.Provider = providerResponse.Provider
		out.Model = providerResponse.Model
		out.UsedFallback = false
		usage = providerResponse.Usage
		ttl = s.cfg.CacheTTL
	} else {
		out.Text = truncate(strings.TrimSpace(fallback), 4000)
		errorName = errorCategory(providerErr)
		if out.Text == "" {
			out.Text = "استخدم التلميح الموجود في السؤال وحاول تقسيم الحل إلى خطوة صغيرة واحدة قبل إعادة المحاولة."
		}
	}

	if err := s.repo.PutCacheEntry(ctx, ai.CacheEntry{
		CacheKey:        cacheKey,
		UserID:          actor.ID,
		ReviewCardID:    card.ID,
		QuestionID:      card.QuestionID,
		QuestionVersion: card.QuestionVersion,
		HelpLevel:       input.HelpLevel,
		PromptVersion:   PromptVersionQuestionTutor,
		ResponseText:    out.Text,
		Provider:        out.Provider,
		Model:           out.Model,
		ExpiresAt:       now.Add(ttl),
	}); err != nil {
		return ai.QuestionAssistResult{}, err
	}
	_ = s.recordInteraction(ctx, actor, card, input, out, latency, usage, errorName)
	return out, nil
}

func storyboardQuestionHasImage(q question.ReviewProjection) bool {
	if strings.TrimSpace(q.ImageAssetID) != "" || q.OptionsEmbeddedInImage {
		return true
	}
	text := strings.TrimSpace(q.TextContent)
	if strings.HasPrefix(strings.ToLower(text), "image:") {
		return strings.TrimSpace(text[len("image:"):]) != ""
	}
	return storyboardLegacyQuestionImage.MatchString(text)
}

func buildFallbackStoryboard(q question.ReviewProjection, input ai.QuestionAssistInput) ai.TeachingStoryboard {
	hasImage := storyboardQuestionHasImage(q)
	textSummary := truncate(strings.TrimSpace(q.TextContent), 180)
	if hasImage || textSummary == "" {
		textSummary = "تأمّل صورة السؤال وحدّد المعطيات والمطلوب بدقة."
	}
	stratRaw := strings.TrimSpace(q.SolvingStrategy)
	hintRaw := strings.TrimSpace(q.Hint)
	explRaw := strings.TrimSpace(q.Explanation)

	stratSummary := firstNonEmpty(stratRaw, hintRaw, "تطبيق العلاقة الأساسية واستبعاد الخيارات غير المنطقية")
	explSummary := firstNonEmpty(explRaw, "بالتعويض والتحقق نصل إلى الإجابة الصحيحة بثقة.")

	stratKind := "text"
	if strings.ContainsAny(stratSummary, "=+-*/^\\") {
		stratKind = "formula"
	}
	explKind := "text"
	if strings.ContainsAny(explSummary, "=+-*/^\\") {
		explKind = "formula"
	}

	return ai.TeachingStoryboard{
		Version:  1,
		Language: "ar-SA",
		Scenes: []ai.TeachingScene{
			{
				ID:        "scene_intro",
				Narration: "أهلاً بك يا بطل! لنبدأ بقراءة المعطيات وتحديد المطلوب في السؤال.",
				Actions: []ai.TeachingAction{
					{Type: "write", ID: "t1", Kind: "text", Content: "المعطيات: " + textSummary},
				},
			},
			{
				ID:        "scene_steps",
				Narration: "هنا الفكرة الذهبية للحل السريع، ركّز على هذه القاعدة:",
				Actions: []ai.TeachingAction{
					{Type: "write", ID: "t2", Kind: stratKind, Content: stratSummary},
					{Type: "highlight", Target: "t2"},
				},
			},
			{
				ID:        "scene_conclusion",
				Narration: "وبهذا التطبيق المباشر نصل إلى النتيجة النهائية المؤكدة.",
				Actions: []ai.TeachingAction{
					{Type: "write", ID: "t3", Kind: explKind, Content: explSummary},
					{Type: "box", Target: "t3"},
				},
			},
		},
	}
}

func buildQuestionPrompt(
	card learning.ReviewCard,
	q question.ReviewProjection,
	input ai.QuestionAssistInput,
) string {
	options := make([]string, 0, len(q.Options))
	for _, option := range q.Options {
		options = append(options, fmt.Sprintf("%d) %s", option.Index+1, truncate(strings.TrimSpace(option.Text), 500)))
	}
	parts := []string{
		"أنت مساعد تعليمي عربي. ساعد الطالب على الفهم ولا تدّعِ أن إجابتك جزء من الدرجة أو من حقيقة الإتقان.",
		"لا تطلب أو تعرض تاريخ الطالب الكامل. استخدم سياق السؤال الموثوق أدناه فقط.",
		"لا تذكر رقم الخيار الصحيح مباشرة. قدّم مساعدة تدريجية تناسب مستوى الطلب.",
		"معرف السؤال: " + card.QuestionID,
		"نسخة السؤال: " + fmt.Sprint(card.QuestionVersion),
		"نص السؤال: " + truncate(strings.TrimSpace(q.TextContent), 5000),
	}
	if len(options) > 0 {
		parts = append(parts, "الخيارات:\n"+strings.Join(options, "\n"))
	}
	if strings.TrimSpace(q.Hint) != "" {
		parts = append(parts, "تلميح موثوق: "+truncate(strings.TrimSpace(q.Hint), 1200))
	}
	if strings.TrimSpace(q.SolvingStrategy) != "" {
		parts = append(parts, "استراتيجية موثوقة: "+truncate(strings.TrimSpace(q.SolvingStrategy), 1600))
	}
	if strings.TrimSpace(q.Explanation) != "" {
		parts = append(parts, "شرح موثوق: "+truncate(strings.TrimSpace(q.Explanation), 2200))
	}
	parts = append(parts, "مستوى المساعدة: "+string(input.HelpLevel))
	if input.Message != "" {
		parts = append(parts, "طلب الطالب: "+truncate(input.Message, 500))
	}
	return truncate(strings.Join(parts, "\n\n"), 12000)
}

func trustedFallback(q question.ReviewProjection, level ai.HelpLevel) string {
	hint := strings.TrimSpace(q.Hint)
	strategy := strings.TrimSpace(q.SolvingStrategy)
	explanation := strings.TrimSpace(q.Explanation)
	switch level {
	case ai.HelpHint:
		return firstNonEmpty(hint, strategy, explanation, "ابدأ بتحديد المعطيات وما المطلوب قبل اختيار الإجابة.")
	case ai.HelpStrongerHint:
		return joinNonEmpty("تلميح أقوى:", hint, strategy, explanation)
	case ai.HelpConcept:
		return joinNonEmpty("راجع الفكرة الأساسية المرتبطة بالسؤال:", hint, strategy)
	case ai.HelpSteps:
		return joinNonEmpty("قسّم الحل إلى خطوات:", strategy, explanation, hint)
	case ai.HelpFollowUp:
		return firstNonEmpty(explanation, strategy, hint, "أعد صياغة المعطيات ثم جرّب استبعاد الخيارات غير المتوافقة معها.")
	default:
		return ""
	}
}
