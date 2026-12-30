import { useEffect, useRef } from 'react';
import { AssignmentStudentPicker } from './AssignmentStudentPicker';
import { SupervisorComposeModal } from './SupervisorComposeModal';
import { workflowActionFor } from '../supervisorTestsManagerLogic';
import { Award, ClipboardList, Dumbbell, Loader2, RefreshCw, X } from 'lucide-react';
import { useSupervisorTestsModel } from './SupervisorTestsContext';
import { optionLabel } from '../../../../shared/questionPresentation';

export function SupervisorTestsModals() {
  const { feedback, createModalOpen, setCreateModalOpen, setComposeModalOpen, setComposeTitle, setComposeKind, previewQuiz, setPreviewQuiz, assignGroup, confirmedGroupSkill, setConfirmedGroupSkill, assignQuiz, setAssignQuiz, selectedClassIds, setSelectedClassIds, selectedStudentIds, setSelectedStudentIds, schoolId, user, teacherAssignments, dueDate, setDueDate, maxAttempts, setMaxAttempts, message, setMessage, savingAssign, handleOpenAssign, handleSaveAssign, workflowBusyId, workflowConfirm, setWorkflowConfirm, schoolPublishExam, setSchoolPublishExam, schoolPublishClasses, setSchoolPublishClasses, schoolPublishBusy, schoolPublishError, schoolPublishDialogRef, supervisorPublishLoading, schoolPublishOptions, runWorkflowAction, confirmSchoolPublish, classes, roleMode } = useSupervisorTestsModel();

  const groupDialog=useRef<HTMLDivElement>(null);
  const groupBusy=useRef(savingAssign);groupBusy.current=savingAssign;
  useEffect(()=>{
    if(!assignGroup || !assignQuiz)return;
    const panel=groupDialog.current;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    panel?.focus();
    const handleKey=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&!groupBusy.current){event.preventDefault();setAssignQuiz(null);}
      if(event.key!=='Tab'||!panel)return;
      const elements=[...panel.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])')];
      if(!elements.length){event.preventDefault();return;}
      const first=elements[0],last=elements[elements.length-1];
      if(event.shiftKey&&(document.activeElement===first||document.activeElement===panel)){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    };
    panel?.addEventListener('keydown',handleKey);
    return()=>{panel?.removeEventListener('keydown',handleKey);previous?.focus();};
  },[assignGroup,assignQuiz,setAssignQuiz]);

  const eligibleClasses = roleMode==='teacher' ? (assignQuiz?.subjectId?classes.filter(c=>teacherAssignments.some(a=>a.classId===c.id&&a.subjectId===assignQuiz.subjectId)):[]) : classes;

  return (
    <>
      {previewQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden text-right animate-scale-in">
            <div className="bg-gradient-to-r from-slate-900 to-indigo-950 px-6 py-5 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold text-indigo-300">معاينة بنية الاختبار والأسئلة</span>
                <h3 className="text-base font-black truncate max-w-md">{previewQuiz.title}</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  رمز: {previewQuiz.code} · المدة: {previewQuiz.durationMinutes ?? 'غير محددة'} دقيقة · {previewQuiz.totalQuestions ?? 'غير متاح'} سؤالاً · الفصل: {previewQuiz.className || 'غير مستهدف لفصل'}
                </p>
              </div>
              <button onClick={() => setPreviewQuiz(null)} className="rounded-xl p-2 hover:bg-white/10 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="flex items-center justify-between bg-indigo-50 border border-indigo-100 rounded-2xl p-4">
                <div className="text-xs font-bold text-indigo-950">
                  <p className="font-black text-sm">نموذج أسئلة الاختبار المعتمد</p>
                  <p className="text-indigo-600 mt-0.5">الأسئلة مستخرجة مباشرة من بنك الأسئلة المعتمد ومطابقة للمعايير الوزارية.</p>
                </div>
                <button
                  onClick={() => {
                    setPreviewQuiz(null);
                    handleOpenAssign(previewQuiz);
                  }}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 shrink-0 cursor-pointer"
                >
                  توجيه الاختبار للفصول ←
                </button>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-black text-gray-700">عينة من الأسئلة المعتمدة في هذا النموذج:</h4>
                {(previewQuiz.sampleQuestions || []).map((q) => (
                  <div key={q.id} className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-black text-indigo-700">السؤال #{q.number}</span>
                      <span className="rounded-md bg-white border border-gray-200 px-2 py-0.5 text-[10px] font-bold text-gray-600">
                        مهارة: {q.skill}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-gray-900 leading-relaxed">{q.text}</p>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {q.options.map((opt, oIdx) => (
                        <div
                          key={oIdx}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                            oIdx === q.correctIndex
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold'
                              : 'bg-white border-gray-200 text-gray-700'
                          }`}
                        >
                          <span className="font-bold text-gray-400 ml-1.5">[{optionLabel(oIdx, q.learnerPresentation)}]</span>
                          {opt}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
              <button onClick={() => setPreviewQuiz(null)} className="px-5 py-2 rounded-xl bg-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-300 cursor-pointer">
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. ASSIGNMENT & QUICK SETTINGS MODAL */}
      {assignQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div ref={groupDialog} role={assignGroup?'dialog':undefined} aria-modal={assignGroup?true:undefined} aria-label={assignGroup?'مراجعة تكليف مجموعة الدعم':undefined} tabIndex={assignGroup?-1:undefined} className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden text-right animate-scale-in">
            <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold opacity-80">توجيه الاختبار والإعدادات السريعة</span>
                <h3 className="text-base font-black truncate max-w-xs">{assignQuiz.title}</h3>
              </div>
              <button aria-label="إغلاق التكليف" disabled={savingAssign} onClick={() => setAssignQuiz(null)} className="rounded-lg p-1.5 hover:bg-white/20 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {feedback && !feedback.startsWith("✅") ? <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{feedback}</div> : null}
              {assignGroup ? <fieldset className="space-y-2 rounded-xl border border-indigo-200 p-3" disabled={savingAssign}><legend className="text-xs font-black">مجموعة دعم {assignGroup.skillName}</legend><p className="text-xs text-slate-600">مجموعة مقترحة من الشواهد السابقة في الفصل المختار. نعيد فحص العضوية قبل الحفظ؛ لا يشمل التكليف الفصل كاملًا.</p>{assignGroup.students.map(s=><label key={s.id} className="flex gap-2 rounded-lg border p-2 text-sm"><input type="checkbox" checked={selectedStudentIds.includes(s.id)} onChange={e=>setSelectedStudentIds(prev=>e.target.checked?[...new Set([...prev,s.id])]:prev.filter(id=>id!==s.id))}/>{s.name}</label>)}<label className="flex gap-2 rounded-lg border bg-indigo-50 p-2 text-xs font-bold"><input type="checkbox" checked={confirmedGroupSkill} onChange={e=>setConfirmedGroupSkill(e.target.checked)}/>راجعت الاختبار المختار وأؤكد أن أسئلته تقيس هذه المهارة؛ لا تتحقق المنصة تلقائيًا من تطابق الأسئلة.</label></fieldset> : <>
              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">الفصول الدراسية المستهدفة</label>
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto border border-gray-100 p-2.5 rounded-xl bg-gray-50">
                  {eligibleClasses.length > 0 ? eligibleClasses.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedClassIds.includes(c.id)}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedClassIds((prev) => [...prev, c.id]);
                          else setSelectedClassIds((prev) => prev.filter((id) => id !== c.id));
                        }}
                        className="rounded text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="truncate">{c.name}</span>
                    </label>
                  )) : (
                    <span className="text-[11px] text-gray-400 col-span-2">لا توجد فصول متاحة.</span>
                  )}
                </div>
              </div>

              {schoolId&&<AssignmentStudentPicker key={schoolId+assignQuiz.id} schoolId={schoolId} actorId={user?.id||''} allowedClasses={roleMode==='teacher'?eligibleClasses:undefined} selected={selectedStudentIds} busy={savingAssign} onChange={(id,enabled)=>setSelectedStudentIds(prev=>enabled?[...new Set([...prev,id])]:prev.filter(x=>x!==id))}/>}
              </>}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">مدة الاختبار من إعداداته الأصلية (دقيقة)</label>
                  <input
                    type="number"
                    min="10"
                    max="180"
                    value={assignQuiz.durationMinutes ?? ''}
                    placeholder="حسب إعداد الاختبار"
                    disabled
                    aria-label="مدة الاختبار من إعداداته الأصلية"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">الحد الأقصى للمحاولات</label>
                  <select
                    value={maxAttempts}
                    onChange={(e) => setMaxAttempts(Number(e.target.value))}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value={1}>محاولة واحدة فقط</option>
                    <option value={2}>محاولتان (موصى به)</option>
                    <option value={3}>3 محاولات</option>
                    <option value={5}>مفتوح للتدريب (5 محاولات)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">تاريخ ووقت الاستحقاق (إغلاق الاختبار)</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">
                  {roleMode === 'teacher' ? 'رسالة المعلم للطلاب (تظهر مع التكليف)' : 'رسالة المشرف للطلاب (تظهر مع التكليف)'}
                </label>
                <textarea
                  aria-label={roleMode === 'teacher' ? 'رسالة المعلم للطلاب (تظهر مع التكليف)' : 'رسالة المشرف للطلاب (تظهر مع التكليف)'}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="مثال: عزيزي الطالب، هذا اختبار موجه لقياس تقدمك في مهارات الوحدة، نأمل الحل بدقة..."
                  rows={3}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs focus:border-indigo-500 focus:outline-none font-medium"
                />
              </div>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-2">
              <button disabled={savingAssign} onClick={() => setAssignQuiz(null)} className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold hover:bg-gray-100 cursor-pointer">
                إلغاء
              </button>
              <button
                onClick={handleSaveAssign}
                disabled={savingAssign || (assignGroup && !confirmedGroupSkill) || (selectedClassIds.length===0 && selectedStudentIds.length===0)}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingAssign ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                <span>حفظ التكليف للطلاب</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. CREATE ASSESSMENT TYPE SELECTION MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl text-right animate-scale-in">
            <div className="flex items-center justify-between bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white">
              <div>
                <h2 className="text-lg font-black">منشئ الاختبارات المدرسية المعتمد</h2>
                <p className="mt-1 text-xs text-white/80">اختبار تخصصي أو محاكي إلكتروني أو تدريب علاجي</p>
              </div>
              <button onClick={() => setCreateModalOpen(false)} className="rounded-lg p-2 hover:bg-white/20 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 p-6">
              <button
                onClick={() => {
                  setCreateModalOpen(false);
                  setComposeTitle('اختبار تخصصي بالمواصفات من بنك الأسئلة');
                  setComposeKind('normal');
                  setComposeModalOpen(true);
                }}
                className="w-full rounded-2xl border-2 border-indigo-200 bg-indigo-50/80 p-4 text-right transition-all hover:bg-indigo-100 group cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-black text-white">موصى به</span>
                  <ClipboardList className="text-indigo-600 group-hover:scale-110 transition-transform" />
                </div>
                <p className="font-black text-sm text-indigo-950 mt-1">إنشاء بالمواصفات من بنك الأسئلة المعتمد</p>
                <p className="text-xs text-indigo-700 mt-1">سحب أسئلة معتمدة بحسب المادة والمهارة ومستوى الصعوبة</p>
              </button>

              <button
                onClick={() => {
                  setCreateModalOpen(false);
                  setComposeTitle('تدريب علاجي مكثف - فصول المستهدفين');
                  setComposeKind('drill');
                  setComposeModalOpen(true);
                }}
                className="flex w-full items-center gap-4 rounded-2xl border-2 border-emerald-200 bg-emerald-50/80 p-4 text-right hover:bg-emerald-100 transition-all group cursor-pointer"
              >
                <Dumbbell className="text-emerald-600 group-hover:scale-110 transition-transform" />
                <div>
                  <p className="font-black text-sm text-emerald-950">تدريب / اختبار علاجي مخصص</p>
                  <p className="text-xs text-emerald-700">للفصول المختارة لمعالجة الفجوات والمهارات المتدنية</p>
                </div>
              </button>

              {roleMode !== 'teacher' ? (
                <button
                  onClick={() => {
                    setCreateModalOpen(false);
                    setComposeTitle('اختبار محاكي مدرسي');
                    setComposeKind('mock');
                    setComposeModalOpen(true);
                  }}
                  className="flex w-full items-center gap-4 rounded-2xl border-2 border-violet-200 bg-violet-50/80 p-4 text-right hover:bg-violet-100 transition-all group cursor-pointer"
                >
                  <Award className="text-violet-600 group-hover:scale-110 transition-transform" />
                  <div>
                    <p className="font-black text-sm text-violet-950">محاكي مدرسي مرن</p>
                    <p className="text-xs text-violet-700">محاكي بقسم واحد وزمن قابل للتخصيص؛ ليس محاكاة معيارية رسمية</p>
                  </div>
                </button>
              ) : null}
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
              <button onClick={() => setCreateModalOpen(false)} className="px-5 py-2 rounded-xl bg-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-300 cursor-pointer">
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

    <SupervisorComposeModal />
      {schoolPublishExam && (
        <dialog
          ref={schoolPublishDialogRef}
          aria-labelledby="school-publish-title"
          onCancel={e => { e.preventDefault(); if (!schoolPublishBusy) setSchoolPublishExam(null); }}
          className="m-auto max-h-[85vh] w-11/12 max-w-md space-y-4 overflow-y-auto rounded-3xl bg-white p-6 text-right shadow-2xl backdrop:bg-black/50"
        >
            <h3 id="school-publish-title" className="text-base font-black">نشر للفصول: {schoolPublishExam.title}</h3>
            <p className="text-sm text-slate-700">اختَر الفصول. بعد التأكيد سيظهر الاختبار لطلاب الفصول المحددة فقط.</p>
            <fieldset disabled={schoolPublishBusy} className="space-y-2">
              <legend className="mb-2 text-sm font-bold">الفصول المستهدفة</legend>
              {supervisorPublishLoading ? <p role="status" className="text-sm">جاري تحميل الفصول المتاحة…</p> : schoolPublishOptions.length === 0 ? <p className="text-sm">لا توجد فصول متاحة لهذا الاختبار.</p> : schoolPublishOptions.map(c => (
                <label key={c.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
                  <input type="checkbox" checked={schoolPublishClasses.includes(c.id)} onChange={e => {
                    const checked = e.target.checked;
                    setSchoolPublishClasses(ids => checked ? [...ids, c.id] : ids.filter(id => id !== c.id));
                  }} />
                  {c.name}
                </label>
              ))}
            </fieldset>
            {schoolPublishError && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm font-bold text-rose-800">{schoolPublishError}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={schoolPublishBusy} onClick={() => setSchoolPublishExam(null)} className="rounded-xl border px-4 py-2 text-sm">إلغاء</button>
              <button type="button" disabled={schoolPublishBusy || schoolPublishClasses.length === 0} onClick={() => void confirmSchoolPublish()} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{schoolPublishBusy ? 'جارٍ النشر…' : 'تأكيد النشر'}</button>
            </div>
        </dialog>
      )}

      {/* Workflow confirmation: names the exact effect before it happens */}
      {workflowConfirm && workflowActionFor(workflowConfirm.workflowStatus) ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div role="alertdialog" aria-modal="true" aria-label="تأكيد تغيير حالة الاختبار" className="w-full max-w-md rounded-3xl bg-white p-6 text-right shadow-2xl">
            <h3 className="text-base font-black text-gray-900">
              {workflowActionFor(workflowConfirm.workflowStatus)?.buttonLabel}: {workflowConfirm.title}
            </h3>
            <p className="mt-2 text-sm font-bold leading-relaxed text-gray-600">
              {workflowActionFor(workflowConfirm.workflowStatus)?.confirmText}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWorkflowConfirm(null)}
                disabled={workflowBusyId === workflowConfirm.id}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void runWorkflowAction(workflowConfirm)}
                disabled={workflowBusyId === workflowConfirm.id}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {workflowBusyId === workflowConfirm.id
                  ? 'جارٍ التنفيذ…'
                  : `تأكيد ${workflowActionFor(workflowConfirm.workflowStatus)?.buttonLabel}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
