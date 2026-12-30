import { QuestionFormulaButton } from './QuestionFormulaComposer';
import type { FormulaControls } from '../hooks/useRichQuestionFields';
import type { QuestionFormulaField } from '../utils/questionFormulaComposer';
import type { ClipboardEvent, Dispatch, FocusEvent, SetStateAction } from 'react';
import type { QuestionCreateState } from '../questionCreate';

type TargetField = QuestionFormulaField;
type RichFocus = (field: TargetField) => (event: FocusEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type RichPaste = (field: TargetField) => (event: ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => void;
type CommonProps = { create: QuestionCreateState; setCreate: Dispatch<SetStateAction<QuestionCreateState>> };

import { MathPhysicsToolbar } from './MathPhysicsToolbar';
import { QuestionFigureLibrary } from './QuestionFigureLibrary';

type Props = CommonProps & { formula: FormulaControls<TargetField>; insertAtCursor: (snippet: string) => void; registerFocus: RichFocus; handleRichPaste: RichPaste; handleInsertDrawing: (dataUrl: string) => void | Promise<void> };

export function QuestionContentSection({ create, setCreate, formula, insertAtCursor, registerFocus, handleRichPaste, handleInsertDrawing }: Props) {
  return (
    <>
          <h3 id="qf-editor-content" className="mt-5 scroll-mt-24 text-sm font-black text-amber-900">المحتوى العلمي</h3>
          <div className="mt-2">
            <MathPhysicsToolbar onInsertSnippet={insertAtCursor} onOpenFormula={()=>formula.openFormula()} previewText={create.text} previewOptions={create.options} previewExplanation={create.explanation} previewPresentation={{...create,numericStyle:create.numericStyle??'context'}} />
          </div>

          <QuestionFormulaButton field="text" formula={formula}/>
          <textarea ref={formula.registerField('text')}
            aria-label="نص السؤال الجديد"
            dir="auto"
            value={create.text}
            onFocus={registerFocus('text')}
            onPaste={handleRichPaste('text')}
            onChange={(e) => setCreate({ ...create, text: e.target.value })}
            placeholder="نص السؤال... يدعم لصق النص والمعادلات من Word أو لصق صورة مباشرة بالضغط على Ctrl+V"
            className="min-h-24 w-full rounded-xl border bg-white p-3 leading-relaxed"
          />
          <QuestionFigureLibrary onInsert={handleInsertDrawing} />
    </>
  );
}
