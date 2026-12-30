import { useMemo, useState } from 'react';
import { pathPresentation } from '../../../shared/questionPresentation';
import type { QuestionPresentationPreset } from '../utils/questionPresentationDefaults';

export function useQuestionImportPresentation(
  defaults: QuestionPresentationPreset,
  paths: ReadonlyArray<{id:string;code:string}> | undefined,
  defaultPathId: string,
) {
  const [batchPresentation, setBatchPresentation] = useState<QuestionPresentationPreset>(() => ({
    numericStyle:'context', ...defaults,
  }));
  const pathCodes = useMemo(()=>Object.fromEntries((paths ?? []).map(path => [path.id, path.code])),[paths]);
  const activePathCode=pathCodes[defaultPathId];
  // The import dry-run binding relies on stable identity across unrelated renders.
  const effectiveBatchPresentation = useMemo(()=>({ ...batchPresentation, ...pathPresentation(batchPresentation, activePathCode) }),[batchPresentation,activePathCode]);
  const pathPolicy = pathPresentation(undefined, activePathCode);
  const hasFixedPathPresentation = Boolean(pathPolicy?.optionLabelStyle && pathPolicy?.mathDirection);
  return { batchPresentation, setBatchPresentation, pathCodes, effectiveBatchPresentation, hasFixedPathPresentation };
}
