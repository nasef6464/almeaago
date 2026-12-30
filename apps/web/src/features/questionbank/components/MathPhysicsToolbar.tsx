import React, { useState } from 'react';
import {QuestionSymbolPalette} from './QuestionSymbolPalette';
import { Eye, EyeOff, Sigma } from 'lucide-react';
import { AutomaticChoiceGrid } from '../../../shared/components/AutomaticChoiceGrid';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { optionLabel, showOptionLabels, showOptionText, type LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { QuestionAssetImage } from '../../learning/components/QuestionAssetImage';

type SymbolCategory = 'qudrat' | 'tahsili_math' | 'physics' | 'chemistry';

interface SymbolItem {
  label: string;
  insert: string;
  title?: string;
}

const CATEGORIES: Array<{ id: SymbolCategory; label: string }> = [
  { id: 'qudrat', label: 'القدرات (عربي)' },
  { id: 'tahsili_math', label: 'التحصيلي / رياضيات (EN)' },
  { id: 'physics', label: 'الفيزياء' },
  { id: 'chemistry', label: 'الكيمياء' },
];

const SYMBOLS: Record<SymbolCategory, SymbolItem[]> = {
  qudrat: [
    { label: 'كسر عربي', insert: '$\\frac{س}{ص}$', title: 'كسر بسط ومقام' },
    { label: 'جذر √', insert: '$\\sqrt{س}$', title: 'جذر تربيعي' },
    { label: 'أس ²', insert: '$س^{2}$', title: 'أس تربيعي' },
    { label: 'س³', insert: '$س^{3}$', title: 'أس تكعيبي' },
    { label: '>', insert: ' > ', title: 'أكبر من' },
    { label: '<', insert: ' < ', title: 'أصغر من' },
    { label: '≥', insert: ' ≥ ', title: 'أكبر من أو يساوي' },
    { label: '≤', insert: ' ≤ ', title: 'أصغر من أو يساوي' },
    { label: '≠', insert: ' ≠ ', title: 'لا يساوي' },
    { label: '≈', insert: ' ≈ ', title: 'يساوي تقريبًا' },
    { label: '×', insert: ' × ', title: 'ضرب' },
    { label: '÷', insert: ' ÷ ', title: 'قسمة' },
    { label: '±', insert: ' ± ', title: 'زائد أو ناقص' },
    { label: '°', insert: '°', title: 'درجة' },
    { label: '%', insert: '%', title: 'نسبة مئوية' },
    { label: '∠', insert: '∠', title: 'زاوية' },
    { label: '△', insert: '△', title: 'مثلث' },
    { label: '⊥', insert: ' ⊥ ', title: 'عمودي على' },
    { label: '∥', insert: ' ∥ ', title: 'يوازي' },
    { label: 'ط', insert: 'ط', title: 'باي بالعربية' },
  ],
  tahsili_math: [
    { label: 'a/b كسر', insert: '$\\frac{a}{b}$' },
    { label: '√x', insert: '$\\sqrt{x}$' },
    { label: 'ⁿ√x', insert: '$\\sqrt[n]{x}$' },
    { label: 'x²', insert: '$x^{2}$' },
    { label: 'x₁', insert: '$x_{1}$' },
    { label: '|x|', insert: '$|x|$' },
    { label: '∫ تكامل', insert: '$\\int_{a}^{b} f(x)\\,dx$' },
    { label: '∑ مجموع', insert: '$\\sum_{i=1}^{n} x_{i}$' },
    { label: 'lim نهاية', insert: '$\\lim_{x \\to \\infty} f(x)$' },
    { label: 'vec متجه', insert: '$\\vec{v}$' },
    { label: 'π', insert: '$\\pi$' },
    { label: 'θ', insert: '$\\theta$' },
    { label: '∞', insert: '$\\infty$' },
    { label: '∈', insert: '$\\in$' },
    { label: '∪', insert: '$\\cup$' },
    { label: '∩', insert: '$\\cap$' },
    { label: '∅', insert: '$\\emptyset$' },
  ],
  physics: [
    { label: 'F⃗ قوة', insert: '$\\vec{F}$' },
    { label: 'v⃗ سرعة', insert: '$\\vec{v}$' },
    { label: 'Δx', insert: '$\\Delta x$' },
    { label: 'θ', insert: '$\\theta$' },
    { label: 'λ', insert: '$\\lambda$' },
    { label: 'μ', insert: '$\\mu$' },
    { label: 'Ω', insert: '$\\Omega$' },
    { label: 'ρ', insert: '$\\rho$' },
    { label: 'ω', insert: '$\\omega$' },
    { label: 'α', insert: '$\\alpha$' },
    { label: 'β', insert: '$\\beta$' },
    { label: 'γ', insert: '$\\gamma$' },
    { label: 'm/s²', insert: '$\\text{m/s}^{2}$' },
    { label: 'kg·m/s', insert: '$\\text{kg}\\cdot\\text{m/s}$' },
    { label: 'N·m', insert: '$\\text{N}\\cdot\\text{m}$' },
    { label: '×10ⁿ', insert: '$\\times 10^{3}$' },
    {label:'قوة F=ma',insert:'$F=ma$'},
    {label:'مصفوفة',insert:'$\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$'},
  ],
  chemistry: [
    {label:'معادلة كيميائية',insert:'$\\ce{2 H2 + O2 -> 2 H2O}$'},
    {label:'وحدات علمية',insert:'$\\pu{3.0 m/s2}$'},
    { label: '→ تفاعل', insert: '$\\rightarrow$' },
    { label: '⇌ اتزان', insert: '$\\rightleftharpoons$' },
    { label: '→Δ تسخين', insert: '$\\xrightarrow{\\Delta}$' },
    { label: 'H₂O', insert: '$H_{2}O$' },
    { label: 'CO₂', insert: '$CO_{2}$' },
    { label: 'H⁺', insert: '$H^{+}$' },
    { label: 'OH⁻', insert: '$OH^{-}$' },
    { label: 'SO₄²⁻', insert: '$SO_{4}^{2-}$' },
    { label: 'ΔH', insert: '$\\Delta H$' },
    { label: '(s)', insert: '$(s)$' },
    { label: '(l)', insert: '$(l)$' },
    { label: '(g)', insert: '$(g)$' },
    { label: '(aq)', insert: '$(aq)$' },
  ],
};

export interface MathPhysicsToolbarProps {
  onInsertSnippet: (snippet: string) => void;
  onOpenFormula: ()=>void;
  previewText: string;
  previewOptions?: string[];
  previewExplanation?: string;
  previewPresentation?: LearnerQuestionPresentation;
  previewStem?: React.ReactNode;
  previewChoiceAssetIds?: string[];
  previewOptionsEmbedded?: boolean;
  previewPersistedOptionCount?: number;
  previewRequired?: boolean;
  previewFooter?: React.ReactNode;
}

export const MathPhysicsToolbar: React.FC<MathPhysicsToolbarProps> = ({
  onInsertSnippet,
  onOpenFormula,
  previewText,
  previewOptions = [],
  previewExplanation = '',
  previewPresentation,
  previewStem,
  previewChoiceAssetIds = [],
  previewOptionsEmbedded,
  previewPersistedOptionCount = 0,
  previewRequired = false,
  previewFooter,
}) => {
  const [category, setCategory] = useState<SymbolCategory>('qudrat');
  const [previewToggled, setPreviewToggled] = useState(false);
  const showPreview = previewToggled || previewRequired;
  const showLabels = previewOptionsEmbedded === undefined || showOptionLabels(previewPresentation, previewOptionsEmbedded);
  const showText = previewOptionsEmbedded === undefined || showOptionText(previewPresentation, previewOptionsEmbedded);
  const showsChoice = (text: string, index: number) => Boolean(
    (showText && text.trim()) ||
    (!previewOptionsEmbedded && previewChoiceAssetIds[index]) ||
    (showLabels && (previewOptionsEmbedded || index < previewPersistedOptionCount)),
  );

  return (
    <div className="rounded-2xl border border-indigo-200 bg-white p-3 shadow-xs space-y-2.5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`rounded-xl px-2.5 py-1 text-xs font-black transition cursor-pointer ${
                category === cat.id
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenFormula}
            className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-black text-indigo-700 hover:bg-indigo-100 cursor-pointer"
          >
            <Sigma size={14} />
            <span>محرر المعادلات</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewToggled((prev) => !prev)}
            disabled={previewRequired}
            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-black cursor-pointer transition ${
              showPreview
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {showPreview ? <EyeOff size={14} /> : <Eye size={14} />}
            <span>{showPreview ? 'إخفاء المعاينة' : 'معاينة الطالب'}</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {SYMBOLS[category].map((item) => (
          <button
            key={`${category}-${item.label}`}
            type="button"
            title={item.title || item.insert}
            onMouseDown={(e) => {
              // Keep focus on the active input/textarea so insertion targets the cursor
              e.preventDefault();
            }}
            onClick={() => onInsertSnippet(category !== 'qudrat' && item.insert.startsWith('$') && item.insert.endsWith('$') ? '$\\almeaaLTR{'+item.insert.slice(1,-1)+'}$':item.insert)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold text-slate-800 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 transition cursor-pointer"
          >
            {item.label}
          </button>
        ))}
      </div>

      <QuestionSymbolPalette onInsert={onInsertSnippet}/>
      {showPreview && (
        <div
          className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2 text-sm"
          data-testid="question-authoring-math-preview"
        >
          <div className="text-[11px] font-black text-emerald-800">معاينة عرض السؤال والمعادلات للطالب:</div>
          {previewStem}
          {previewOptionsEmbedded ? null : previewText.trim() ? (
            <QuestionRichContent
              as="div"
              className="rounded-lg bg-white p-2.5 font-medium leading-relaxed text-slate-900 border border-emerald-100 whitespace-pre-wrap"
              value={previewText}
              presentation={previewPresentation}
            />
          ) : (
            <p className="text-xs text-slate-400">اكتب نص السؤال لمعاينة المعادلات...</p>
          )}
          {previewOptions.some(showsChoice) ? (
            <AutomaticChoiceGrid stemText={previewOptionsEmbedded ? null : previewText}
              presentation={previewPresentation} className="gap-1.5"
              count={previewOptions.filter(showsChoice).length}
              hasImages={!previewOptionsEmbedded && previewChoiceAssetIds.some(Boolean)}
              changeKey={JSON.stringify([previewText,previewOptions,previewChoiceAssetIds,previewPresentation,previewOptionsEmbedded])}>
              {previewOptions.map((opt, idx) =>
                showsChoice(opt, idx) ? (
                  <div
                    key={idx}
                    className="flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 border border-slate-200"
                  >
                    {showLabels ? <span className="font-black text-slate-500">{optionLabel(idx, previewPresentation, previewOptionsEmbedded ? opt : undefined)}</span> : null}
                    {showText && opt.trim() ? <QuestionRichContent className="choice-fit-text" value={opt} presentation={previewPresentation} /> : null}
                    {!previewOptionsEmbedded && previewChoiceAssetIds[idx] ? (
                      <QuestionAssetImage assetId={previewChoiceAssetIds[idx]} alt={`صورة الخيار ${idx + 1}`} className="max-h-24 max-w-full rounded-lg object-contain" />
                    ) : null}
                  </div>
                ) : null,
              )}
            </AutomaticChoiceGrid>
          ) : null}
          {previewExplanation.trim() ? (
            <div className="rounded-lg bg-white p-2 text-xs text-slate-700 border border-slate-200">
              <span className="font-black text-indigo-700">الشرح: </span>
              <QuestionRichContent value={previewExplanation} presentation={previewPresentation} />
            </div>
          ) : null}
          {previewFooter}
        </div>
      )}


    </div>
  );
};
