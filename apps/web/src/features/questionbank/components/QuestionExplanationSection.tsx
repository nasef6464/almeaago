import { QuestionFormulaButton } from './QuestionFormulaComposer';
import type { FormulaControls } from '../hooks/useRichQuestionFields';
import type { QuestionFormulaField } from '../utils/questionFormulaComposer';
import type { ClipboardEvent, Dispatch, FocusEvent, SetStateAction } from 'react';
import type { QuestionCreateState } from '../questionCreate';

type TargetField = QuestionFormulaField;
type RichFocus = (field: TargetField) => (event: FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type RichPaste = (field: TargetField) => (event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type CommonProps = { create: QuestionCreateState; setCreate: Dispatch<SetStateAction<QuestionCreateState>> };

import { QuestionHintField } from './QuestionAuthoringMetadataFields';

type Props = CommonProps & { formula: FormulaControls<TargetField>; registerFocus: RichFocus; handleRichPaste: RichPaste };

export function QuestionExplanationSection({ create, setCreate, formula, registerFocus, handleRichPaste }: Props) {
  return (
    <>
          <h3 id="qf-editor-explanation" className="scroll-mt-24 text-sm font-black text-amber-900">الشرح والتلميحات</h3>
          <QuestionFormulaButton field="explanation" formula={formula}/>
          <textarea ref={formula.registerField('explanation')}
            aria-label="شرح السؤال الجديد"
            dir="auto"
            value={create.explanation}
            onFocus={registerFocus('explanation')}
            onPaste={handleRichPaste('explanation')}
            onChange={(e) => setCreate({ ...create, explanation: e.target.value })}
            placeholder="الشرح وتوضيح الإجابة الصحيحة..."
            className="min-h-20 w-full rounded-xl border p-3 leading-relaxed"
          />
          <QuestionFormulaButton field="solvingStrategy" formula={formula}/>
          <textarea ref={formula.registerField('solvingStrategy')}
            aria-label="استراتيجية الحل السريع للسؤال"
            dir="auto"
            value={create.solvingStrategy}
            onFocus={registerFocus('solvingStrategy')}
            onPaste={handleRichPaste('solvingStrategy')}
            onChange={(e) => setCreate({ ...create, solvingStrategy: e.target.value })}
            placeholder="استراتيجية قياس والحل السريع..."
            className="min-h-16 w-full rounded-xl border p-3 leading-relaxed"
          />

          <QuestionFormulaButton field="hint" formula={formula}/><QuestionHintField create={create} setCreate={setCreate} formula={formula} registerFocus={registerFocus} handleRichPaste={handleRichPaste} />
    </>
  );
}
