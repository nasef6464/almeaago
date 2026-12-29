package application

import (
	"fmt"

	assessment "github.com/nasef6464/almeaago/internal/assessment/domain"
)

// VerifyATA independently checks the proposal against pinned source metadata.
// It does not reuse solver grouping, counters or state; callers must still
// re-authorize candidates and versions before any future persistence.
func VerifyATA(req ATARequest, candidates []ATACandidate, placements []assessment.QuestionPlacement) error {
	if err := validateATAInput(req, candidates); err != nil {
		return err
	}
	if len(placements) != req.Count {
		return fmt.Errorf("ATA result count mismatch")
	}
	source := make(map[string]ATACandidate, len(candidates))
	passageSource := map[string]int{}
	for _, c := range candidates {
		source[c.Question.ID] = c
		if c.PassageID != "" {
			passageSource[c.PassageID]++
			if passageSource[c.PassageID] > c.PassageSize {
				return fmt.Errorf("ATA source passage has excess members")
			}
		}
	}
	seen := map[string]bool{}
	families := map[string]bool{}
	passages := map[string]int{}
	expected := map[string]int{}
	counts := make([]int, len(req.Quotas))
	seconds, difficulty := 0, 0
	for i, p := range placements {
		c, ok := source[p.QuestionID]
		if !ok || seen[p.QuestionID] || p.QuestionVersion != c.Question.Version || p.SectionID != c.Question.SectionID || p.Points != c.Points || p.SortOrder != i+1 {
			return fmt.Errorf("ATA result references an invalid placement")
		}
		seen[p.QuestionID] = true
		if req.ExcludeExposed && c.Exposed {
			return fmt.Errorf("ATA result contains exposed question")
		}
		if req.DistinctFamilies && c.FamilyID != "" {
			if families[c.FamilyID] {
				return fmt.Errorf("ATA result contains repeated family")
			}
			families[c.FamilyID] = true
		}
		if c.PassageID != "" {
			passages[c.PassageID]++
			expected[c.PassageID] = c.PassageSize
		}
		if req.MaxDurationSeconds > 0 {
			seconds += *c.DurationSeconds
		}
		if req.DifficultySum != nil {
			difficulty += *c.Difficulty
		}
		// Recompute each quota from the actual pinned question, independently.
		for j, q := range req.Quotas {
			switch q.Axis {
			case ATASubject:
				if c.Question.SubjectID == q.ID {
					counts[j]++
				}
			case ATASection:
				if c.Question.SectionID == q.ID {
					counts[j]++
				}
			case ATASkill:
				for _, skill := range c.Question.SkillIDs {
					if skill == q.ID {
						counts[j]++
						break
					}
				}
			}
		}
	}
	for id, n := range passages {
		if n != expected[id] || n != passageSource[id] {
			return fmt.Errorf("ATA result contains incomplete passage")
		}
	}
	for j, q := range req.Quotas {
		if counts[j] < q.Range.Min || counts[j] > q.Range.Max {
			return fmt.Errorf("ATA result violates quota")
		}
	}
	if req.MaxDurationSeconds > 0 && seconds > req.MaxDurationSeconds {
		return fmt.Errorf("ATA result exceeds duration")
	}
	if req.DifficultySum != nil && (difficulty < req.DifficultySum.Min || difficulty > req.DifficultySum.Max) {
		return fmt.Errorf("ATA result violates difficulty range")
	}
	return nil
}
