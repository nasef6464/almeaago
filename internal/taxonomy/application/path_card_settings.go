package application

import taxonomy "github.com/nasef6464/almeaago/internal/taxonomy/domain"

// The old display editor writes nested settings; the path manager writes the
// top-level fields. Normalize only the supplied flags, with explicit top-level
// values winning when a caller supplies conflicting values.
func normalizePathCardSettings(subjects, mocks, packages *bool, settings *taxonomy.PathSettings) (*bool, *bool, *bool, *taxonomy.PathSettings) {
	if settings == nil && subjects == nil && mocks == nil && packages == nil {
		return subjects, mocks, packages, nil
	}
	out := taxonomy.PathSettings{}
	if settings != nil {
		out = *settings
	}
	pick := func(top, nested *bool) *bool {
		if top != nil {
			return top
		}
		return nested
	}
	out.ShowSubjectCards = pick(subjects, out.ShowSubjectCards)
	out.ShowMockExamCard = pick(mocks, out.ShowMockExamCard)
	out.ShowPackageCard = pick(packages, out.ShowPackageCard)
	return out.ShowSubjectCards, out.ShowMockExamCard, out.ShowPackageCard, &out
}
