import { optionLabel, type NumericStyle } from '../../../shared/questionPresentation';
import { ImagePlus, Loader2 } from 'lucide-react';
import type { ImportPendingKind } from '../hooks/useQuestionImportUpload';

interface QuestionImportMediaFactoryBarProps {
  isAdmin: boolean;
  eligibleStaff: Array<{ id: string; name: string; email: string }>;
  assignedTeacherId: string;
  onAssignedTeacherChange: (id: string) => void;
  assignedReviewerId: string;
  onAssignedReviewerChange: (id: string) => void;
  docCode: string;
  onDocCodeChange: (code: string) => void;
  pdfPage: number;
  onPdfPageChange: (page: number) => void;
  printedPage: number;
  onPrintedPageChange: (page: number) => void;
  startQuestionNum: number;
  onStartQuestionNumChange: (num: number) => void;
  defaultDifficulty: 'easy' | 'medium' | 'hard';
  onDefaultDifficultyChange: (difficulty: 'easy' | 'medium' | 'hard') => void;
  defaultCorrectIndex: string;
  onDefaultCorrectIndexChange: (index: string) => void;
  optionLabelStyle: 'arabic' | 'latin';
  fixedPathPresentation?: boolean;
  onOptionLabelStyleChange: (style: 'arabic' | 'latin') => void;
  mathDirection: 'ltr' | 'rtl';
  onMathDirectionChange: (direction: 'ltr' | 'rtl') => void;
  numericStyle: NumericStyle;
  onNumericStyleChange: (value:NumericStyle)=>void;
  skillId: string;
  onSkillIdChange: (skillId: string) => void;
  skills: Array<{ id: string; name: string; code?: string }>;
  pending: ImportPendingKind;
  uploadStatus: string;
  onBatchImageUpload: (files: FileList | null) => void;
}

