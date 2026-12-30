import { useState, type ComponentProps } from 'react';
import { QuestionBankTable } from './QuestionBankTable';
import { QuestionReviewContent } from './QuestionReviewContent';
import { QuestionQuickClassificationDialog } from './QuestionQuickClassificationDialog';
import { isClassificationTarget, validClassificationSelection } from '../utils/questionClassificationRevision';
import { questionStatusLabel } from '../questionLabels';
import type { QuestionSummary } from '../api/questionbank-client';

type Props = ComponentProps<typeof QuestionBankTable>;

function ReviewCard({row, props, openClassification}: {row: QuestionSummary; props: Props; openClassification: (targets: QuestionSummary[]) => void}) {
  const path = props.taxonomy.paths.find(p => p.id === row.pathId);
  const selected = props.selectedQuestionIds.has(row.id);
  const mainSkill = props.taxonomy.skills.find(skill => skill.id === row.mainSkillId);
  const subSkills = props.taxonomy.skills.filter(skill => (row.skillIds || []).includes(skill.id) && skill.id !== row.mainSkillId);
  const canClassify = props.isAdmin && isClassificationTarget(row);
  const locked = Boolean(props.pending);
  return (
    <article className={`min-w-0 rounded-2xl border bg-white p-3 sm:p-5 ${selected?'border-indigo-400 ring-1 ring-indigo-300':'border-gray-200'}`}>
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <label className="flex items-center gap-2 text-sm font-black text-slate-900">
          <input type="checkbox" checked={selected} disabled={locked} onChange={()=>props.toggleSelectQuestion(row.id)} aria-label={`تحديد السؤال ${row.questionCode}`} />
          {row.questionCode}
        </label>
        <span className="text-xs font-bold text-slate-600">{questionStatusLabel[row.workflowStatus]} · النسخة {row.currentVersion}</span>
      </header>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-bold" aria-label="مهارات السؤال">
        {canClassify ? <button type="button" aria-label={`تغيير تصنيف ${row.questionCode}`} disabled={locked} onClick={()=>openClassification([row])} className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-indigo-700 underline disabled:opacity-50">{mainSkill?.name || 'غير مرتبط'} ▾</button> : <span className="rounded-lg bg-slate-50 px-2 py-1">{mainSkill?.name || 'غير مرتبط'}</span>}
        {subSkills.map(skill=>canClassify?<button key={skill.id} type="button" aria-label={`تغيير تصنيف ${row.questionCode} من ${skill.name}`} disabled={locked} onClick={()=>openClassification([row])} className="rounded-lg bg-slate-50 px-2 py-1 text-indigo-700 underline disabled:opacity-50">{skill.name}</button>:<span key={skill.id} className="rounded-lg bg-slate-50 px-2 py-1">{skill.name}</span>)}
      </div>
      <QuestionReviewContent row={row} pathDescriptor={row.pathCode || path?.code || path?.name || ''} onZoom={props.setZoomImageUrl}/>
      <footer className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3">
        <button type="button" disabled={locked} className="rounded-lg border px-3 py-2 text-xs font-bold text-indigo-700 disabled:opacity-50" onClick={()=>void props.openQuestion(row.id)}>فتح وتفاصيل</button>
        {props.isAdmin && row.workflowStatus !== 'approved' && row.workflowStatus !== 'archived' && <button type="button" disabled={locked} className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700" onClick={()=>void props.workflow('approved',row.id)}>اعتماد</button>}
        {props.isAdmin && row.workflowStatus === 'approved' && <button type="button" disabled={locked} className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700" onClick={()=>props.openRejectionDialog([row.id],row.questionCode)}>رفض</button>}
      </footer>
    </article>
  );
}

export function QuestionBankReviewView({continuous,setContinuous,...props}: Props & {continuous:boolean;setContinuous:(value:boolean)=>void}) {
  const [classificationTargets,setClassificationTargets] = useState<QuestionSummary[]|null>(null);
  const locked = Boolean(props.pending);
  const selectedRows = props.rows.filter(row=>props.selectedQuestionIds.has(row.id));
  const bulkClassifiable = props.hasCurrentResults && selectedRows.length === props.selectedQuestionIds.size && validClassificationSelection(selectedRows);
  const scopeReady = props.isAdmin || Boolean(props.filters.pathId && props.filters.subjectId);
  return <div className="min-w-0 space-y-3">
    <div role="group" aria-label="طريقة عرض بنك الأسئلة" className="flex flex-wrap gap-2 rounded-xl border bg-white p-3">
      <button type="button" aria-pressed={!continuous} disabled={locked} className={`rounded-lg border px-3 py-2 text-sm font-bold ${!continuous?'bg-indigo-50 text-indigo-800':''}`} onClick={()=>setContinuous(false)}>عرض الجدول</button>
      <button type="button" aria-pressed={continuous} disabled={locked} className={`rounded-lg border px-3 py-2 text-sm font-bold ${continuous?'bg-indigo-50 text-indigo-800':''}`} onClick={()=>setContinuous(true)}>عرض المراجعة المتتابعة</button>
    </div>
    {!continuous ? <QuestionBankTable {...props}/> : <section role="region" aria-label="المراجعة المتتابعة للأسئلة" className="min-w-0 space-y-3">
      {!scopeReady ? <p className="rounded-lg border bg-white p-4 text-sm font-bold">اختر المسار والمادة لعرض اختيارات الأسئلة ضمن صلاحياتك.</p> :
      props.currentRequestFailed ? <p role="alert" className="rounded-lg border bg-white p-4">تعذر تحميل نتائج الفلاتر. <button type="button" className="underline" onClick={()=>props.setReload(x=>x+1)}>إعادة المحاولة</button></p> :
      !props.hasCurrentResults ? <p role="status" className="rounded-lg border bg-white p-4">جاري تحميل الأسئلة...</p> :
      props.rows.length===0 ? <p className="rounded-lg border bg-white p-4">لا توجد أسئلة تطابق معايير الفلترة المحددة.</p> : <>
        <label className="flex items-center gap-2 rounded-lg border bg-white p-3 text-sm font-bold"><input type="checkbox" checked={props.allVisibleSelected} disabled={locked} onChange={props.toggleSelectAll}/> تحديد جميع الأسئلة المعروضة</label>
        {props.isAdmin && props.selectedQuestionIds.size > 0 ? <div className="rounded-lg border bg-white p-3"><button type="button" disabled={locked || !bulkClassifiable} onClick={()=>setClassificationTargets(selectedRows)} className="rounded-lg border px-3 py-2 text-xs font-bold text-indigo-700 disabled:opacity-50">تغيير تصنيف المحدد ({props.selectedQuestionIds.size})</button>{!bulkClassifiable?<span className="text-xs text-slate-600 ms-2">حدد أسئلة منصة معروضة في نفس المسار والمادة.</span>:null}</div>:null}
        {props.rows.map(row=><ReviewCard key={row.id} row={row} props={props} openClassification={setClassificationTargets}/>)}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-3 text-sm font-bold">
          <button type="button" disabled={locked || (props.filters.page||1)<=1} className="rounded-lg border px-3 py-2 disabled:opacity-40" onClick={()=>props.setFilters(x=>({...x,page:(x.page||1)-1}))}>الصفحة السابقة</button>
          <span>صفحة {props.filters.page||1}</span>
          <button type="button" disabled={locked || !props.hasMore} className="rounded-lg border px-3 py-2 disabled:opacity-40" onClick={()=>props.setFilters(x=>({...x,page:(x.page||1)+1}))}>الصفحة التالية</button>
        </div>
      </>}
    </section>}
    {classificationTargets ? <QuestionQuickClassificationDialog targets={classificationTargets} skills={props.taxonomy.skills} getCsrf={props.getCsrf} onClose={()=>setClassificationTargets(null)} onUpdated={()=>props.setReload(value=>value+1)}/>:null}
  </div>;
}
