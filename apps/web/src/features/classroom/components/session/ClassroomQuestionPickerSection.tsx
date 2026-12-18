import { ChevronLeft, Search, Send } from 'lucide-react';
import type {
  ClassroomPublishedMode,
  ClassroomQuestionSummary,
  ClassroomSession,
} from '../../api/classroom-types';

interface ClassroomQuestionPickerSectionProps {
  session: ClassroomSession | null;
  questions: ClassroomQuestionSummary[];
  selected: string[];
  search: string;
  mode: ClassroomPublishedMode;
  busy: string;
  onSearchChange: (value: string) => void;
  onToggleQuestion: (id: string) => void;
  onModeChange: (mode: ClassroomPublishedMode) => void;
  onCreateSession: () => void;
  onAppendBatch: () => void;
}

export function ClassroomQuestionPickerSection({
  session,
  questions,
  selected,
  search,
  mode,
  busy,
  onSearchChange,
  onToggleQuestion,
  onModeChange,
  onCreateSession,
  onAppendBatch,
}: ClassroomQuestionPickerSectionProps) {
  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-black">
            {session?.status === 'live' ? 'أسئلة الدفعة التالية' : 'بناء الحصة'}
          </h2>
          <p className="mt-1 text-xs font-bold text-gray-500">
            اختر حتى 30 سؤالًا معتمدًا من المادة المعيّنة.
          </p>
        </div>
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
              disabled={!selected.length || busy !== ''}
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
            disabled={!selected.length || busy !== ''}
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
