import { createContext, useContext, type PropsWithChildren } from 'react';
import type { AssessmentEditorPanelProps } from './assessmentEditorTypes';
import type { AssessmentEditorFormState } from './useAssessmentEditorFormState';
import type { AssessmentEditorQuestionBankState } from './useAssessmentEditorQuestionBankState';
import type { AssessmentEditorAutoGenerationState } from './useAssessmentEditorAutoGenerationState';
import type { AssessmentEditorActionsState } from './useAssessmentEditorActions';

export type AssessmentEditorModel = AssessmentEditorFormState &
  AssessmentEditorQuestionBankState &
  AssessmentEditorAutoGenerationState &
  AssessmentEditorActionsState & { p: AssessmentEditorPanelProps };

const AssessmentEditorContext = createContext<AssessmentEditorModel | null>(null);

export function AssessmentEditorProvider({ model, children }: PropsWithChildren<{ model: AssessmentEditorModel }>) {
  return <AssessmentEditorContext.Provider value={model}>{children}</AssessmentEditorContext.Provider>;
}

export function useAssessmentEditorModel() {
  const model = useContext(AssessmentEditorContext);
  if (!model) throw new Error('useAssessmentEditorModel must be used inside AssessmentEditorProvider');
  return model;
}
