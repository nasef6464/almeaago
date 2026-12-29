package application

import (
	"context"
	"fmt"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
	identity "github.com/nasef6464/almeaago/internal/identity/domain"
	learning "github.com/nasef6464/almeaago/internal/learning/domain"
)

const studyPlanPreviewLimit = 40

type studyPlanPreviewResolver interface {
	ListStudyPlanPreviewResources(context.Context, string, string, []string, []string, int) ([]assessment.StudyPlanResource, error)
}

type StudyPlanPreviewItem struct {
	PlacementID       string                  `json:"placementId"`
	AssessmentVersion int                     `json:"assessmentVersion"`
	Title             string                  `json:"title"`
	SubjectID         string                  `json:"subjectId"`
	Date              string                  `json:"date,omitempty"`
	Time              string                  `json:"time,omitempty"`
	DurationMinutes   int                     `json:"durationMinutes"`
	Reason            StudyPlanDeferredReason `json:"reason,omitempty"`
}
type StudyPlanPreview struct {
	PreviewOnly        bool                   `json:"previewOnly"`
	Scope              string                 `json:"scope"`
	RankingPolicy      string                 `json:"rankingPolicy"`
	CandidateLimit     int                    `json:"candidateLimit"`
	OmittedUntimed     int                    `json:"omittedUntimed"`
	OmittedUnavailable int                    `json:"omittedUnavailable"`
	OmittedDuplicate   int                    `json:"omittedDuplicate"`
	TotalMinutes       int                    `json:"totalMinutes"`
	Scheduled          []StudyPlanPreviewItem `json:"scheduled"`
	Deferred           []StudyPlanPreviewItem `json:"deferred"`
}

// Preview is a partial, read-only assessment schedule from a separate
// authoritative catalog. It excludes course, foundation, school and mock
// placements, and never substitutes unverified activity duration or mastery.
func (s *StudyPlanService) Preview(ctx context.Context, actor identity.User, w learning.StudyPlanWrite) (StudyPlanPreview, error) {
	if requireStudent(actor) != nil {
		return StudyPlanPreview{}, ErrForbidden
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	w, err := normalizeStudyPlanWrite(w)
	if err != nil {
		return StudyPlanPreview{}, err
	}
	if err = s.validatePlanScope(ctx, w); err != nil {
		return StudyPlanPreview{}, err
	}
	resolver, ok := s.assessments.(studyPlanPreviewResolver)
	if !ok {
		return StudyPlanPreview{}, ErrConflict
	}
	// Keep the source catalog bounded and use actor identity, never client evidence.
	rows, err := resolver.ListStudyPlanPreviewResources(ctx, actor.ID, w.PathID, w.SubjectIDs, w.CourseIDs, studyPlanPreviewLimit)
	if err != nil {
		return StudyPlanPreview{}, err
	}
	if len(rows) > studyPlanPreviewLimit {
		return StudyPlanPreview{}, ErrConflict
	}
	out := StudyPlanPreview{PreviewOnly: true, Scope: "assessment_only", RankingPolicy: "equal_activity_priority_v1", CandidateLimit: studyPlanPreviewLimit, Scheduled: []StudyPlanPreviewItem{}, Deferred: []StudyPlanPreviewItem{}}
	snapshots := make([]StudyPlanActivitySnapshot, 0, len(rows))
	source := map[string]StudyPlanPreviewItem{}
	seenAssessment := map[string]bool{}
	for _, r := range rows {
		if r.TimeLimitSeconds <= 0 {
			out.OmittedUntimed++
			continue
		}
		if !r.CanStart && !(w.SkipCompletedAssessments && r.Completed) {
			out.OmittedUnavailable++
			continue
		}
		if r.AssessmentVersion < 1 || r.PlacementUpdatedAt.IsZero() || r.PlacementID == "" || r.AssessmentID == "" || r.CourseID != "" ||
			r.AssessmentKind != assessment.KindNormal || r.Slot != assessment.PlacementTests && r.Slot != assessment.PlacementTraining {
			return StudyPlanPreview{}, ErrConflict
		}
		versionKey := fmt.Sprintf("%s:%d", r.AssessmentID, r.AssessmentVersion)
		if seenAssessment[versionKey] {
			out.OmittedDuplicate++
			continue
		}
		seenAssessment[versionKey] = true
		// 10-minute floor matches StudyPlanItemSeed/storage. Untimed resources are omitted,
		// rather than borrowing the legacy guessed 25-minute duration.
		minutes := max(10, (r.TimeLimitSeconds-1)/60+1)
		phase := learning.StudyPlanReview
		if r.Slot == assessment.PlacementTraining {
			phase = learning.StudyPlanPractice
		}
		snapshots = append(snapshots, StudyPlanActivitySnapshot{
			ID: r.PlacementID, Revision: versionKey + ":" + r.PlacementUpdatedAt.UTC().Format(time.RFC3339Nano), PathID: w.PathID, Priority: 1,
			CompletionKnown: true, Completed: r.Completed, Item: learning.StudyPlanItemSeed{SubjectID: r.SubjectID, ItemType: learning.StudyPlanAssessment,
				AssessmentPlacementID: r.PlacementID, DurationMinutes: minutes, Phase: phase}})
		source[r.PlacementID] = StudyPlanPreviewItem{PlacementID: r.PlacementID, AssessmentVersion: r.AssessmentVersion, Title: r.Title, SubjectID: r.SubjectID, DurationMinutes: minutes}
	}
	proposal, err := ProposeStudyPlan(ctx, w, snapshots)
	if err != nil {
		return StudyPlanPreview{}, err
	}
	out.TotalMinutes = proposal.TotalMinutes
	for _, s := range proposal.Scheduled {
		item := source[s.ActivityID]
		item.Date = s.Item.ScheduledDate
		item.Time = s.Item.ScheduledTime
		out.Scheduled = append(out.Scheduled, item)
	}
	for _, d := range proposal.Deferred {
		item := source[d.ActivityID]
		item.Reason = d.Reason
		out.Deferred = append(out.Deferred, item)
	}
	return out, nil
}
