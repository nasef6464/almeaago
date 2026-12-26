import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useTrainerDashboard } from './TrainerDashboardContext';

const input = 'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800';
export function TrainerCreateQuizModal() {
  const { showCreateQuizModal, setShowCreateQuizModal, submitting, quizFormError, handleCreateQuiz,
    newQuizTitle, setNewQuizTitle, newQuizKind, setNewQuizKind, newQuizPassingScore, setNewQuizPassingScore,
    newQuizTimeMinutes, setNewQuizTimeMinutes, canCreateMock, canCreateQuiz, quizScope, quizPathId, setQuizPathId,
    quizSubjects, quizSubjectId, setQuizSubjectChoice } = useTrainerDashboard();
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (showCreateQuizModal && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, [showCreateQuizModal]);
  if (!showCreateQuizModal) return null;
  const close = () => { if (!submitting) setShowCreateQuizModal(false); };
  return (
    <dialog ref={dialogRef} dir="rtl" aria-labelledby="trainer-create-quiz-title"
      onCancel={e=>{e.preventDefault();close();}}
      className="m-auto w-[calc(100%-2rem)] max-w-lg max-h-[calc(100dvh-2rem)] overflow-auto rounded-3xl bg-white p-6 shadow-2xl backdrop:bg-slate-950/70">
      <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 id="trainer-create-quiz-title" className="text-base font-black text-slate-900">إنشاء اختبار تدريبي جديد</h3>
        <button type="button" aria-label="إغلاق إنشاء الاختبار" disabled={submitting} onClick={close} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100"><X size={18}/></button>
      </div>
      <form onSubmit={handleCreateQuiz} className="space-y-3">
        <label className="block text-xs font-bold text-slate-700">عنوان الاختبار
          <input type="text" required value={newQuizTitle} onChange={e=>setNewQuizTitle(e.target.value)} className={input}/>
        </label>
        <label className="block text-xs font-bold text-slate-700">نوع الاختبار
          <select value={newQuizKind} onChange={e=>setNewQuizKind(e.target.value as typeof newQuizKind)} className={input}>
            <option value="exam">اختبار</option><option value="practice">تدريب</option><option value="mock" disabled={!canCreateMock}>محاكي</option>
          </select>
        </label>
        {!canCreateMock && <p className="text-xs text-slate-600">إنشاء محاكي يحتاج صلاحية المسار بالكامل؛ يمكنك إنشاء اختبار أو تدريب في مادتك المسندة.</p>}
        <label className="block text-xs font-bold text-slate-700">مسار الاختبار
          <select required value={quizPathId} onChange={e=>setQuizPathId(e.target.value)} className={input}>
            <option value="">اختر المسار</option>{quizScope.paths.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="block text-xs font-bold text-slate-700"> {newQuizKind==='mock'?'مادة القسم الأول':'مادة الاختبار'}
          <select required value={quizSubjectId} onChange={e=>setQuizSubjectChoice(e.target.value)} className={input}>
            <option value="">اختر المادة</option>{quizSubjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-xs font-bold text-slate-700">{newQuizKind==='mock'?'الهدف التدريبي %':'نسبة النجاح %'}
            <input type="number" min={0} max={100} value={newQuizPassingScore} onChange={e=>setNewQuizPassingScore(Number(e.target.value))} className={input}/>
          </label>
          <label className="block text-xs font-bold text-slate-700">المدة (دقائق)
            <input type="number" min={5} value={newQuizTimeMinutes} onChange={e=>setNewQuizTimeMinutes(Number(e.target.value))} className={input}/>
          </label>
        </div>
        {quizFormError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{quizFormError}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={close} disabled={submitting} className="rounded-xl border px-4 py-2 text-xs font-bold">إلغاء</button>
          <button type="submit" disabled={submitting || !canCreateQuiz} className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white disabled:opacity-50">{submitting ? 'جارٍ الحفظ...' : 'إنشاء الاختبار'}</button>
        </div>
      </form>
    </dialog>
  );
}
