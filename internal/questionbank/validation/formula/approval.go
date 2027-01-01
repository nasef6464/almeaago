package formula

import (
	"context"
	"encoding/json"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	app "github.com/nasef6464/almeaago/internal/questionbank/application"
	questiondomain "github.com/nasef6464/almeaago/internal/questionbank/domain"
)

// ApprovalValidator maps only the authorized current revision to the trusted
// worker. No browser verdict or alternate rendering implementation is used.
type ApprovalValidator struct {
	adapter      *Adapter
	startupProbe sync.Once
	startupState atomic.Uint32
}

func NewApprovalValidator(path string, deadline time.Duration) (*ApprovalValidator, error) {
	// Disabled runtime is a valid configuration, not permission to skip
	// admission. Plain classified items retain the existing fast path.
	if path == "" {
		return &ApprovalValidator{}, nil
	}
	adapter, err := NewAdapter(path, deadline)
	if err != nil {
		return nil, err
	}
	return &ApprovalValidator{adapter: adapter}, nil
}

var _ app.ApprovalMathValidator = (*ApprovalValidator)(nil)

func (v *ApprovalValidator) ValidateApprovalMath(ctx context.Context, row questiondomain.Question) error {
	if row.CurrentVersion <= 0 || row.CurrentVersion != row.Version.Version {
		return ErrInvalid
	}
	version := row.Version
	stored, err := questiondomain.ParseLearnerPresentation(version.SourceMeta)
	if err != nil {
		return app.ErrMathReviewRequired
	}
	var preset *Presentation
	if stored != nil {
		preset = &Presentation{ShowQuestionNumber: stored.ShowQuestionNumber, ShowOptionLabels: stored.ShowOptionLabels, ShowOptionText: stored.ShowOptionText, OptionLabelStyle: stored.OptionLabelStyle, OptionLabels: stored.OptionLabels, MathDirection: stored.MathDirection, NumericStyle: stored.NumericStyle}
		if stored.QuestionNumber != "" {
			preset.QuestionNumber = &stored.QuestionNumber
		}
	}
	var meta struct {
		Passage string `json:"passage"`
	}
	if len(version.SourceMeta) > 0 && json.Unmarshal(version.SourceMeta, &meta) != nil {
		return app.ErrMathReviewRequired
	}
	inputs := Question{PathCode: row.PathCode, LearnerPresentation: preset, Text: version.TextContent, Passage: meta.Passage, Explanation: version.Explanation, Hint: version.Hint, SolvingStrategy: version.SolvingStrategy, Options: make([]string, 0, len(row.Options))}
	for _, opt := range row.Options {
		inputs.Options = append(inputs.Options, opt.Text)
	}
	// Plain questions do not allocate a worker process. Any potential math
	// delimiter (including escaped/HTML-encoded delimiters) stays on the
	// canonical evaluator path. This is an admission optimisation only.
	fields := append([]string{inputs.Text, inputs.Passage, inputs.Hint, inputs.Explanation, inputs.SolvingStrategy}, inputs.Options...)
	needsWorker := false
	for _, field := range fields {
		if strings.ContainsAny(field, "$\\&") {
			needsWorker = true
			break
		}
	}
	if !needsWorker && inputs.PathCode != "" {
		return nil
	}
	if v.adapter == nil {
		return app.ErrMathCheckUnavailable
	}
	response, err := v.adapter.Check(ctx, inputs, int64(row.CurrentVersion))
	if err != nil {
		return err
	}
	if len(response.Warnings) > 0 {
		return app.ErrMathReviewRequired
	}
	return nil
}
