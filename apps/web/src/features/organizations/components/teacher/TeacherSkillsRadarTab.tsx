import type { TeacherSupportGroup } from '../../utils/teacherSupportGroup';
import { TeacherSkillDrawer } from './TeacherSkillDrawer';
import { DataTable } from '../../../../shared/components/DataTable';
import React, { useEffect, useMemo, useState } from 'react';
import { Award, LayoutGrid, ListFilter, Search, Target, Zap } from 'lucide-react';
import { contentClient } from '../../../content/api/content-client';
import type { TaxonomyCore } from '../../../content/api/content-types';
import type { LearningEvidenceReport, LearningEvidenceStatus } from '../../../learning/api/learning-client';
import {
  buildTeacherSkills,
  EVIDENCE_STATUS_LABELS,
  filterTeacherSkills,
  formatSkillAccuracy,
  type TeacherSkillFilters,
  type TeacherSkillRow,
} from '../../utils/teacherSkillsHelpers';

export interface TeacherSkillsRadarTabProps {
  evidenceReport: LearningEvidenceReport | null;
  evidenceSubjectId: string;
  evidenceSubjects: Array<[string, string]>;
  evidenceClassId: string;
  teacherClasses: Array<{ id: string; name: string }>;
  assignments: Array<{ classId: string; className: string }>;
  onEvidenceSubjectChange?: (value: string) => void;
  onEvidenceClassChange?: (value: string) => void;
  onEvidencePageChange?: (page: number) => void;
  evidenceLoading?: boolean;
  evidenceError?: string;
  onRetryEvidence?: () => void;
  evidenceDays?: number;
  onEvidenceDaysChange?: (days:number) => void;
  evidenceSource?: 'school_assessment' | 'platform_self_study';
  onEvidenceSourceChange?: (source:'school_assessment' | 'platform_self_study') => void;
  evidenceSearch?: string;
  evidenceStatusFilter?: LearningEvidenceStatus | '';
  onClearEvidenceStudentFilters?: () => void;
  onSelectSupportGroup?: (group: TeacherSupportGroup) => void;
  onCreateRemedialQuiz: (title: string, className: string, skillId?: string) => void;
  onOpenCreateAssessmentModal: () => void;
}

const options: Array<TeacherSkillFilters['level']> = ['all','support','insufficient','unmeasured','developing','ready'];
const fieldClass='mt-1 w-full rounded-xl border border-slate-200 bg-white p-2 text-xs font-bold text-slate-800';

