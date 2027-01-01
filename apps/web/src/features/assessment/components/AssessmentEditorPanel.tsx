import type { AssessmentEditorPanelProps } from './assessment-editor/assessmentEditorTypes';
import { AssessmentEditorProvider } from './assessment-editor/AssessmentEditorContext';
import { useAssessmentEditorFormState } from './assessment-editor/useAssessmentEditorFormState';
import { useAssessmentEditorQuestionBankState } from './assessment-editor/useAssessmentEditorQuestionBankState';
import { useAssessmentEditorAutoGenerationState } from './assessment-editor/useAssessmentEditorAutoGenerationState';
import { useAssessmentEditorActions } from './assessment-editor/useAssessmentEditorActions';
import { AssessmentEditorChrome } from './assessment-editor/AssessmentEditorChrome';
import { AssessmentEditorStatusBanners } from './assessment-editor/AssessmentEditorStatusBanners';
import { AssessmentEditorInfoTab } from './assessment-editor/AssessmentEditorInfoTab';
import { AssessmentEditorAccessTab } from './assessment-editor/AssessmentEditorAccessTab';
import { AssessmentEditorSectionsTab } from './assessment-editor/AssessmentEditorSectionsTab';
import { AssessmentEditorQuestionsTab } from './assessment-editor/AssessmentEditorQuestionsTab';
import { AssessmentEditorSettingsTab } from './assessment-editor/AssessmentEditorSettingsTab';

export function AssessmentEditorPanel(p: AssessmentEditorPanelProps) {
  const form = useAssessmentEditorFormState(p);
  const bank = useAssessmentEditorQuestionBankState(p, form);
  const auto = useAssessmentEditorAutoGenerationState(p, form, bank);
  const actions = useAssessmentEditorActions(p, form, bank, auto);

  if (form.loading) return <div className="p-10 text-center font-black">جاري تحميل منشئ الاختبار...</div>;
  if (p.schoolDraftSchoolId && !form.detail) return <div className="space-y-3 p-4"><p role="alert" className="text-rose-700">{form.error || 'تعذّر التأكد من المسودة.'}</p><button type="button" onClick={p.onCancel} className="min-h-10 rounded-lg border px-3">العودة للمسودات</button></div>;


  const model = { ...form, ...bank, ...auto, ...actions, p };

  const Container = p.embedded ? 'section' : 'main';
  return (
    <AssessmentEditorProvider model={model}>
      <Container dir="rtl" className="mx-auto max-w-7xl space-y-4">
        {actions.confirmDialog}
        <fieldset disabled={form.saving || form.visibilitySaving} className="contents">
          <AssessmentEditorChrome />
          <AssessmentEditorStatusBanners />
          <AssessmentEditorInfoTab />
          <AssessmentEditorAccessTab />
          <AssessmentEditorSectionsTab />
          <AssessmentEditorQuestionsTab />
          <AssessmentEditorSettingsTab />
        </fieldset>
      </Container>
    </AssessmentEditorProvider>
  );
}
