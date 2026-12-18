import React from 'react';
import { QuestionAssetImage } from '../../../learning/components/QuestionAssetImage';

interface SmartTeacherQuestionCardProps {
  questionText: string;
  hideQuestionTextFromDisplay: boolean;
  imageUrl: string;
  imageAssetId: string;
  imageAlt: string;
  options: Array<{ index?: number; label?: string; text: string }>;
  selectedOptionIndex?: number | null;
  correctOptionIndex?: number;
}

export function SmartTeacherQuestionCard({
  questionText,
  hideQuestionTextFromDisplay,
  imageUrl,
  imageAssetId,
  imageAlt,
  options,
  selectedOptionIndex,
  correctOptionIndex,
}: SmartTeacherQuestionCardProps) {
  const shouldShow =
    Boolean(!hideQuestionTextFromDisplay && questionText.trim()) ||
    Boolean(imageUrl || imageAssetId) ||
    options.length > 0;

  if (!shouldShow) return null;

  return (
    <div
      data-testid="smart-teacher-question-card"
      className="rounded-2xl border border-slate-800 bg-slate-900/90 px-4 py-3 text-xs sm:text-sm"
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 space-y-2">
          {!hideQuestionTextFromDisplay && questionText.trim() ? (
            <p className="font-bold leading-6 text-slate-100 whitespace-pre-wrap">
              {questionText}
            </p>
          ) : null}

          {imageUrl ? (
            <img
              loading="lazy"
              decoding="async"
              src={imageUrl}
              alt={imageAlt}
              className="max-h-40 rounded-xl border border-slate-700 bg-white object-contain p-1"
            />
          ) : imageAssetId ? (
            <div className="max-w-xs rounded-xl border border-slate-700 bg-white p-1.5">
              <QuestionAssetImage assetId={imageAssetId} alt={imageAlt} />
            </div>
          ) : null}

          {options.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {options.map((opt, idx) => {
                const optIndex = opt.index ?? idx;
                const label = opt.label || String(optIndex + 1);
                const isSelected = selectedOptionIndex === optIndex;
                const isCorrect = correctOptionIndex === optIndex;
                const tone = isCorrect
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                  : isSelected
                  ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
                  : 'border-slate-700 bg-slate-800/70 text-slate-300';
                return (
                  <span
                    key={optIndex}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${tone}`}
                  >
                    <span className="font-black">{label})</span>
                    {!hideQuestionTextFromDisplay ? <span>{opt.text}</span> : null}
                    {isCorrect ? <span className="text-[10px] opacity-80">✓</span> : null}
                    {isSelected && !isCorrect ? <span className="text-[10px] opacity-80">اختيارك</span> : null}
                  </span>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