function SkillSignals({skill}:{skill:TeacherSkillRow}) {
  return <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
    {(['support','insufficient','unmeasured','developing','ready'] as const).map(status=>{
      const count = status==='support'?skill.supportStudents.length:status==='insufficient'?skill.insufficientStudents.length
        :status==='unmeasured'?skill.unmeasuredStudents.length:status==='developing'?skill.developingStudents.length:skill.readyStudents.length;
      if(!count)return null;
      return <span key={status} className={`rounded-lg border px-2 py-1 ${EVIDENCE_STATUS_LABELS[status].badgeClass}`}>{EVIDENCE_STATUS_LABELS[status].label}: {count}</span>;
    })}
    {skill.missingStudents>0 && <span className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-slate-600">لا شواهد معروضة: {skill.missingStudents}</span>}
  </div>;
}

export const TeacherSkillsRadarTab: React.FC<TeacherSkillsRadarTabProps> = ({
  evidenceReport, evidenceSubjectId, evidenceSubjects, evidenceClassId, teacherClasses,
  onEvidenceSubjectChange,onEvidenceClassChange,onEvidencePageChange,evidenceLoading,evidenceError,onRetryEvidence,evidenceDays,onEvidenceDaysChange,evidenceSource,onEvidenceSourceChange,
  onCreateRemedialQuiz,onOpenCreateAssessmentModal,onSelectSupportGroup,evidenceSearch,evidenceStatusFilter,onClearEvidenceStudentFilters,
}) => {
  const [taxonomy,setTaxonomy]=useState<TaxonomyCore|null>(null);
  const [skillLevelFilter,setSkillLevelFilter]=useState<TeacherSkillFilters['level']>('all');
  const [studentId,setStudentId]=useState('all');
  const [search,setSearch]=useState('');
  const [mode,setMode]=useState<'cards'|'matrix'>('cards');
  const [selected,setSelected]=useState<{id:string;key:string}|null>(null);

  useEffect(()=>{
    const controller=new AbortController();
    contentClient.taxonomyCore(controller.signal).then(result=>{
      if(!controller.signal.aborted)setTaxonomy(result);
    }).catch(()=>{}); // missing taxonomy stays unknown, never a guessed path
    return ()=>controller.abort();
  },[]);

  const report = !evidenceLoading && !evidenceError && evidenceReport?.subjectId===evidenceSubjectId ? evidenceReport : null;
  const scopeKey = JSON.stringify([evidenceSubjectId,evidenceClassId,report?.source,report?.days,report?.page,report?.students.map(s=>s.id)]);
  const teacherSkills = useMemo(
    () => buildTeacherSkills(report,evidenceSubjectId,evidenceSubjects,evidenceClassId,teacherClasses,taxonomy),
    [report,evidenceSubjectId,evidenceSubjects,evidenceClassId,teacherClasses,taxonomy],
  );
  const filtered = useMemo(()=>filterTeacherSkills(teacherSkills,{
    level:skillLevelFilter,pathId:'all',subjectName:'all',classId:'all',gradeName:'all',
    studentId:report?.students.some(student=>student.id===studentId)?studentId:'all',searchQuery:search,
  }),[teacherSkills,skillLevelFilter,studentId,search,report]);
  const selectedSkill=selected?.key===scopeKey?filtered.find(skill=>skill.id===selected.id):undefined;
  const currentSubject=taxonomy?.subjects.find(subject=>subject.id===evidenceSubjectId);
  const currentPath=taxonomy?.paths.find(path=>path.id===currentSubject?.pathId);
  const currentName=currentSubject?.name||evidenceSubjects.find(([id])=>id===evidenceSubjectId)?.[1]||'مادة غير محددة';
  const currentClass=teacherClasses.find(c=>c.id===evidenceClassId)?.name||'الفصول المسندة';
  const reset=()=>{setSkillLevelFilter('all');setStudentId('all');setSearch('');setSelected(null)};
  const prepare=(skill:TeacherSkillRow)=>onCreateRemedialQuiz(`تدريب علاجي: ${skill.skill}`,skill.className,skill.id);
  const show=(skill:TeacherSkillRow)=>setSelected({key:scopeKey,id:skill.id});

  return <section data-testid="teacher-skills-radar" dir="rtl" className="space-y-4 rounded-3xl border bg-white p-4 sm:p-6 shadow-sm">
    <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-black text-slate-900"><Award className="text-indigo-600" size={22}/> رادار شواهد المهارات</h2>
        <p className="mt-1 text-xs text-slate-600">دقة الإجابات المحفوظة، وإشارات الدعم حسب الحد الأدنى للشواهد. ليست درجة قياس أو حكمًا شاملًا على إتقان الفصل.</p>
      </div>
      <button type="button" onClick={onOpenCreateAssessmentModal} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white"><Zap size={14}/> إنشاء تدريب</button>
    </header>

    <div className="rounded-2xl border bg-slate-50 p-4 space-y-3">
      <p className="text-xs text-slate-600 font-bold">المسار: {currentPath?.name||'غير متاح'} · {currentName} · {currentClass}{report?` · ${report.source==='school_assessment'?'اختبارات المدرسة':'الدراسة الذاتية'} · آخر ${report.days} يومًا`:''}</p>
      {(evidenceSearch?.trim() || evidenceStatusFilter) && (
        <div data-testid="teacher-radar-inherited-filters" className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900">
          <span>طلاب الرادار مقيّدون بمرشحات التعلم والجاهزية:</span>
          {evidenceSearch?.trim() && <span>بحث الطالب: {evidenceSearch.trim()}</span>}
          {evidenceStatusFilter && <span>حالة الطالب: {EVIDENCE_STATUS_LABELS[evidenceStatusFilter].label}</span>}
          {onClearEvidenceStudentFilters && <button type="button" onClick={()=>{reset();onClearEvidenceStudentFilters();}} className="rounded-lg border bg-white px-3 py-2">مسح مرشحات الطلاب</button>}
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {onEvidenceSubjectChange && <label className="text-xs font-bold text-slate-700">المادة
          <select aria-label="المادة لرادار المهارات" className={fieldClass} value={evidenceSubjectId} onChange={event=>{reset();onEvidenceSubjectChange(event.target.value);}}>
            {!evidenceSubjects.length&&<option value="">لا توجد مادة مسندة</option>}
            {evidenceSubjects.map(([id,name])=><option key={id} value={id}>{taxonomy?.subjects.find(subject=>subject.id===id)?.name||name||'مادة مسندة'}</option>)}
          </select>
        </label>}
        {onEvidenceClassChange && <label className="text-xs font-bold text-slate-700">الفصل
          <select aria-label="الفصل لرادار المهارات" className={fieldClass} value={evidenceClassId} onChange={event=>{reset();onEvidenceClassChange(event.target.value);}}>
            <option value="">كل الفصول المسندة</option>
            {teacherClasses.map(classroom=><option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}
          </select>
        </label>}
        {onEvidenceDaysChange && <label className="text-xs font-bold text-slate-700">الفترة الزمنية
          <select aria-label="الفترة لرادار المهارات" className={fieldClass} value={evidenceDays ?? 30} onChange={event=>{reset();onEvidenceDaysChange(Number(event.target.value));}}>
            {[7,30,60,90].map(days=><option key={days} value={days}>آخر {days} يومًا</option>)}
          </select>
        </label>}
        {onEvidenceSourceChange && <label className="text-xs font-bold text-slate-700">مصدر الشواهد
          <select aria-label="مصدر رادار المهارات" className={fieldClass} value={evidenceSource ?? 'school_assessment'} onChange={event=>{reset();onEvidenceSourceChange(event.target.value==='platform_self_study'?'platform_self_study':'school_assessment');}}>
            <option value="school_assessment">اختبارات المدرسة</option>
            <option value="platform_self_study">الدراسة الذاتية</option>
          </select>
        </label>}
        <label className="text-xs font-bold text-slate-700">إشارة القياس لدى طالب
          <select aria-label="حالة الشواهد" className={fieldClass} value={skillLevelFilter} onChange={event=>{
            const value=options.find(option=>option===event.target.value);
            if(value)setSkillLevelFilter(value);
          }}>
            {options.map(option=><option key={option} value={option}>{option==='all'?'كل الحالات':EVIDENCE_STATUS_LABELS[option].label}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-700">طالب من هذه الصفحة
          <select aria-label="طالب من صفحة الشواهد" className={fieldClass} value={report?.students.some(student=>student.id===studentId)?studentId:'all'} onChange={event=>setStudentId(event.target.value)}>
            <option value="all">كل طلاب الصفحة</option>
            {report?.students.map(student=><option key={student.id} value={student.id}>{student.name}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex-1 min-w-0">
          <Search className="absolute right-3 top-3 text-slate-400" size={15}/>
          <input aria-label="بحث باسم المهارة" className="w-full rounded-xl border bg-white p-2 pr-9 text-xs" value={search} onChange={event=>setSearch(event.target.value)} placeholder="بحث باسم المهارة أو المادة"/>
        </label>
        <button type="button" onClick={reset} className="rounded-xl border bg-white px-3 py-2 text-xs font-bold">مسح فلاتر العرض</button>
      </div>
      {report && <div className="space-y-2 text-xs text-slate-600">
        <p>سياسة الشواهد: {report.policy?.minimumAnswers ?? '—'} إجابات على الأقل قبل إشارة الدعم. دعم &lt; {report.policy?.supportBelow ?? '—'}% · مستوى جيد ≥ {report.policy?.readyFrom ?? '—'}%.</p>
        <p>صفحة {report.page} · {report.students.length} طالبًا معروضًا من {report.filteredTotal} مطابقًا ({report.total} إجمالًا). التجميع هنا من الشواهد الواردة لهذه الصفحة فقط؛ عدم ظهور مهارة لدى طالب لا يثبت ضعفها أو إتقانها.</p>
      </div>}
    </div>

    {evidenceLoading ? <p role="status" className="p-4 text-sm text-slate-600">جارٍ تحميل شواهد المهارات…</p> : evidenceError ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm text-rose-800">{evidenceError}{onRetryEvidence && <button type="button" onClick={onRetryEvidence} className="ms-2 rounded-lg border border-rose-200 bg-white px-3 py-2 font-bold">إعادة محاولة الشواهد</button>}</p> : !report ? <p className="p-4 text-sm text-slate-600">لا يوجد تقرير معروض لهذه المادة. افتح مادة مسندة لعرض الشواهد.</p> : <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-bold text-slate-600">عرض {filtered.length} من {teacherSkills.length} مهارة وردت في الصفحة</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={mode==='cards'} onClick={()=>setMode('cards')} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${mode==='cards'?'bg-indigo-600 text-white':'bg-white'}`}><LayoutGrid size={14}/> بطاقات الشواهد</button>
          <button type="button" aria-pressed={mode==='matrix'} onClick={()=>setMode('matrix')} className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${mode==='matrix'?'bg-indigo-600 text-white':'bg-white'}`}><ListFilter size={14}/> جدول الشواهد</button>
        </div>
      </div>
      {!filtered.length ? <div className="rounded-2xl border border-dashed p-8 text-center text-sm text-slate-600"><Target className="mx-auto mb-3 text-slate-300" size={30}/>لا توجد شواهد مهارية مطابقة في هذه الصفحة؛ لا يمكن استنتاج مستوى الإتقان منها.</div>
        : mode==='cards' ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map(skill=><article key={skill.id} className="space-y-3 rounded-2xl border bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-black text-slate-900">{skill.skill}</h3>
              <span className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-800" title="دقة الإجابات المحفوظة">{formatSkillAccuracy(skill.accuracy)}</span>
            </div>
            <p className="text-xs text-slate-600">{skill.accuracy===null?'لا توجد دقة قابلة للحساب':`${skill.correct} صحيحة من ${skill.answered} إجابة محفوظة`}</p>
            {skill.accuracy!==null&&<div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{width:`${skill.accuracy}%`}}/></div>}
            <SkillSignals skill={skill}/>
            <div className="flex flex-wrap gap-2 border-t pt-3">
              <button type="button" onClick={()=>show(skill)} className="rounded-xl border px-3 py-2 text-xs font-bold text-indigo-700">عرض الشواهد الفردية</button>
              {skill.classId&&skill.supportStudents.length>0&&<button type="button" onClick={()=>prepare(skill)} className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white">إعداد تدريب علاجي</button>}
            </div>
          </article>)}
        </div> : <DataTable
          caption="مهارات الطلاب"
          containerClassName=""
          scrollClassName="overflow-x-auto rounded-2xl border"
          tableClassName="w-full text-right text-xs"
          theadClassName="bg-slate-50"
          tbodyClassName="divide-y"
          rowClassName=""
          emptyContent={null}
          rows={filtered}
          rowKey={(skill)=>skill.id}
          columns={[
            {id:'skill',header:'المهارة',headerClassName:'p-3',className:'p-3 font-bold',rowHeader:true,cell:(skill)=>skill.skill},
            {id:'accuracy',header:'دقة الإجابات',headerClassName:'p-3',className:'p-3',cell:(skill)=>formatSkillAccuracy(skill.accuracy)},
            {id:'correct',header:'صحيح / إجابات',headerClassName:'p-3',className:'p-3',cell:(skill)=>skill.accuracy===null?'—':`${skill.correct}/${skill.answered}`},
            {id:'signals',header:'الشواهد',headerClassName:'p-3',className:'p-3',cell:(skill)=><SkillSignals skill={skill}/>},
            {id:'action',header:'الإجراء',headerClassName:'p-3',className:'p-3',cell:(skill)=><div className="flex flex-wrap gap-2"><button type="button" onClick={()=>show(skill)} className="rounded-lg border p-2 text-indigo-700">التفاصيل</button>{skill.classId&&skill.supportStudents.length>0&&<button type="button" onClick={()=>prepare(skill)} className="rounded-lg bg-indigo-600 p-2 text-white">إعداد تدريب</button>}</div>},
          ]}
        />}
      {onEvidencePageChange&&report.filteredTotal>report.limit&&<nav className="flex flex-wrap items-center justify-between gap-2" aria-label="صفحات الطلاب في الرادار">
        <button type="button" className="rounded-lg border p-2 text-xs disabled:opacity-50" disabled={report.page<=1} onClick={()=>{reset();onEvidencePageChange(report.page-1);}}>السابق</button>
        <span className="text-xs text-slate-600">صفحة {report.page} من {Math.ceil(report.filteredTotal/report.limit)}</span>
        <button type="button" className="rounded-lg border p-2 text-xs disabled:opacity-50" disabled={report.page*report.limit>=report.filteredTotal} onClick={()=>{reset();onEvidencePageChange(report.page+1);}}>التالي</button>
      </nav>}
    </>}
    {selectedSkill&&<TeacherSkillDrawer skill={selectedSkill} onClose={()=>setSelected(null)} onCreateRemedialQuiz={onCreateRemedialQuiz} onSelectSupportGroup={onSelectSupportGroup}/>}
  </section>;
};
