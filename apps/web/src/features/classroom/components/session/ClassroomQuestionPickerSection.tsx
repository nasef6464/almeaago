import { useEffect, useState } from 'react';
import { ChevronLeft, Layers, Search, Send } from 'lucide-react';
import type {
  ClassroomPublishedMode,
  ClassroomQuestionSummary,
  ClassroomSession,
} from '../../api/classroom-types';
import {
  questionBankClient,
  type ClassroomPreparedTemplate,
} from '../../../questionbank/api/questionbank-client';

interface ClassroomQuestionPickerSectionProps {
  session: ClassroomSession | null;
  schoolId?: string;
  subjectId?: string;
  skills?: Array<{ id: string; name: string }>;
  skillId?: string;
  onSkillChange?: (skillId: string) => void;
  questions: ClassroomQuestionSummary[];
  selected: string[];
  search: string;
  mode: ClassroomPublishedMode;
  busy: string;
  onSearchChange: (value: string) => void;
  onToggleQuestion: (id: string) => void;
  onSelectQuestions: (ids: string[]) => void;
  onModeChange: (mode: ClassroomPublishedMode) => void;
  onCreateSession: () => void;
  onAppendBatch: () => void;
}

export function ClassroomQuestionPickerSection({
  session,
  schoolId,
  subjectId,
  skills = [],
  skillId = '',
  onSkillChange,
  questions,
  selected,
  search,
  mode,
  busy,
  onSearchChange,
  onToggleQuestion,
  onSelectQuestions,
  onModeChange,
  onCreateSession,
  onAppendBatch,
}: ClassroomQuestionPickerSectionProps) {
  // Prepared packs (حزم مجهزة قبل الحصة) live server-side as classroom
  // templates; loading one here only fills the selection — sending still
  // goes through the same create/append-batch path as manual picks.
  const [templates, setTemplates] = useState<ClassroomPreparedTemplate[]>([]);
  const [templatesError, setTemplatesError] = useState('');
  const [templatesLoading, setTemplatesLoading] = useState(false);
  useEffect(() => {
    // Never show a previous school's packs while (re)loading or without scope.
    setTemplates([]);
    setTemplatesError('');
    setTemplatesLoading(Boolean(schoolId));
    if (!schoolId) return;
    const controller = new AbortController();
    questionBankClient
      .listClassroomTemplates(schoolId, controller.signal)
      .then((res) => {
        setTemplatesLoading(false);
        setTemplates(res.templates);
        setTemplatesError('');
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setTemplatesLoading(false);
          setTemplatesError(e instanceof Error ? e.message : 'تعذر تحميل الحزم المحفوظة');
        }
      });
    return () => controller.abort();
  }, [schoolId]);
  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-black">
            {session?.status === 'live' ? 'أسئلة الدفعة التالية' : 'بناء الحصة'}
          </h2>
          <p className="mt-1 text-xs font-bold text-gray-500">
            يمكنك إنشاء الحصة أولًا ثم إرسال الأسئلة المعتمدة عند الحاجة.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
        <select
          aria-label="فلتر مهارة أسئلة الحصة"
          value={skillId}
          onChange={(e) => onSkillChange?.(e.target.value)}
          className="w-full rounded-xl border px-3 py-2.5 font-bold sm:w-56"
        >
          <option value="">كل المهارات</option>
          {skills.map((skill) => (
            <option key={skill.id} value={skill.id}>{skill.name}</option>
          ))}
        </select>
        <div className="relative w-full sm:w-80">
          <Search className="absolute right-3 top-3 text-gray-400" size={17} />
          <input
            aria-label="بحث أسئلة الفصل الذكي"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full rounded-xl border py-2.5 pl-3 pr-9"
            placeholder="بحث في السؤال أو الكود"
          />
        </div>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="classroom-prepared-packs">
        <span className="inline-flex items-center gap-1 text-xs font-black text-gray-500">
          <Layers size={14} /> حزم مجهزة:
        </span>
        {templates.map((tpl) => {
          const subjectIds = tpl.subjectIds ?? [];
          const mismatch =
            subjectIds.length !== 1 || (subjectId !== undefined && subjectIds[0] !== subjectId);
          return (
            <button
              key={tpl.id}
              type="button"
              disabled={busy !== '' || session?.status === 'draft' || mismatch}
              title={mismatch ? 'حزمة من مادة أخرى أو مختلطة المواد؛ لا تصلح لهذه الحصة' : undefined}
              onClick={() => onSelectQuestions(tpl.questionIds)}
              className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-black text-indigo-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {tpl.title} ({tpl.questionIds.length}){mismatch ? ' — مادة أخرى' : ''}
            </button>
          );
        })}
        {templatesLoading ? (
          <span className="text-xs font-bold text-gray-400">جاري تحميل الحزم...</span>
        ) : templates.length === 0 && !templatesError ? (
          <span className="text-xs font-bold text-gray-400">لا حزم محفوظة بعد — احفظها من مساحة المعلم</span>
        ) : null}
        {templatesError ? (
          <span role="alert" className="text-xs font-bold text-rose-600">{templatesError}</span>
        ) : null}
        <span className="mx-1 h-4 w-px bg-gray-200" aria-hidden="true" />
        {[5, 10].map((count) => (
          <button
            key={count}
            type="button"
            disabled={busy !== '' || session?.status === 'draft' || questions.length < count}
            onClick={() => onSelectQuestions(questions.slice(0, count).map((q) => q.id))}
            className="rounded-full border px-3 py-1.5 text-xs font-black disabled:opacity-40"
          >
            اختيار أول {count}
          </button>
        ))}
        {selected.length ? (
          <button
            type="button"
            disabled={busy !== ''}
            onClick={() => onSelectQuestions([])}
            className="rounded-full border px-3 py-1.5 text-xs font-black text-gray-500"
          >
            مسح الاختيار
          </button>
        ) : null}
      </div>
      <div className="mt-4 max-h-[430px] space-y-2 overflow-auto">
        {questions.map((q) => (
          <button
            key={q.id}
            type="button"
            onClick={() => onToggleQuestion(q.id)}
            className={
              'w-full rounded-2xl border p-3 text-right ' +
              (selected.includes(q.id) ? 'border-indigo-500 bg-indigo-50' : 'bg-white')
            }
          >
            <div className="flex items-start justify-between gap-3">
              <div className="font-bold leading-7">{q.text || 'سؤال بصري'}</div>
              <span className="shrink-0 rounded-full bg-gray-100 px-2 py-1 text-[11px] font-black">
                v{q.version}
              </span>
            </div>
            <div className="mt-1 text-[11px] font-bold text-gray-400">
              {q.questionType} · {q.difficulty || '—'}
            </div>
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm font-black text-gray-500">
          تم اختيار {selected.length}
          {session?.status === 'live' ? ' / 20 (حد الدفعة)' : ''}
          {session?.status === 'live' && selected.length > 20 ? (
            <span role="alert" className="mr-2 font-black text-rose-600">
              الدفعة 20 سؤالًا كحد أقصى؛ قلّل الاختيار قبل الإرسال
            </span>
          ) : null}
        </span>
        {!session ? (
          <div className="flex items-center gap-2">
            <select
              aria-label="نمط نشر الفصل الذكي"
              value={mode}
              onChange={(e) => onModeChange(e.target.value as ClassroomPublishedMode)}
              className="rounded-xl border p-2.5 font-bold"
            >
              <option value="single">سؤال واحد</option>
              <option value="batch">دفعة كاملة</option>
            </select>
            <button
              type="button"
              onClick={onCreateSession}
              disabled={busy !== ''}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 font-black text-white disabled:opacity-40"
            >
              <ChevronLeft size={17} />
              إنشاء الحصة
            </button>
          </div>
        ) : session.status === 'live' ? (
          <button
            type="button"
            onClick={onAppendBatch}
            disabled={!selected.length || selected.length > 20 || busy !== ''}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 font-black text-white disabled:opacity-40"
          >
            <Send size={17} />
            إضافة ونشر الدفعة
          </button>
        ) : null}
      </div>
    </section>
  );
}
