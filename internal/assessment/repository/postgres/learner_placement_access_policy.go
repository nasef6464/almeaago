package postgres

// The explicit foundation hard lock overrides a free foundation placement.
// Training/tests inherit the subject's default package policy only when the
// placement does not explicitly override access. Private/directed or course
// policies and paid placements retain their existing meaning.
// Reuse this expression for learner reads and staff effective-policy projections; never rewrite definitions,
// pinned versions, staff edit values, or historical attempts.
const learnerPlacementAccessType = `CASE
 WHEN p.slot='foundation'
  AND (p.access_type='free' OR (p.access_type='inherit' AND v.access_type='free'))
  AND COALESCE((SELECT ss.presentation#>'{settings,lockSkillsForNonSubscribers}' = 'true'::jsonb
   FROM subjects ss WHERE ss.path_id=p.path_id AND ss.id=p.subject_id),false)
 THEN 'package'
 WHEN p.slot IN ('training','tests') AND p.access_type='inherit' AND v.access_type='free'
  AND COALESCE((SELECT CASE WHEN p.slot='training' THEN ss.presentation#>'{settings,lockBanksForNonSubscribers}'
   ELSE ss.presentation#>'{settings,lockTestsForNonSubscribers}' END = 'true'::jsonb
   FROM subjects ss WHERE ss.path_id=p.path_id AND ss.id=p.subject_id),false)
 THEN 'package'
 ELSE p.access_type END`
