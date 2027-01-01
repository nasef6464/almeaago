import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../../../auth/state/AuthProvider';
import { QuestionImageZoomModal } from '../../../../assessment/components/QuestionImageZoomModal';
import { questionBankClient, type QuestionSummary } from '../../../../questionbank/api/questionbank-client';
import { QuestionReviewContent } from '../../../../questionbank/components/QuestionReviewContent';
import { questionStatusLabel } from '../../../../questionbank/questionLabels';
import { useTrainerDashboard } from '../TrainerDashboardContext';
import { useConfirmDialog } from '../../../../../shared/components/ConfirmDialog';

export function TrainerQuestionReview() {
  const { user, trainerScope, taxonomy, selectedPathId, setSelectedPathId, selectedSubjectId,
    setSelectedSubjectId, setQuestions, showError, showToast, handleOpenQuestionPreview, questionRefreshVersion } = useTrainerDashboard();
  const { getCsrfToken } = useAuth();
  const { askConfirm, confirmDialog } = useConfirmDialog();
  // Match the existing path-or-subject scope, never display a global fallback.
  const grantedPaths = new Set(trainerScope?.pathIds || []);
  const grantedSubjects = new Set(trainerScope?.subjectIds || []);
  const subjects = (taxonomy?.subjects || []).filter(s => grantedPaths.has(s.pathId) || grantedSubjects.has(s.id));
  const paths = (taxonomy?.paths || []).filter(p => subjects.some(s => s.pathId === p.id));
  const scopeValid = !!user?.id && subjects.some(s => s.pathId === selectedPathId && s.id === selectedSubjectId);
  const scopeKey = JSON.stringify([user?.id, selectedPathId, selectedSubjectId, scopeValid, trainerScope?.permissions]);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [result, setResult] = useState<{key:string; rows:QuestionSummary[]; more:boolean; error?:boolean} | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const applying = useRef(false);
  const [zoom, setZoom] = useState<string | null>(null);
  const activeScope = useRef('');
  const scopeGeneration = useRef(0);
  const requestGeneration = useRef(0);
  const latestPage = useRef(page);
  latestPage.current = page;
  // Synchronously invalidate in-flight reads and the remaining writes when account/scope changes.
  useLayoutEffect(() => {
    activeScope.current = scopeKey;
    scopeGeneration.current += 1;
    setResult(null); setPage(1); setSelected(new Set()); setZoom(null); setBusy(false); applying.current = false;
    return () => { activeScope.current = ''; scopeGeneration.current += 1; };
  }, [scopeKey]);
  const key = JSON.stringify([scopeKey, page, reload,questionRefreshVersion]);
  const current = result?.key === key ? result : null;
  // A previous page/scope key can recur. Discard its snapshot before paint
  // and fence any response belonging to an earlier request generation.
  useLayoutEffect(() => {
    requestGeneration.current += 1;
    setResult(null);
    return () => { requestGeneration.current += 1; };
  }, [key]);

  useEffect(() => {
    if (!scopeValid) return;
    const controller = new AbortController();
    const generation = requestGeneration.current;
    const requestCurrent = () => !controller.signal.aborted && activeScope.current === scopeKey && requestGeneration.current === generation;
    questionBankClient.list({pathId:selectedPathId, subjectId:selectedSubjectId, page, limit:50}, controller.signal, true)
      .then(data => {
        if (requestCurrent()) {
          setResult({key,rows:data.items,more:data.hasMore});
        }
      })
      .catch(() => {
        if (requestCurrent()) {
          setResult({key,rows:[],more:false,error:true});
        }
      });
    return () => controller.abort();
  }, [key, scopeValid, selectedPathId, selectedSubjectId, page, scopeKey]);

  const canApprove = (q: QuestionSummary) => Boolean(trainerScope?.permissions.manageQuestions &&
    trainerScope.permissions.canPublish && q.workflowStatus === 'pending_review' &&
    q.assignedReviewerId === user?.id && q.assignedTeacherId !== user?.id &&
    !(q.ownerType === 'teacher' && q.ownerId === user?.id) && q.options !== undefined);
  const canArchive = Boolean(trainerScope?.permissions.manageQuestions);
  const rows = current?.rows || [];
  const chosen = rows.filter(q => selected.has(q.id));
  const locked = busy || !current || current.error;
  const allSelected = rows.length > 0 && rows.every(q => selected.has(q.id));

  async function applyBulk(operation: 'approve' | 'archive') {
    if (applying.current || locked || !chosen.length ||
      (operation === 'approve' && !chosen.every(canApprove)) ||
      (operation === 'archive' && !canArchive)) return;
    if (operation === 'archive') {
      const generationBeforeConfirm = scopeGeneration.current;
      const confirmed = await askConfirm({ title: 'تأكيد الأرشفة', description: `أرشفة ${chosen.length} سؤال؟ ستبقى محفوظة مع تاريخها ولا تظهر في الاستهلاك.`, confirmLabel: 'أرشفة' });
      // Scope/account changed while the dialog was open: write nothing.
      if (!confirmed || scopeGeneration.current !== generationBeforeConfirm || activeScope.current !== scopeKey) return;
    }
    applying.current = true;
    setBusy(true);
    const generation = scopeGeneration.current;
    const currentActor = () => scopeGeneration.current === generation && activeScope.current === scopeKey && latestPage.current === page;
    const succeeded = new Set<string>();
    try {
      const csrf = await getCsrfToken();
      if (!currentActor()) return;
      if (operation === 'archive') {
        for (const q of chosen) {
          if (!currentActor()) return;
          try {
            await questionBankClient.workflow(q.id, q.currentVersion, 'archived', '', csrf, currentActor);
            succeeded.add(q.id);
          } catch { /* Keep each failed selection; server stays authoritative. */ }
        }
      } else {
        for (const q of chosen) {
          if (!currentActor()) return;
          try {
            await questionBankClient.workflow(q.id, q.currentVersion, 'approved', '', csrf, currentActor);
            succeeded.add(q.id);
          } catch { /* Keep each failed selection; server stays authoritative. */ }
        }
      }
      if (currentActor()) {
        if (succeeded.size) setQuestions(prev => prev.map(q=>succeeded.has(q.id)&&chosen.some(item=>item.id===q.id&&item.currentVersion===q.currentVersion)
            ? {...q,workflowStatus:operation==='archive'?'archived':'approved'} : q));
        setSelected(prev => new Set([...prev].filter(id=>!succeeded.has(id))));
        showToast(`${operation === 'approve' ? 'تم اعتماد' : 'تمت أرشفة'} ${succeeded.size} سؤال، وتعذر تنفيذ الإجراء على ${chosen.length-succeeded.size}.`);
        setReload(v=>v+1);
      }
    } catch(err) {
      if (currentActor()) showError(err,'تعذر تنفيذ الإجراء الجماعي.');
    } finally {
      if (currentActor()) { applying.current = false; setBusy(false); }
    }
  }

  const path = paths.find(p => p.id === selectedPathId);
  return (
    <section role="region" aria-label="المراجعة المتتابعة للأسئلة" className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-end gap-2 rounded-xl border bg-white p-3">
        <label className="min-w-0 text-xs font-bold">المسار
          <select aria-label="مسار مراجعة المدرب" className="block max-w-full rounded-lg border p-2" disabled={busy} value={selectedPathId}
            onChange={e=>{ setSelectedPathId(e.target.value); setSelectedSubjectId(''); }}>
            <option value="">اختر المسار</option>{paths.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-xs font-bold">المادة
          <select aria-label="مادة مراجعة المدرب" className="block max-w-full rounded-lg border p-2" disabled={busy} value={selectedSubjectId}
            onChange={e=>setSelectedSubjectId(e.target.value)}>
            <option value="">اختر المادة</option>{subjects.filter(s=>s.pathId===selectedPathId).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
      </div>
      {!scopeValid ? <p className="rounded-lg border bg-white p-4">اختر مسارًا ومادة مسندين إليك.</p> :
        !current ? <p role="status" className="rounded-lg border bg-white p-4">جاري تحميل الأسئلة...</p> :
        current.error ? <p role="alert" className="rounded-lg border bg-white p-4">تعذر تحميل أسئلة المراجعة. <button type="button" className="underline" onClick={()=>setReload(v=>v+1)}>إعادة المحاولة</button></p> :
        <>
          {rows.length > 0 && <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-3">
            <label className="flex gap-2 text-sm font-bold"><input type="checkbox" checked={allSelected} disabled={busy}
              onChange={()=>setSelected(allSelected?new Set():new Set(rows.map(q=>q.id)))}/> تحديد جميع الأسئلة المعروضة</label>
            {chosen.length > 0 && <>
              <span className="text-sm font-bold">{chosen.length} سؤال محدد</span>
              {trainerScope?.permissions.manageQuestions && trainerScope.permissions.canPublish &&
                <button type="button" disabled={busy||!chosen.every(canApprove)} onClick={()=>void applyBulk('approve')} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">اعتماد جماعي ({chosen.length})</button>}
              {canArchive && <button type="button" disabled={busy} onClick={()=>void applyBulk('archive')} className="rounded-lg bg-slate-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">أرشفة جماعية ({chosen.length})</button>}
              <button type="button" disabled={busy} onClick={()=>setSelected(new Set())} className="rounded-lg border px-3 py-2 text-xs font-bold">إلغاء التحديد</button>
            </>}
          </div>}
          {rows.length === 0 && <p className="rounded-lg border bg-white p-4">لا توجد أسئلة مسندة لك في هذه الصفحة.</p>}
          {rows.map(row=><article key={row.id} className="min-w-0 rounded-2xl border bg-white p-3 sm:p-5">
            <header className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
              <label className="flex items-center gap-2 text-sm font-black"><input type="checkbox" disabled={busy} checked={selected.has(row.id)}
                aria-label={`تحديد السؤال ${row.questionCode}`} onChange={()=>setSelected(prev=>{ const next=new Set(prev); if(next.has(row.id)) next.delete(row.id); else next.add(row.id); return next; })}/>{row.questionCode}</label>
              <span className="text-xs font-bold">{questionStatusLabel[row.workflowStatus]} · النسخة {row.currentVersion}</span>
            </header>
            <QuestionReviewContent row={row} pathDescriptor={row.pathCode || path?.code || path?.name || ''} onZoom={setZoom}/>
            <button type="button" disabled={busy} className="mt-3 rounded-lg border px-3 py-2 text-xs font-bold" onClick={()=>void handleOpenQuestionPreview(row)}>فتح وتفاصيل</button>
          </article>)}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-white p-3 text-sm font-bold">
            <button type="button" disabled={busy||page<=1} className="rounded-lg border px-3 py-2 disabled:opacity-40" onClick={()=>{setResult(null);setSelected(new Set());setPage(v=>v-1);}}>الصفحة السابقة</button>
            <span>صفحة {page}</span>
            <button type="button" disabled={busy||!current.more} className="rounded-lg border px-3 py-2 disabled:opacity-40" onClick={()=>{setResult(null);setSelected(new Set());setPage(v=>v+1);}}>الصفحة التالية</button>
          </div>
        </>}
      {zoom && <QuestionImageZoomModal imageUrl={zoom} onClose={()=>setZoom(null)}/>}
      {confirmDialog}
    </section>
  );
}
