import type { DirectorDifficulty } from './directorPickerLogic';
import type { useDirectorBankFilters } from './useDirectorBankFilters';

interface Props {
  enabled: boolean;
  subjectId: string;
  model: ReturnType<typeof useDirectorBankFilters>;
  resetPage: () => void;
}

export function DirectorBankFilters({ enabled, subjectId, model, resetPage }: Props) {
  if (!enabled) return <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">انتقاء الأسئلة المنشورة متاح عبر الاختبار المدرسي. فلترة البنوك المسماة والمهارات والصعوبة تتطلب تفعيل صلاحية بنك الأسئلة ضمن عقد المدرسة.</p>;
  if (!subjectId) return null;
  return <fieldset className="space-y-3 rounded-xl border border-indigo-200 bg-white p-3">
    <legend className="px-1 text-xs font-black text-indigo-900">تصفية الأسئلة المعتمدة بالبنك والمهارات</legend>
    <p className="text-xs text-slate-600">يمكنك اختيار بنك ومهارة أو عدة مهارات (يطابق السؤال أيًا من المهارات المحددة). تغيير الفلاتر لا يلغي الأسئلة التي اخترتها.</p>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-xs font-bold">بنك الأسئلة<select aria-label="بنك أسئلة الاختبار المدرسي" value={model.filter.collectionId} disabled={model.banksLoading||Boolean(model.banksError)} onChange={e=>{model.setBank(e.target.value);resetPage()}} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"><option value="">كل البنوك المتاحة</option>{model.banks.map(bank=><option key={bank.id} value={bank.id}>{bank.name}</option>)}</select></label>
      <label className="text-xs font-bold">الصعوبة<select aria-label="صعوبة أسئلة الاختبار المدرسي" value={model.filter.difficulty} onChange={e=>{model.setDifficulty(e.target.value as DirectorDifficulty);resetPage()}} className="mt-1 w-full rounded-lg border bg-white p-2 text-sm"><option value="all">كل المستويات</option><option value="easy">سهل</option><option value="medium">متوسط</option><option value="hard">صعب</option></select></label>
    </div>
    {model.banksLoading||model.skillsLoading?<p role="status" className="text-xs text-slate-500">جار تحميل البنوك والمهارات…</p>:null}
    {model.banksError||model.skillsError?<p role="alert" className="text-xs text-rose-700">تعذر تحميل البنوك أو المهارات. <button type="button" onClick={model.retry} className="underline">إعادة المحاولة</button></p>:null}
    <div className="flex items-center justify-between gap-2"><p className="text-xs font-black">المهارات ({model.filter.skillIds.length} من 20)</p><button type="button" onClick={()=>{model.clear();resetPage()}} className="rounded-lg border px-2 py-1 text-xs font-bold">مسح الفلاتر</button></div>
    <div className="grid max-h-44 gap-2 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">{model.skills.map(skill=><label key={skill.id} className="flex min-w-0 items-start gap-2 rounded-lg border p-2 text-xs"><input type="checkbox" aria-label={`مهارة ${skill.name}`} checked={model.filter.skillIds.includes(skill.id)} disabled={model.filter.skillIds.length>=20&&!model.filter.skillIds.includes(skill.id)} onChange={()=>{model.toggleSkill(skill.id);resetPage()}}/><span className="min-w-0 break-words">{skill.name}<small className="block text-slate-500">{skill.kind==='main'?'رئيسية':'فرعية'} · {skill.code}</small></span></label>)}</div>
    {!model.skillsLoading&&!model.skillsError&&!model.skills.length?<p className="text-xs text-slate-500">لا توجد مهارات ظاهرة لهذه المادة.</p>:null}
  </fieldset>;
}
