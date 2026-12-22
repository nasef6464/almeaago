import { Clock, HelpCircle, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { optionLabel } from '../../../shared/questionPresentation';
import type { SharedVideoPlayerHandle } from '../../learning/components/SharedVideoPlayer';
import type { InteractiveVideoQuestion } from './lessonEditorConstants';
import { VideoQuestionPicker } from './VideoQuestionPicker';

interface LessonInteractiveQuestionsSectionProps {
  pathId: string;
  subjectId: string;
  canMutate: boolean;
  videoUrl: string;
  previewVideoTime: number;
  previewPlayerRef: MutableRefObject<SharedVideoPlayerHandle | null>;
  interactiveQuestions: InteractiveVideoQuestion[];
  setInteractiveQuestions: Dispatch<SetStateAction<InteractiveVideoQuestion[]>>;
  showQuestionPicker: boolean;
  setShowQuestionPicker: (value: boolean) => void;
  onAddManual: () => void;
  onUpdateQuestion: (id: string, updater: (prev: InteractiveVideoQuestion) => InteractiveVideoQuestion) => void;
  onRemoveQuestion: (id: string) => void;
}

export function LessonInteractiveQuestionsSection({
  pathId,
  subjectId,
  canMutate,
  videoUrl,
  previewVideoTime,
  previewPlayerRef,
  interactiveQuestions,
  setInteractiveQuestions,
  showQuestionPicker,
  setShowQuestionPicker,
  onAddManual,
  onUpdateQuestion,
  onRemoveQuestion,
}: LessonInteractiveQuestionsSectionProps) {
  return (
    <section className="rounded-3xl border border-indigo-100 bg-indigo-50/40 p-5 shadow-sm sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-black text-gray-900 flex items-center gap-2">
            <HelpCircle size={18} className="text-indigo-600" /> أسئلة داخل الفيديو (Interactive Video)
          </h4>
          <p className="text-xs font-bold text-gray-500 mt-0.5">
            تظهر للطالب عند توقيت محدد أثناء تشغيل الفيديو لتثبيت المفهوم وتجميد الفيديو للمتابعة.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canMutate}
            onClick={() => setShowQuestionPicker(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 cursor-pointer shadow-xs"
          >
            <Search size={15} /> اختيار من بنك الأسئلة
          </button>
          <button
            type="button"
            disabled={!canMutate}
            onClick={onAddManual}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer shadow-xs"
          >
            <Plus size={15} /> إضافة سؤال يدوي
          </button>
        </div>
      </div>

      {showQuestionPicker && (
        <VideoQuestionPicker
          context={{ pathId, subjectId }}
          excludedQuestionIds={interactiveQuestions.map((q) => q.id)}
          selectionMode="multiple"
          onConfirm={(selectedQuestions) => {
            const newItems: InteractiveVideoQuestion[] = selectedQuestions.map((sq, i) => ({
              id: sq.id || `iq-${Date.now()}-${i}`,
              timestamp: 30 * (interactiveQuestions.length + i + 1),
              rewatchTimestamp: 0,
              actionOnFail: 'rewatch',
              mustPass: true,
              inlineQuestion: {
                text: sq.text,
                options: sq.options,
                correctOptionIndex: sq.correctOptionIndex,
                passage: sq.passage,
                imageUrl: sq.imageUrl,
                learnerPresentation: sq.learnerPresentation,
              },
            }));
            setInteractiveQuestions((prev) => [...prev, ...newItems]);
            setShowQuestionPicker(false);
          }}
          onClose={() => setShowQuestionPicker(false)}
        />
      )}

      {interactiveQuestions.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-indigo-200 bg-white p-6 text-center text-xs font-bold text-gray-400">
          لا توجد أسئلة تفاعلية مضافة لهذا الفيديو بعد. أضف سؤالاً ليظهر في توقيت محدد أثناء المشاهدة.
        </div>
      ) : (
        <div className="space-y-3">
          {interactiveQuestions.map((q, idx) => {
            const minutes = Math.floor(q.timestamp / 60);
            const seconds = q.timestamp % 60;
            const rewatchMin = Math.floor(q.rewatchTimestamp / 60);
            const rewatchSec = q.rewatchTimestamp % 60;
            return (
              <div key={q.id} className="rounded-2xl border border-indigo-100 bg-white p-4 shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg">
                    سؤال {idx + 1}
                  </span>
                  <button
                    type="button"
                    disabled={!canMutate}
                    onClick={() => onRemoveQuestion(q.id)}
                    className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 transition cursor-pointer"
                    title="حذف السؤال"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-black text-gray-700 mb-1">نص السؤال *</label>
                  <input
                    disabled={!canMutate}
                    value={q.inlineQuestion.text}
                    onChange={(e) =>
                      onUpdateQuestion(q.id, (prev) => ({
                        ...prev,
                        inlineQuestion: { ...prev.inlineQuestion, text: e.target.value },
                      }))
                    }
                    placeholder="اكتب نص السؤال الذي سيظهر للطالب في هذا التوقيت..."
                    className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs font-bold"
                  />
                  {q.inlineQuestion.text.includes('$') ? (
                    <div className="mt-1.5 rounded-lg border border-indigo-100 bg-indigo-50/60 p-2 text-xs text-indigo-900">
                      <span className="font-bold text-[10px] text-indigo-600 block mb-0.5">معاينة المعادلات (KaTeX):</span>
                      <QuestionRichContent
                        as="div"
                        value={q.inlineQuestion.text}
                        mathDirection={q.inlineQuestion.learnerPresentation?.mathDirection}
                      />
                    </div>
                  ) : null}
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {q.inlineQuestion.options.map((opt, optIdx) => (
                    <div key={optIdx} className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-black text-slate-600">
                        {optionLabel(optIdx, q.inlineQuestion.learnerPresentation)}
                      </span>
                      <input
                        disabled={!canMutate}
                        value={opt}
                        onChange={(e) => {
                          const newOpts = [...q.inlineQuestion.options];
                          newOpts[optIdx] = e.target.value;
                          onUpdateQuestion(q.id, (prev) => ({
                            ...prev,
                            inlineQuestion: { ...prev.inlineQuestion, options: newOpts },
                          }));
                        }}
                        placeholder={`الخيار ${optIdx + 1}`}
                        className="min-w-0 flex-1 rounded-xl border border-gray-200 px-2.5 py-1.5 text-xs font-medium"
                      />
                      <input
                        type="radio"
                        name={`correct-opt-${q.id}`}
                        checked={q.inlineQuestion.correctOptionIndex === optIdx}
                        onChange={() =>
                          onUpdateQuestion(q.id, (prev) => ({
                            ...prev,
                            inlineQuestion: { ...prev.inlineQuestion, correctOptionIndex: optIdx },
                          }))
                        }
                        className="accent-emerald-600 cursor-pointer"
                        title="الإجابة الصحيحة"
                      />
                    </div>
                  ))}
                </div>

                <div className="space-y-2 pt-2 border-t border-gray-100">
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-600 mb-1">التوقيت: دقيقة</label>
                      <input
                        disabled={!canMutate}
                        type="number"
                        min={0}
                        value={minutes}
                        onChange={(e) =>
                          onUpdateQuestion(q.id, (prev) => ({
                            ...prev,
                            timestamp: Math.max(0, Number(e.target.value) || 0) * 60 + (prev.timestamp % 60),
                          }))
                        }
                        className="w-full rounded-xl border border-gray-200 p-2 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-600 mb-1">التوقيت: ثانية</label>
                      <input
                        disabled={!canMutate}
                        type="number"
                        min={0}
                        max={59}
                        value={seconds}
                        onChange={(e) =>
                          onUpdateQuestion(q.id, (prev) => ({
                            ...prev,
                            timestamp: Math.floor(prev.timestamp / 60) * 60 + Math.min(59, Math.max(0, Number(e.target.value) || 0)),
                          }))
                        }
                        className="w-full rounded-xl border border-gray-200 p-2 text-xs font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-600 mb-1">عند الخطأ</label>
                      <select
                        disabled={!canMutate}
                        value={q.actionOnFail}
                        onChange={(e) =>
                          onUpdateQuestion(q.id, (prev) => ({
                            ...prev,
                            actionOnFail: e.target.value as 'continue' | 'rewatch',
                          }))
                        }
                        className="w-full rounded-xl border border-gray-200 bg-white p-2 text-xs font-bold"
                      >
                        <option value="continue">متابعة الدرس</option>
                        <option value="rewatch">إعادة المشاهدة من مقطع</option>
                      </select>
                    </div>
                    <div className="flex items-end pb-1">
                      <label className="flex items-center gap-2 text-xs font-black text-gray-700 cursor-pointer">
                        <input
                          disabled={!canMutate}
                          type="checkbox"
                          checked={q.mustPass}
                          onChange={(e) =>
                            onUpdateQuestion(q.id, (prev) => ({
                              ...prev,
                              mustPass: e.target.checked,
                            }))
                          }
                          className="accent-indigo-600 h-4 w-4 rounded"
                        />
                        إجابة مطلوبة للمتابعة
                      </label>
                    </div>
                  </div>

                  {videoUrl ? (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={!canMutate}
                        onClick={() => {
                          const time = previewPlayerRef.current
                            ? Math.floor(previewPlayerRef.current.currentTime)
                            : previewVideoTime;
                          onUpdateQuestion(q.id, (prev) => ({ ...prev, timestamp: time }));
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100 transition cursor-pointer"
                        title="استخدام موضع تشغيل الفيديو الحالي كزمن ظهور السؤال"
                      >
                        <Clock size={13} />
                        استخدام توقيت المشغل الحالي ({Math.floor(previewVideoTime / 60)}:{String(previewVideoTime % 60).padStart(2, '0')})
                      </button>
                    </div>
                  ) : null}
                </div>

                {q.actionOnFail === 'rewatch' ? (
                  <div className="grid gap-2 grid-cols-2 rounded-xl bg-amber-50 border border-amber-200 p-2.5 max-w-md">
                    <label className="text-[11px] font-bold text-amber-900">
                      الرجوع إلى: دقيقة
                      <input
                        disabled={!canMutate}
                        type="number"
                        min={0}
                        value={rewatchMin}
                        onChange={(e) =>
                          onUpdateQuestion(q.id, (prev) => ({
                            ...prev,
                            rewatchTimestamp: Math.max(0, Number(e.target.value) || 0) * 60 + (prev.rewatchTimestamp % 60),
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-amber-300 bg-white p-1.5 text-xs font-bold"
                      />
                    </label>
                    <label className="text-[11px] font-bold text-amber-900">
                      الرجوع إلى: ثانية
                      <input
                        disabled={!canMutate}
                        type="number"
                        min={0}
                        max={59}
                        value={rewatchSec}
                        onChange={(e) =>
                          onUpdateQuestion(q.id, (prev) => ({
                            ...prev,
                            rewatchTimestamp: Math.floor(prev.rewatchTimestamp / 60) * 60 + Math.min(59, Math.max(0, Number(e.target.value) || 0)),
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-amber-300 bg-white p-1.5 text-xs font-bold"
                      />
                    </label>
                    {videoUrl ? (
                      <button
                        type="button"
                        disabled={!canMutate}
                        onClick={() => {
                          const time = previewPlayerRef.current
                            ? Math.floor(previewPlayerRef.current.currentTime)
                            : previewVideoTime;
                          onUpdateQuestion(q.id, (prev) => ({ ...prev, rewatchTimestamp: time }));
                        }}
                        className="col-span-2 mt-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100/80 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-200 transition cursor-pointer"
                      >
                        <RotateCcw size={13} />
                        ضبط نقطة المراجعة على توقيت المشغل ({Math.floor(previewVideoTime / 60)}:{String(previewVideoTime % 60).padStart(2, '0')})
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
