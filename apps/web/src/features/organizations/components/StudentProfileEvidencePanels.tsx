import { useEffect, useMemo, useState } from 'react';
import { classroomClient } from '../../classroom/api/classroom-client';
import type { ClassroomPeriod } from '../../classroom/api/classroom-types';
import { reportingClient } from '../../reporting/api/reporting-client';
import type { ReportingResultPage } from '../../reporting/api/reporting-types';
import { formatProfileAccuracy,studentProfileDateRange,summarizeStudentClassrooms,summarizeStudentResults,type StudentProfileDays } from '../utils/studentProfileEvidence';

type Read<T>={key:string;data:T|null};
const buttonClass='rounded-lg border border-slate-200 bg-white px-3 py-2 font-bold disabled:opacity-50';
const sampleCaution=(answered:number|null)=>answered===null||answered===0?'لا توجد إجابات فردية قابلة لحساب الدقة.':answered<5?'الشواهد قليلة ولا تكفي للحكم على مستوى الطالب.':'الدقة وصف للإجابات المحفوظة فقط، وليست حكمًا بكفاءة الطالب أو درجة قياس رسمية.';

export function StudentProfileEvidencePanels({schoolId,studentId,modules}:{
  schoolId:string;studentId:string;modules:string[];
}) {
  const [days,setDays]=useState<StudentProfileDays>(30);
  const [testPage,setTestPage]=useState(1);
  const [classroomPage,setClassroomPage]=useState(1);
  const [testRetry,setTestRetry]=useState(0);
  const [classroomRetry,setClassroomRetry]=useState(0);
  const [testRead,setTestRead]=useState<Read<ReportingResultPage>|null>(null);
  const [classroomRead,setClassroomRead]=useState<Read<ClassroomPeriod>|null>(null);
  const testsEnabled=modules.includes('SCHOOL_ASSESSMENTS');
  const classroomsEnabled=modules.includes('SMART_CLASSROOM');
  const {dateFrom,dateTo}=useMemo(()=>studentProfileDateRange(days),[days]);
  const testKey=JSON.stringify([schoolId,studentId,days,dateFrom,dateTo,testPage,testRetry]);
  const classroomKey=JSON.stringify([schoolId,studentId,days,classroomPage,classroomRetry]);

  useEffect(()=>{
    if(!testsEnabled||!schoolId||!studentId)return;
    const controller=new AbortController();
    reportingClient.results({schoolId,studentId,dateFrom,dateTo},testPage,20,controller.signal)
      .then(data=>{if(!controller.signal.aborted)setTestRead({key:testKey,data});})
      .catch(()=>{if(!controller.signal.aborted)setTestRead({key:testKey,data:null});});
    return ()=>controller.abort();
  },[testsEnabled,schoolId,studentId,dateFrom,dateTo,testPage,testKey]);

  useEffect(()=>{
    if(!classroomsEnabled||!schoolId||!studentId)return;
    const controller=new AbortController();
    classroomClient.periodReport({schoolId,studentId,reportDays:days,page:classroomPage},controller.signal)
      .then(({period})=>{if(!controller.signal.aborted)setClassroomRead({key:classroomKey,data:period});})
      .catch(()=>{if(!controller.signal.aborted)setClassroomRead({key:classroomKey,data:null});});
    return ()=>controller.abort();
  },[classroomsEnabled,schoolId,studentId,days,classroomPage,classroomKey]);

  const tests=testRead?.key===testKey?testRead:undefined;
  const classrooms=classroomRead?.key===classroomKey?classroomRead:undefined;
  const testSummary=tests?.data?.page===testPage?summarizeStudentResults(tests.data,studentId):null;
  const classroomSummary=classrooms?.data?.days===days&&classrooms.data.page===classroomPage?summarizeStudentClassrooms(classrooms.data,studentId):null;

  return <div className="space-y-3" aria-label="مؤشرات الطالب المحفوظة">
    <label className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-slate-50 p-3 text-sm font-bold">فترة المتابعة
      <select aria-label="فترة ملف الطالب" value={days} className="rounded-lg border bg-white p-2 text-xs" onChange={event=>{
        setDays(event.target.value==='60'?60:30);setTestPage(1);setClassroomPage(1);
      }}>
        <option value={30}>آخر 30 يومًا</option>
        <option value={60}>آخر 60 يومًا</option>
      </select>
    </label>
    <section aria-label="نتائج اختبارات الطالب" className="space-y-2 rounded-xl border p-3">
      <h3 className="text-sm font-black text-slate-900">نتائج اختبارات المدرسة المحفوظة</h3>
      {!testsEnabled ? <p className="text-xs text-slate-600">وحدة الاختبارات المدرسية غير مفعّلة في هذا النطاق.</p>
        : !tests ? <p role="status" className="text-xs">جارٍ تحميل النتائج…</p>
          : !testSummary||!tests.data ? <p role="alert" className="text-xs text-rose-800">تعذر قراءة نتائج هذا الطالب ضمن الصلاحيات الحالية. <button type="button" className="font-bold underline" onClick={()=>setTestRetry(v=>v+1)}>إعادة المحاولة</button></p>
            : <>
              <p className="text-xs text-slate-600">الفترة التقويمية بتوقيت UTC: <bdi>{dateFrom}</bdi> – <bdi>{dateTo}</bdi></p>
              <p className="font-bold text-sm">النتائج المسلّمة في النطاق: {testSummary.total}</p>
              {testSummary.pageResults>0 ? <>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-indigo-50 p-3 text-xs">
                  <div>إجابات صحيحة <strong className="block text-base">{testSummary.correct}</strong></div>
                  <div>إجابات خاطئة <strong className="block text-base">{testSummary.wrong}</strong></div>
                  <div>أسئلة متروكة <strong className="block text-base">{testSummary.unanswered}</strong></div>
                  <div>دقة الإجابات <strong className="block text-base tabular-nums">{formatProfileAccuracy(testSummary.accuracy)}</strong></div>
                </div>
                <p className="text-xs text-slate-600">{testSummary.fullScope?'المؤشرات من كل النتائج المطابقة.':`المؤشرات من نتائج الصفحة الحالية فقط (${testSummary.pageResults})، لا من كامل الفترة.`} {sampleCaution(testSummary.answered)}</p>
                <ul className="max-h-48 overflow-y-auto divide-y rounded-lg border">
                  {tests.data.items.map(result=><li key={result.attemptId} className="p-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2"><strong>{result.title}</strong><span className="text-slate-600" dir="ltr">{result.finalizedAt?.slice(0,10)||'—'}</span></div>
                    <p className="mt-1 text-slate-600">{result.correctAnswers} صحيحة · {result.wrongAnswers} خاطئة · {result.unanswered} متروكة</p>
                    <p className="mt-1 text-slate-600">درجة الاختبار المحفوظة: {Number.isFinite(result.score)&&result.score>=0&&result.score<=100?`${result.score}%`:'—'} (وفق نظام الاختبار)</p>
                  </li>)}
                </ul>
              </> : <p className="text-xs text-slate-600">لا نتائج مدرسية محفوظة ضمن هذه الفترة والصلاحيات؛ لا نستنتج درجة صفرًا أو ضعفًا.</p>}
              {(testPage>1||tests.data.hasMore)&&<div className="flex justify-between gap-2 text-xs">
                <button type="button" className={buttonClass} disabled={testPage===1} onClick={()=>setTestPage(p=>p-1)}>السابق</button><span>صفحة {testPage}</span>
                <button type="button" className={buttonClass} disabled={!tests.data.hasMore} onClick={()=>setTestPage(p=>p+1)}>التالي</button>
              </div>}
            </>}
    </section>
    <section aria-label="حصص الطالب التفاعلية" className="space-y-2 rounded-xl border p-3">
      <h3 className="text-sm font-black text-slate-900">الحصص الذكية المنتهية</h3>
      {!classroomsEnabled ? <p className="text-xs text-slate-600">وحدة الحصص الذكية غير مفعّلة في هذا النطاق.</p>
        : !classrooms ? <p role="status" className="text-xs">جارٍ تحميل شواهد الحصص…</p>
          : !classroomSummary||!classrooms.data ? <p role="alert" className="text-xs text-rose-800">تعذر قراءة شواهد الحصص لهذا الطالب. <button type="button" className="font-bold underline" onClick={()=>setClassroomRetry(v=>v+1)}>إعادة المحاولة</button></p>
            : classrooms.data.rows.length===0 ? <><p className="text-xs text-slate-600">لا تقارير حصص مغلقة لهذا الطالب ضمن هذه الصفحة والفترة والصلاحيات المعروضة.</p>{classroomPage>1&&<button type="button" className={buttonClass} onClick={()=>setClassroomPage(p=>p-1)}>الصفحة السابقة</button>}</>
              : <>
                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                  <div>الانضمام / الحصص <strong className="block text-base tabular-nums">{classroomSummary.joined}/{classroomSummary.sessions}</strong></div>
                  <div>تغطية الإجابات الفردية <strong className="block text-base tabular-nums">{classroomSummary.evidenceSessions}/{classroomSummary.sessions}</strong></div>
                  <div>الصحيح / المجاب عنه <strong className="block text-base tabular-nums">{classroomSummary.answered===null?'—':`${classroomSummary.correct}/${classroomSummary.answered}`}</strong></div>
                  <div>دقة الإجابات <strong className="block text-base tabular-nums">{formatProfileAccuracy(classroomSummary.accuracy)}</strong></div>
                </div>
                <p className="text-xs text-slate-600">الأسئلة المتروكة المؤهلة: {classroomSummary.unanswered??'—'}. {classroomSummary.fullScope?'هذه هي الحصص المغلقة المطابقة في النطاق المتاح.':'المؤشرات من مجموعات الحصص المعروضة في الصفحة الحالية فقط.'} {sampleCaution(classroomSummary.answered)}</p>
                {classroomSummary.evidenceSessions<classroomSummary.sessions&&<p className="text-xs text-amber-800">بعض التقارير القديمة تحفظ الانضمام فقط ولا تحفظ الإجابات الفردية؛ لا تُحسب كأخطاء.</p>}
                <ul className="max-h-48 overflow-y-auto divide-y rounded-lg border">
                  {classrooms.data.rows.map(row=><li key={[row.classId,row.subjectId,row.teacherId].join(':')} className="p-2 text-xs">
                    <strong>{row.className} · {row.subjectName}</strong><p className="mt-1 text-slate-600">{row.teacherName} · انضم {row.joined} من {row.sessions} حصص</p>
                    <p className="mt-1 text-slate-600">الصحيح / المجاب عنه: {row.evidenceSessions?`${row.correct}/${row.answered}`:'—'} · المتروك: {row.evidenceSessions?row.unanswered:'—'}</p>
                  </li>)}
                </ul>
                {(classroomPage>1||classrooms.data.hasMore)&&<div className="flex justify-between gap-2 text-xs">
                  <button type="button" className={buttonClass} disabled={classroomPage===1} onClick={()=>setClassroomPage(p=>p-1)}>السابق</button><span>صفحة {classroomPage}</span>
                  <button type="button" className={buttonClass} disabled={!classrooms.data.hasMore} onClick={()=>setClassroomPage(p=>p+1)}>التالي</button>
                </div>}
              </>}
    </section>
    <p className="rounded-xl bg-slate-50 p-3 text-xs leading-6 text-slate-700">لا نستنتج إتقان مهارة بعينها من هذه المجاميع؛ يلزم وجود شواهد مهارية مرتبطة بالأسئلة لتقديم توصية تعليمية فردية.</p>
  </div>;
}