export function QuestionImportMediaFactoryBar({
  isAdmin,
  eligibleStaff,
  assignedTeacherId,
  onAssignedTeacherChange,
  assignedReviewerId,
  onAssignedReviewerChange,
  docCode,
  onDocCodeChange,
  pdfPage,
  onPdfPageChange,
  printedPage,
  onPrintedPageChange,
  startQuestionNum,
  onStartQuestionNumChange,
  defaultDifficulty,
  onDefaultDifficultyChange,
  defaultCorrectIndex,
  onDefaultCorrectIndexChange,
  optionLabelStyle,
  fixedPathPresentation = false,
  onOptionLabelStyleChange,
  mathDirection,
  onMathDirectionChange,
  numericStyle,onNumericStyleChange,
  skillId,
  onSkillIdChange,
  skills,
  pending,
  uploadStatus,
  onBatchImageUpload,
}: QuestionImportMediaFactoryBarProps) {
  return (
    <div
      data-testid="question-import-media-factory"
      className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3 space-y-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-black text-indigo-950">
          مصنع الصور الجماعي (تحويل WebP + بصمة SHA-256 + رفع R2)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && eligibleStaff.length > 0 ? (
            <div data-testid="batch-academic-assignment" className="flex flex-wrap items-center gap-2">
              <select
                aria-label="المؤلف المكلف للدفعة"
                value={assignedTeacherId}
                onChange={(e) => onAssignedTeacherChange(e.target.value)}
                disabled={pending !== null}
                className="rounded-lg border bg-white px-2 py-1 text-xs"
              >
                <option value="">المؤلف المكلف (اختياري)</option>
                {eligibleStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.email})
                  </option>
                ))}
              </select>
              <select
                aria-label="المراجع العلمي المكلف للدفعة"
                value={assignedReviewerId}
                onChange={(e) => onAssignedReviewerChange(e.target.value)}
                disabled={pending !== null}
                className="rounded-lg border bg-white px-2 py-1 text-xs"
              >
                <option value="">المراجع العلمي المكلف (اختياري)</option>
                {eligibleStaff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.email})
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <input
            aria-label="رمز المستند"
            dir="ltr"
            value={docCode}
            onChange={(e) => onDocCodeChange(e.target.value)}
            disabled={pending !== null}
            placeholder="DOC01"
            className="w-20 rounded-lg border bg-white px-2 py-1 text-xs font-mono"
          />
          <input
            aria-label="صفحة PDF"
            type="number"
            min={1}
            value={pdfPage}
            onChange={(e) => onPdfPageChange(Number(e.target.value) || 1)}
            disabled={pending !== null}
            className="w-16 rounded-lg border bg-white px-2 py-1 text-xs"
          />
          <input
            aria-label="الصفحة المطبوعة"
            type="number"
            min={1}
            value={printedPage}
            onChange={(e) => onPrintedPageChange(Number(e.target.value) || 1)}
            disabled={pending !== null}
            className="w-16 rounded-lg border bg-white px-2 py-1 text-xs"
          />
          <input
            aria-label="أول رقم سؤال"
            type="number"
            min={0}
            value={startQuestionNum}
            onChange={(e) => onStartQuestionNumChange(Number(e.target.value) || 0)}
            disabled={pending !== null}
            className="w-16 rounded-lg border bg-white px-2 py-1 text-xs"
          />
          <select
            aria-label="الصعوبة الافتراضية"
            value={defaultDifficulty}
            onChange={(e) =>
              onDefaultDifficultyChange(e.target.value as 'easy' | 'medium' | 'hard')
            }
            disabled={pending !== null}
            className="rounded-lg border bg-white px-2 py-1 text-xs font-bold"
          >
            <option value="easy">سهل</option>
            <option value="medium">متوسط</option>
            <option value="hard">صعب</option>
          </select>
          <select
            aria-label="الإجابة الصحيحة"
            value={defaultCorrectIndex}
            onChange={(e) => onDefaultCorrectIndexChange(e.target.value)}
            disabled={pending !== null}
            className="rounded-lg border bg-white px-2 py-1 text-xs font-bold"
          >
            <option value="">اختر الإجابة...</option>
            {[0,1,2,3].map(index => <option key={index} value={index}>{optionLabel(index, {optionLabelStyle})} ({index})</option>)}
          </select>
          <span className="text-[11px] font-bold text-indigo-900">افتراضيات الدفعة:</span>
          <select
            aria-label="حروف اختيارات الدفعة"
            value={optionLabelStyle}
            onChange={(e) => onOptionLabelStyleChange(e.target.value as 'arabic' | 'latin')}
            disabled={pending !== null || fixedPathPresentation}
            title={fixedPathPresentation ? "تحدده سياسة المسار" : undefined}
            className="rounded-lg border bg-white px-2 py-1 text-xs font-bold"
          >
            <option value="arabic">أ–د</option>
            <option value="latin">A–D</option>
          </select>
          <select
            aria-label="اتجاه رياضيات الدفعة"
            value={mathDirection}
            onChange={(e) => onMathDirectionChange(e.target.value as 'ltr' | 'rtl')}
            disabled={pending !== null || fixedPathPresentation}
            title={fixedPathPresentation ? "تحدده سياسة المسار" : undefined}
            className="rounded-lg border bg-white px-2 py-1 text-xs font-bold"
          >
            <option value="ltr">LTR</option>
            <option value="rtl">RTL</option>
          </select>
          <select aria-label="شكل أرقام الدفعة" value={numericStyle} onChange={e=>onNumericStyleChange(e.target.value as NumericStyle)} disabled={pending!==null} className="rounded-lg border bg-white px-2 py-1 text-xs font-bold">
            <option value="context">الأرقام حسب السياق</option><option value="arabic-indic">١٢٣</option><option value="western">123</option><option value="preserve">كما كُتبت</option>
          </select>
          {skills.length > 0 ? (
            <select
              aria-label="المهارة الرئيسية للاستيراد"
              value={skillId}
              onChange={(e) => onSkillIdChange(e.target.value)}
              disabled={pending !== null}
              className="rounded-lg border bg-white px-2 py-1 text-xs font-bold"
            >
              <option value="">اختر المهارة الرئيسية...</option>
              {skills.map((sk) => (
                <option key={sk.id} value={sk.id}>
                  {sk.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              aria-label="المهارة الرئيسية للاستيراد"
              dir="ltr"
              value={skillId}
              onChange={(e) => onSkillIdChange(e.target.value)}
              disabled={pending !== null}
              placeholder="Skill UUID"
              className="w-40 rounded-lg border bg-white px-2 py-1 text-xs font-mono"
            />
          )}
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-black text-white hover:bg-indigo-700">
            {pending === 'upload' ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <ImagePlus size={14} />
            )}
            <span>رفع صور الأسئلة (WebP/R2)</span>
            <input
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp"
              disabled={pending !== null}
              className="hidden"
              onChange={(e) => onBatchImageUpload(e.target.files)}
            />
          </label>
        </div>
      </div>
      {uploadStatus && <p role="status" className="text-xs font-bold text-indigo-900">{uploadStatus}</p>}
    </div>
  );
}
