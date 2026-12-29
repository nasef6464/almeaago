package application

import (
	"context"
	"fmt"
	"math"
	"sort"
	"time"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// ATA is a bounded proposal-only optimizer. Every candidate must already be
// authorized, approved, scorable and pinned by the application. This package
// neither queries the bank nor grants access, publishes or changes scoring.
type ATACandidate struct {
	Question                    assessment.EligibleSelfQuizQuestion
	Points                      float64 // Existing approved placement points; never inferred by ATA.
	Relevance, Discrimination   *int    // Caller-verified nonnegative fixed-point values, 0..10000.
	DurationSeconds, Difficulty *int    // Verified metadata; units are chosen by a versioned policy.
	ExposedKnown, Exposed       bool
	PassageKnown                bool // Explicit membership evidence, including "no passage".
	PassageID                   string
	PassageSize                 int // Expected complete number of questions in the original passage.
	FamilyKnown                 bool
	FamilyID                    string
}

type ATAAxis string

const (
	ATASkill   ATAAxis = "skill"
	ATASubject ATAAxis = "subject"
	ATASection ATAAxis = "section"
)

type ATARange struct{ Min, Max int }
type ATAQuota struct {
	Axis  ATAAxis
	ID    string
	Range ATARange
}
type ATARequest struct {
	PathID                           string // Mandatory exact authorized path.
	ConstraintOnly                   bool   // No score or points assumptions; verify feasibility only.
	Count                            int
	Quotas                           []ATAQuota // Multi-skill items count once toward each matching skill.
	MaxDurationSeconds               int        // Zero disables; otherwise all durations must be known.
	DifficultySum                    *ATARange  // Inclusive sum, not a calibrated score; nil disables.
	ExcludeExposed, DistinctFamilies bool
	NodeLimit                        int // Zero selects a conservative default; no unbounded searches.
}
type ATAStatus string

const (
	ATAOptimal    ATAStatus = "OPTIMAL"
	ATAFeasible   ATAStatus = "FEASIBLE"
	ATAInfeasible ATAStatus = "INFEASIBLE"
	ATAUnknown    ATAStatus = "UNKNOWN"
)

type ATAResult struct {
	Status     ATAStatus
	Placements []assessment.QuestionPlacement
	Objective  int64
	Nodes      int
	StopReason string // node_limit, deadline, canceled, or exhausted
}

const (
	ataMaxCandidates = 5000
	ataMaxCount      = 500
	ataMaxQuotas     = 64
	ataMaxNodes      = 200000
	ataDefaultNodes  = 50000
	ataMetadataMax   = 1000000
	ataScoreMax      = 10000
	ataWallBudget    = 2 * time.Second
)

func validATARange(r ATARange, max int) bool { return r.Min >= 0 && r.Min <= r.Max && r.Max <= max }
func validATAInt(v *int, min, max int) bool  { return v != nil && *v >= min && *v <= max }

func validateATAInput(req ATARequest, candidates []ATACandidate) error {
	if req.PathID == "" || req.Count < 1 || req.Count > ataMaxCount || len(candidates) > ataMaxCandidates || len(req.Quotas) > ataMaxQuotas || req.MaxDurationSeconds < 0 || req.MaxDurationSeconds > ataMaxCount*ataMetadataMax || req.NodeLimit < 0 || req.NodeLimit > ataMaxNodes {
		return fmt.Errorf("invalid or oversized ATA request")
	}
	if req.DifficultySum != nil && !validATARange(*req.DifficultySum, req.Count*ataMetadataMax) {
		return fmt.Errorf("invalid ATA difficulty range")
	}
	quotas := map[struct {
		axis ATAAxis
		id   string
	}]bool{}
	for _, q := range req.Quotas {
		k := struct {
			axis ATAAxis
			id   string
		}{q.Axis, q.ID}
		if q.ID == "" || (q.Axis != ATASkill && q.Axis != ATASubject && q.Axis != ATASection) || !validATARange(q.Range, req.Count) || quotas[k] {
			return fmt.Errorf("invalid or duplicate ATA quota")
		}
		quotas[k] = true
	}
	ids := map[string]bool{}
	passages := map[string]int{}
	for _, c := range candidates {
		q := c.Question
		if q.ID == "" || q.Version < 1 || q.PathID != req.PathID || q.SubjectID == "" || (!req.ConstraintOnly && q.SectionID == "") || len(q.SkillIDs) > 128 || ids[q.ID] || (!req.ConstraintOnly && c.Points <= 0) || (req.ConstraintOnly && c.Points != 0) || math.IsNaN(c.Points) || math.IsInf(c.Points, 0) {
			return fmt.Errorf("invalid or duplicate ATA pinned candidate")
		}
		ids[q.ID] = true
		if (!req.ConstraintOnly && (!validATAInt(c.Relevance, 0, ataScoreMax) || !validATAInt(c.Discrimination, 0, ataScoreMax))) || (req.ConstraintOnly && (c.Relevance != nil || c.Discrimination != nil)) || (req.ExcludeExposed && !c.ExposedKnown) || (req.DistinctFamilies && !c.FamilyKnown) || !c.PassageKnown {
			return fmt.Errorf("missing or invalid required ATA evidence")
		}
		if req.MaxDurationSeconds > 0 && !validATAInt(c.DurationSeconds, 1, ataMetadataMax) || req.DifficultySum != nil && !validATAInt(c.Difficulty, 0, ataMetadataMax) {
			return fmt.Errorf("missing or invalid ATA duration/difficulty")
		}
		if (c.PassageID == "" && c.PassageSize != 0) || (c.PassageID != "" && (c.PassageSize < 1 || c.PassageSize > ataMaxCandidates)) {
			return fmt.Errorf("invalid ATA passage membership")
		}
		if c.PassageID != "" {
			if n, ok := passages[c.PassageID]; ok && n != c.PassageSize {
				return fmt.Errorf("inconsistent ATA passage size")
			}
			passages[c.PassageID] = c.PassageSize
		}
	}
	return nil
}

type ataGroup struct {
	key                 string
	members             []ATACandidate
	score               int64
	counts              []int
	seconds, difficulty int
	families            []string
}

func ataScore(c ATACandidate) int64 { return int64(*c.Relevance) * int64(*c.Discrimination) }
func ataMatches(q ATAQuota, c ATACandidate) bool {
	switch q.Axis {
	case ATASubject:
		return c.Question.SubjectID == q.ID
	case ATASection:
		return c.Question.SectionID == q.ID
	case ATASkill:
		for _, id := range c.Question.SkillIDs {
			if id == q.ID {
				return true
			}
		}
	}
	return false
}

func buildATAGroups(req ATARequest, candidates []ATACandidate) ([]ataGroup, error) {
	byKey := map[string][]ATACandidate{}
	for _, c := range candidates {
		key := "q:" + c.Question.ID
		if c.PassageID != "" {
			key = "p:" + c.PassageID
		}
		byKey[key] = append(byKey[key], c)
	}
	groups := make([]ataGroup, 0, len(byKey))
	for key, members := range byKey {
		if members[0].PassageID != "" {
			if len(members) > members[0].PassageSize {
				return nil, fmt.Errorf("ATA passage has excess members")
			}
			if len(members) < members[0].PassageSize {
				continue
			} // Inaccessible/incomplete passage cannot be selected.
		}
		if len(members) > req.Count {
			continue
		}
		sort.Slice(members, func(i, j int) bool { return members[i].Question.ID < members[j].Question.ID })
		g := ataGroup{key: key, members: members, counts: make([]int, len(req.Quotas))}
		families := map[string]bool{}
		allowed := true
		for _, c := range members {
			if req.ExcludeExposed && c.Exposed {
				allowed = false
				break
			}
			if req.DistinctFamilies && c.FamilyID != "" {
				if families[c.FamilyID] {
					allowed = false
					break
				}
				families[c.FamilyID] = true
				g.families = append(g.families, c.FamilyID)
			}
			for i, q := range req.Quotas {
				if ataMatches(q, c) {
					g.counts[i]++
				}
			}
			if !req.ConstraintOnly {
				g.score += ataScore(c)
			}
			if req.MaxDurationSeconds > 0 {
				g.seconds += *c.DurationSeconds
			}
			if req.DifficultySum != nil {
				g.difficulty += *c.Difficulty
			}
		}
		if allowed {
			groups = append(groups, g)
		}
	}
	sort.Slice(groups, func(i, j int) bool {
		if groups[i].score != groups[j].score {
			return groups[i].score > groups[j].score
		}
		return groups[i].key < groups[j].key
	})
	return groups, nil
}

type ataSearch struct {
	req              ATARequest
	ctx              context.Context
	groups           []ataGroup
	suffixCount      []int
	suffixScore      []int64
	suffixDifficulty []int
	suffixQuotas     [][]int
	counts           []int
	families         map[string]bool
	selected, best   []int
	nodes, limit     int
	found            bool
	bestScore        int64
	stop             string
}

// OptimizeATA searches deterministically under a node cap and wall/context
// budget. The first deterministic optimum wins ties. Exhaustion is the only
// basis for OPTIMAL or INFEASIBLE; never return an unverified partial form.
func OptimizeATA(ctx context.Context, req ATARequest, candidates []ATACandidate) (ATAResult, error) {
	ctx, cancel := context.WithTimeout(ctx, ataWallBudget)
	defer cancel()
	if err := validateATAInput(req, candidates); err != nil {
		return ATAResult{}, err
	}
	if ctx.Err() != nil {
		reason := "canceled"
		if ctx.Err() == context.DeadlineExceeded {
			reason = "deadline"
		}
		return ATAResult{Status: ATAUnknown, StopReason: reason}, nil
	}
	groups, err := buildATAGroups(req, candidates)
	if err != nil {
		return ATAResult{}, err
	}
	s := newATASearch(ctx, req, groups)
	s.visit(0, 0, 0, 0, 0)
	return s.result(candidates)
}

func newATASearch(ctx context.Context, req ATARequest, groups []ataGroup) *ataSearch {
	n := len(groups)
	s := &ataSearch{req: req, ctx: ctx, groups: groups, counts: make([]int, len(req.Quotas)), families: map[string]bool{},
		suffixCount: make([]int, n+1), suffixScore: make([]int64, n+1), suffixDifficulty: make([]int, n+1), suffixQuotas: make([][]int, n+1), limit: req.NodeLimit}
	if s.limit == 0 {
		s.limit = ataDefaultNodes
	}
	s.suffixQuotas[n] = make([]int, len(req.Quotas))
	for i := n - 1; i >= 0; i-- {
		g := groups[i]
		s.suffixCount[i] = s.suffixCount[i+1] + len(g.members)
		s.suffixScore[i] = s.suffixScore[i+1] + g.score
		// A bound above every possible form difficulty adds no pruning value.
		s.suffixDifficulty[i] = min(s.req.Count*ataMetadataMax, s.suffixDifficulty[i+1]+g.difficulty)
		s.suffixQuotas[i] = make([]int, len(req.Quotas))
		for j := range req.Quotas {
			s.suffixQuotas[i][j] = s.suffixQuotas[i+1][j] + g.counts[j]
		}
	}
	return s
}

func (s *ataSearch) visit(i, count, seconds, difficulty int, score int64) {
	if s.stop != "" {
		return
	}
	if err := s.ctx.Err(); err != nil {
		s.stop = "canceled"
		if err == context.DeadlineExceeded {
			s.stop = "deadline"
		}
		return
	}
	if s.nodes >= s.limit {
		s.stop = "node_limit"
		return
	}
	s.nodes++
	if count > s.req.Count || count+s.suffixCount[i] < s.req.Count || (s.found && score+s.suffixScore[i] <= s.bestScore) {
		return
	}
	if s.req.MaxDurationSeconds > 0 && seconds > s.req.MaxDurationSeconds {
		return
	}
	if r := s.req.DifficultySum; r != nil && (difficulty > r.Max || difficulty+s.suffixDifficulty[i] < r.Min) {
		return
	}
	for j, q := range s.req.Quotas {
		if s.counts[j] > q.Range.Max || s.counts[j]+s.suffixQuotas[i][j] < q.Range.Min {
			return
		}
	}
	if count == s.req.Count {
		if r := s.req.DifficultySum; r != nil && difficulty < r.Min {
			return
		}
		for j, q := range s.req.Quotas {
			if s.counts[j] < q.Range.Min {
				return
			}
		}
		if !s.found || score > s.bestScore {
			s.found = true
			s.bestScore = score
			s.best = append(s.best[:0], s.selected...)
		}
		return
	}
	if i == len(s.groups) {
		return
	}
	g := s.groups[i]
	if s.canTake(g, count, seconds, difficulty) {
		s.selected = append(s.selected, i)
		for _, f := range g.families {
			s.families[f] = true
		}
		for j, n := range g.counts {
			s.counts[j] += n
		}
		s.visit(i+1, count+len(g.members), seconds+g.seconds, difficulty+g.difficulty, score+g.score)
		for j, n := range g.counts {
			s.counts[j] -= n
		}
		for _, f := range g.families {
			delete(s.families, f)
		}
		s.selected = s.selected[:len(s.selected)-1]
	}
	s.visit(i+1, count, seconds, difficulty, score)
}
func (s *ataSearch) canTake(g ataGroup, count, seconds, difficulty int) bool {
	if count+len(g.members) > s.req.Count || (s.req.MaxDurationSeconds > 0 && seconds+g.seconds > s.req.MaxDurationSeconds) {
		return false
	}
	if r := s.req.DifficultySum; r != nil && difficulty+g.difficulty > r.Max {
		return false
	}
	for i, q := range s.req.Quotas {
		if s.counts[i]+g.counts[i] > q.Range.Max {
			return false
		}
	}
	for _, f := range g.families {
		if s.families[f] {
			return false
		}
	}
	return true
}
func (s *ataSearch) result(candidates []ATACandidate) (ATAResult, error) {
	r := ATAResult{Nodes: s.nodes, StopReason: s.stop}
	if r.StopReason == "" {
		r.StopReason = "exhausted"
	}
	if !s.found {
		r.Status = ATAInfeasible
		if s.stop != "" {
			r.Status = ATAUnknown
		}
		return r, nil
	}
	r.Status = ATAOptimal
	if s.stop != "" {
		r.Status = ATAFeasible
	}
	r.Objective = s.bestScore
	for _, i := range s.best {
		for _, c := range s.groups[i].members {
			r.Placements = append(r.Placements, assessment.QuestionPlacement{QuestionID: c.Question.ID, QuestionVersion: c.Question.Version, SectionID: c.Question.SectionID, SortOrder: len(r.Placements) + 1, Points: c.Points})
		}
	}
	if err := VerifyATA(s.req, candidates, r.Placements); err != nil {
		return ATAResult{}, fmt.Errorf("ATA verifier rejected proposal: %w", err)
	}
	return r, nil
}
