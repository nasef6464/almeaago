import type { TaxonomyCore, TrainerScope } from '../../../content/api/content-types';

/** Assessment choices fail closed; a path grant includes its subjects, an
 * individual subject grant includes only that subject and its actual path.
 * Creating a path-level mock requires a path-wide grant. */
export function resolveTrainerAssessmentScope(taxonomy: TaxonomyCore | null, scope: TrainerScope | null, mock = false): TaxonomyCore {
  if (!taxonomy || !scope) return { paths: [], subjects: [] };
  const paths = new Set(scope.pathIds);
  const subjects = new Set(scope.subjectIds);
  const allowedSubjects = taxonomy.subjects.filter(s => paths.has(s.pathId) || (!mock && subjects.has(s.id)));
  const allowedPathIds = new Set(allowedSubjects.map(s => s.pathId));
  const allowedPaths = taxonomy.paths.filter(p => allowedPathIds.has(p.id));
  return { paths: allowedPaths, subjects: allowedSubjects.filter(s=>allowedPaths.some(p=>p.id===s.pathId)) };
}
