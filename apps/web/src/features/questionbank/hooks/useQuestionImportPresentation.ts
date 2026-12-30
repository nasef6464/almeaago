import { useState } from 'react';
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
  const pathCodes = Object.fromEntries((paths ?? []).map(path => [path.id, path.code]));
  const effectiveBatchPresentation = { ...batchPresentation, ...pathPresentation(batchPresentation, pathCodes[defaultPathId]) };
  const pathPolicy = pathPresentation(undefined, pathCodes[defaultPathId]);
  const hasFixedPathPresentation = Boolean(pathPolicy?.optionLabelStyle && pathPolicy?.mathDirection);
  return { batchPresentation, setBatchPresentation, pathCodes, effectiveBatchPresentation, hasFixedPathPresentation };
}
