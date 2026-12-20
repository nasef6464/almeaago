import { useSchoolDirectorDashboard } from './useSchoolDirectorDashboard';
import {
    Download,
    FileText, Pencil,
    Plus,
    Power, Search,
    ShieldCheck,
    Upload
} from 'lucide-react';

import { DirectorSmartClassrooms } from '../components/DirectorSmartClassrooms';
import { DirectorAssessmentReportPanel } from '../components/DirectorAssessmentReportPanel';
import { DirectorAssessmentsSection } from '../components/DirectorAssessmentsSection';
import { DirectorInterventionsSection } from '../components/DirectorInterventionsSection';
import { DirectorNoorImportModal } from '../components/DirectorNoorImportModal';
import { DirectorOverviewSection } from '../components/DirectorOverviewSection';
import { DirectorTeacherAssignments } from '../components/DirectorTeacherAssignments';
import { DirectorSkillsRadar } from '../components/DirectorSkillsRadar';
import { SchoolDirectorBreadcrumb, SchoolDirectorSectionNav } from '../components/SchoolDirectorSectionNav';
import { SchoolDirectorDashboardSkeleton } from '../../../components/ui/Skeleton';
export function SchoolDirectorDashboardPage(){
  const {
    user, authLoading, getCsrfToken, schools, schoolId,
    classes, students, studentTotal, studentPage, setStudentPage,
    STUDENT_PAGE_SIZE, teachers, assignments, overview, overviewLoading,
    overviewError, setOverviewReload, assessmentWorkspace, assessmentLoading, assessmentError,
    setAssessmentReload, showAssessmentCreator, setShowAssessmentCreator, selectedAssessment, setSelectedAssessment,
    setActiveSection, subjects, paths, subjectsError, search,
    setSearch, busy, pending, error, notice,
    setNotice, showAdd, setShowAdd, draft, setDraft,
    editing, setEditing, newClassName, setNewClassName, rename,
    setRename, assignment, setAssignment, smartSessions, classOverviews,
    interventions, interventionsLoading, interventionsError, setInterventionsReload, activeSchoolId,
    schoolVisitEpoch, selectedSchool, has, canOptional, navItems,
    section, showImportModal, setShowImportModal, importRows, importSummary,
    isImporting, importCredentials, importFailures, importError, importPreviewStats,
    clearDirectorImport, handleDirectorImportFile, handleDirectorStartImport, downloadDirectorTemplate, downloadDirectorCredentials,
    refresh, addStudent, moveStudent, saveStudent, toggleStudent,
    createClass, renameClass, saveAssignment, stopAssignment, changeSchool,
    exportStudentsCSV,
  } = useSchoolDirectorDashboard();

  if(authLoading||busy&&schools.length===0)return <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-6 text-slate-900 sm:px-8"><div className="mx-auto max-w-7xl"><SchoolDirectorDashboardSkeleton/></div></main>;
  if(!user?.roles.includes('school_admin'))return <main dir="rtl" className="p-10 text-center font-black text-rose-700">هذه المساحة مخصصة لمدير المدرسة.</main>;
  if(!selectedSchool)return <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 p-6"><div className="mx-auto mt-20 max-w-xl rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center"><ShieldCheck className="mx-auto text-slate-400" size={40}/><h1 className="mt-4 text-xl font-black">{error?'تعذر تحميل مساحة مدير المدرسة':'لا توجد مدرسة مفوضة'}</h1><p className="mt-2 text-sm text-slate-500">{error?'تعذر قراءة نطاق المدارس المصرح به. أعد فتح الصفحة للمحاولة مجددًا.':'اطلب من مدير المنصة ربط حسابك بمدرسة وتفعيل الصلاحيات المطلوبة.'}</p></div></main>;

  return <main dir="rtl" className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-6 text-slate-900 sm:px-8" data-testid="school-director-dashboard"><div className="mx-auto max-w-7xl">
    <header className="rounded-3xl bg-gradient-to-l from-indigo-700 via-indigo-800 to-slate-900 p-6 text-white shadow-xl sm:p-8">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          {selectedSchool.logoUrl && selectedSchool.logoUrl.trim() !== '' ? (
            <img
              src={selectedSchool.logoUrl}
              alt={selectedSchool.schoolName}
              loading="lazy"
              className="h-16 w-16 rounded-2xl bg-white/10 p-1.5 object-contain backdrop-blur-xs border border-white/20 shadow-md"
            />
          ) : null}
          <div>
            <p className="flex items-center gap-2 text-sm font-bold text-indigo-200"><ShieldCheck size={17}/> نطاق مفوض من مدير المنصة</p>
            <h1 className="mt-2 text-3xl font-black">لوحة مدير المدرسة</h1>
            <h2 className="mt-1 text-base text-indigo-200 font-bold">{selectedSchool.schoolName}</h2>
            <p className="text-xs text-indigo-300">لوحة إدارة المدرسة والعمليات التشغيلية والأكاديمية المتقدمة</p>
          </div>
        </div>
        <label className="text-sm font-bold">المدرسة<select aria-label="المدرسة" value={selectedSchool.schoolId} onChange={e=>changeSchool(e.target.value)} className="mt-2 block w-full min-w-56 rounded-xl border-0 bg-white px-4 py-3 text-slate-900">{schools.map(s=><option key={s.schoolId} value={s.schoolId}>{s.schoolName}</option>)}</select></label>
      </div>
    </header>

    <div className="mt-6 grid min-w-0 gap-5 xl:grid-cols-[16rem_minmax(0,1fr)]">
      <aside className="min-w-0 xl:sticky xl:top-6 xl:self-start">
        <SchoolDirectorSectionNav items={navItems} active={section} onSelect={setActiveSection}/>
      </aside>
      <div className="min-w-0">
    <SchoolDirectorBreadcrumb items={navItems} active={section} onHome={()=>setActiveSection('overview')}/>
    {error?<div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-700">{error}</div>:null}
    {notice?<div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-700">{notice}</div>:null}

    {/* SECTION: OVERVIEW */}
    {section==='overview'&&has('SCHOOL_OVERVIEW_VIEW')?<DirectorOverviewSection
      selectedSchool={selectedSchool}
      overview={overview}
      overviewLoading={overviewLoading}
      overviewError={overviewError}
      navItems={navItems}
      classes={classes}
      students={students}
      studentTotal={studentTotal}
      search={search}
      smartSessions={smartSessions}
      classOverviews={classOverviews}
      has={has}
      onNavigate={setActiveSection}
    />:null}

    {/* SECTION: ASSESSMENTS (CLASERA PARITY WITH SUPERVISOR TESTS MANAGER) */}
    {section==='assessments'?<DirectorAssessmentsSection
      selectedSchool={selectedSchool}
      assessmentWorkspace={assessmentWorkspace}
      assessmentLoading={assessmentLoading}
      assessmentError={assessmentError}
      showAssessmentCreator={showAssessmentCreator}
      schoolVisitEpochRef={schoolVisitEpoch}
      activeSchoolIdRef={activeSchoolId}
      paths={paths}
      subjects={subjects}
      classes={classes}
      students={students}
      has={has}
      getCsrfToken={getCsrfToken}
      onToggleCreator={() => setShowAssessmentCreator(x => !x)}
      onCloseCreator={() => setShowAssessmentCreator(false)}
      onCreated={() => {
        setShowAssessmentCreator(false);
        setAssessmentReload(x => x + 1);
        setOverviewReload(x => x + 1);
        setNotice('تم إنشاء اختبار المدرسة ونشره للطلاب المستهدفين.');
      }}
      onSelectAssessment={(item) => setSelectedAssessment({ schoolId: selectedSchool.schoolId, assessment: item })}
    />:null}

    {selectedAssessment?.schoolId === selectedSchool?.schoolId && section === 'assessments' && has('SCHOOL_ASSESSMENTS_MANAGE') && selectedSchool?.modules.includes('SCHOOL_ASSESSMENTS') ? (
      <DirectorAssessmentReportPanel
        key={`${selectedAssessment.schoolId}-${selectedAssessment.assessment.id}`}
        schoolId={selectedAssessment.schoolId}
        assessmentId={selectedAssessment.assessment.id}
        title={selectedAssessment.assessment.title}
        canViewLearners={has('SCHOOL_REPORTS_DETAILED_VIEW') && selectedSchool.modules.includes('SCHOOL_INTELLIGENCE')}
        onClose={() => setSelectedAssessment(null)}
      />
    ) : null}

    {section==='smart-classrooms' ? <DirectorSmartClassrooms
      key={selectedSchool.schoolId}
      schoolId={selectedSchool.schoolId}
      classes={classes.length ? classes : (overview?.classes ?? []).map(item => ({ id: item.classId, name: item.className }))}
      subjects={subjects}
      teachers={teachers}
    /> : null}

    {/* SECTION: SCHOOL SKILLS RADAR */}
    {section==='school-skills'?<DirectorSkillsRadar key={selectedSchool.schoolId} school={selectedSchool}/>:null}

    {/* SECTION: INTERVENTIONS */}
    {section==='interventions'&&has('SCHOOL_INTERVENTIONS_VIEW')&&selectedSchool.modules.includes('INTERVENTION_CENTER')?<DirectorInterventionsSection
      interventions={interventions}
      interventionsLoading={interventionsLoading}
      interventionsError={interventionsError}
      students={students}
      classes={classes}
      subjects={subjects}
      canMoveClass={has('SCHOOL_STUDENTS_MOVE_CLASS')}
      onReload={() => setInterventionsReload((x) => x + 1)}
      onMoveStudent={moveStudent}
    />:null}

    {/* SECTION: REPORTS & EXPORTS */}
    {section==='reports-export'?<section aria-label="التقارير والتصدير التنفيذي" className="mt-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-5 rounded-3xl border shadow-sm">
        <div>
          <span className="text-xs font-black text-indigo-600 flex items-center gap-1.5"><FileText size={14} /> التصدير والتقارير التنفيذية</span>
          <h2 className="text-xl font-black text-slate-900 mt-1">مركز تصدير تقارير المدرسة</h2>
          <p className="text-xs text-slate-500 mt-0.5">استخراج وتصدير الكشوف الأكاديمية والبيانات المعتمدة للمدرسة بصيغة Excel و PDF</p>
        </div>
        <button
          onClick={exportStudentsCSV}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-black text-white hover:bg-emerald-800 shadow-2xs"
        >
          <Download size={15} /> تصدير كشف الطلاب (Excel / CSV)
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Download size={20} /></span>
            <div>
              <h3 className="font-black text-slate-900 text-sm">كشف بيانات الطلاب المسجلين</h3>
              <p className="text-xs text-slate-500">يتضمن الأسماء، البريد، الفصول، وأرقام التواصل بترميز UTF-8 مع BOM العربي.</p>
            </div>
          </div>
          <button
            onClick={exportStudentsCSV}
            className="mt-4 w-full rounded-xl border border-emerald-300 bg-emerald-50/50 py-2 text-xs font-black text-emerald-800 hover:bg-emerald-100"
          >
            تحميل ملف الـ CSV المعتمد
          </button>
        </article>

        <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700"><FileText size={20} /></span>
            <div>
              <h3 className="font-black text-slate-900 text-sm">التقرير الأكاديمي التنفيذي (طباعة)</h3>
              <p className="text-xs text-slate-500">ملخص إحصائي شامل لنسب إتقان الفصول، مخرجات التعلم، ومؤشرات الأداء.</p>
            </div>
          </div>
          <button
            onClick={() => window.print()}
            className="mt-4 w-full rounded-xl border border-indigo-300 bg-indigo-50/50 py-2 text-xs font-black text-indigo-800 hover:bg-indigo-100"
          >
            طباعة التقرير الشامل (PDF)
          </button>
        </article>
      </div>
    </section>:null}

    {/* SECTION: STUDENTS */}
    {section==='students'&&has('SCHOOL_STUDENTS_VIEW')?<section className="mt-7 rounded-3xl border bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"><div><p className="text-xs font-black text-indigo-600">تشغيل الطلاب</p><h2 className="mt-1 text-xl font-black">طلاب {selectedSchool.schoolName}</h2></div><div className="flex flex-col gap-2 sm:flex-row"><div className="relative"><Search className="absolute right-3 top-2.5 text-slate-400" size={17}/><input aria-label="بحث الطلاب" value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){setStudentPage(1);void refresh(search,1);}}} placeholder="ابحث بالاسم أو البريد" className="w-full rounded-xl border py-2 pr-9 pl-3 text-sm"/></div>{has('SCHOOL_STUDENTS_ADD')?<button type="button" onClick={()=>setShowImportModal(true)} className="flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2 text-sm font-black text-indigo-700 hover:bg-indigo-50"><Upload size={17}/> استيراد كشف نور</button>:null}{has('SCHOOL_STUDENTS_ADD')?<button type="button" onClick={()=>setShowAdd(x=>!x)} className="flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-black text-white"><Plus size={17}/> إضافة طالب</button>:null}</div></div>

      <p className="mt-2 text-xs font-bold text-slate-500">عدد الطلاب في القائمة: {studentTotal}</p>
      {showAdd&&has('SCHOOL_STUDENTS_ADD')?<div className="mt-5 grid gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4 sm:grid-cols-2 xl:grid-cols-5"><input aria-label="اسم الطالب الجديد" value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} placeholder="اسم الطالب" className="rounded-xl border px-3 py-2 text-sm"/><input aria-label="بريد الطالب الجديد" value={draft.email} onChange={e=>setDraft({...draft,email:e.target.value})} placeholder="البريد الإلكتروني" className="rounded-xl border px-3 py-2 text-sm"/><input aria-label="كلمة مرور الطالب الجديد" type="password" value={draft.password} onChange={e=>setDraft({...draft,password:e.target.value})} placeholder="كلمة مرور مؤقتة" className="rounded-xl border px-3 py-2 text-sm"/><select aria-label="فصل الطالب الجديد" value={draft.classId} onChange={e=>setDraft({...draft,classId:e.target.value})} className="rounded-xl border px-3 py-2 text-sm"><option value="">اختر الفصل</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><button type="button" disabled={pending==='add'} onClick={()=>void addStudent()} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-black text-white disabled:opacity-50">إنشاء وربط</button></div>:null}

      {!has('SCHOOL_STUDENTS_VIEW')?<div className="mt-6 rounded-2xl border border-dashed p-8 text-center text-sm text-slate-500">صلاحية عرض الطلاب غير مفعلة لهذا الربط.</div>:students.length===0&&!busy?<div className="mt-6 rounded-2xl border border-dashed p-8 text-center text-sm text-slate-500">لا يوجد طلاب مطابقون حاليًا.</div>:<div className="mt-5 overflow-hidden rounded-2xl border"><div className="hidden bg-slate-50 px-4 py-3 text-xs font-black text-slate-500 lg:grid lg:grid-cols-[1.4fr_.55fr_1fr_auto] lg:items-center lg:gap-3"><span>الطالب</span><span>الحالة</span><span>الفصل</span><span>عمليات مفوضة</span></div><div className="divide-y">{students.map(student=>editing.studentId===student.studentId?<article key={student.studentId} className="grid gap-3 p-4 lg:grid-cols-[1fr_auto] lg:items-center"><div className="grid gap-2 sm:grid-cols-2"><input aria-label="تعديل اسم الطالب" value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})} className="rounded-xl border px-3 py-2"/><input aria-label="تعديل جوال الطالب" value={editing.phone} onChange={e=>setEditing({...editing,phone:e.target.value})} className="rounded-xl border px-3 py-2" placeholder="رقم الجوال"/><p className="text-xs font-bold text-slate-500 sm:col-span-2">تعديل بيانات أساسية فقط؛ لا تغيير للبريد أو الدور.</p></div><div className="flex gap-2"><button type="button" onClick={()=>void saveStudent()} className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white">حفظ</button><button type="button" onClick={()=>setEditing({studentId:'',name:'',phone:''})} className="rounded-xl border bg-white px-4 py-2 text-xs font-black text-slate-600">إلغاء</button></div></article>:<article key={student.studentId} className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1.4fr_.55fr_1fr_auto] lg:items-center"><div className="min-w-0"><b className="block truncate">{student.name}</b><span className="mt-1 block break-all text-xs font-bold text-slate-500">{student.email}{student.phone?` · ${student.phone}`:''}</span></div><span className={`w-fit rounded-full px-2.5 py-1 text-[11px] font-black ${student.isActive?'bg-emerald-50 text-emerald-700':'bg-rose-50 text-rose-700'}`}>{student.isActive?'نشط':'موقوف'}</span><div>{has('SCHOOL_STUDENTS_MOVE_CLASS')?<select aria-label={`فصل ${student.name}`} value={student.classId||''} disabled={pending===student.studentId} onChange={e=>void moveStudent(student.studentId,e.target.value)} className="w-full rounded-xl border px-3 py-2 text-sm"><option value="">بدون فصل</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>:<span className="text-sm font-bold">{student.className||'بدون فصل'}</span>}</div><div className="flex gap-2 sm:justify-end">{canOptional('SCHOOL_STUDENTS_UPDATE_BASIC')?<button aria-label={`تعديل ${student.name}`} type="button" onClick={()=>setEditing({studentId:student.studentId,name:student.name,phone:student.phone||''})} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border bg-white text-indigo-700"><Pencil size={15}/></button>:null}{canOptional('SCHOOL_STUDENTS_DEACTIVATE')?<button aria-label={student.isActive?`تعطيل ${student.name}`:`تفعيل ${student.name}`} type="button" onClick={()=>void toggleStudent(student)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border bg-white"><Power size={15}/></button>:null}</div></article>)}</div></div>}

      {studentTotal > STUDENT_PAGE_SIZE ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-slate-50/70 px-4 py-3 text-xs font-bold text-slate-600" aria-label="شريط تصفح صفحات الطلاب">
          <div>
            صفحة {studentPage} من {Math.max(1, Math.ceil(studentTotal / STUDENT_PAGE_SIZE))} (إجمالي {studentTotal} طالب)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={studentPage <= 1 || busy}
              onClick={() => {
                const prev = Math.max(1, studentPage - 1);
                setStudentPage(prev);
                void refresh(search, prev);
              }}
              className="rounded-xl border bg-white px-3 py-1.5 font-black text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-40"
              aria-label="الصفحة السابقة"
            >
              السابق
            </button>
            <span className="px-2 font-black text-indigo-700">{studentPage} / {Math.max(1, Math.ceil(studentTotal / STUDENT_PAGE_SIZE))}</span>
            <button
              type="button"
              disabled={studentPage >= Math.ceil(studentTotal / STUDENT_PAGE_SIZE) || busy}
              onClick={() => {
                const next = studentPage + 1;
                setStudentPage(next);
                void refresh(search, next);
              }}
              className="rounded-xl border bg-white px-3 py-1.5 font-black text-slate-700 shadow-2xs hover:bg-slate-50 disabled:opacity-40"
              aria-label="الصفحة التالية"
            >
              التالي
            </button>
          </div>
        </div>
      ) : null}

      <DirectorNoorImportModal
        open={showImportModal}
        importRows={importRows}
        importSummary={importSummary}
        isImporting={isImporting}
        importCredentials={importCredentials}
        importFailures={importFailures}
        importError={importError}
        importPreviewStats={importPreviewStats}
        onClose={() => {
          clearDirectorImport();
          setShowImportModal(false);
        }}
        onImportFile={handleDirectorImportFile}
        onStartImport={handleDirectorStartImport}
        onDownloadTemplate={downloadDirectorTemplate}
        onDownloadCredentials={downloadDirectorCredentials}
        onReset={clearDirectorImport}
      />
    </section>:null}

    {/* SECTION: CLASSES & TEACHERS */}
    {(section==='classes'&&canOptional('SCHOOL_CLASSES_MANAGE')||section==='teachers'&&canOptional('SCHOOL_TEACHERS_ASSIGN'))?<section className="mt-7 grid min-w-0 gap-4">
      {section==='classes'?<>
      {canOptional('SCHOOL_CLASSES_MANAGE')?<article className="rounded-3xl border bg-white p-5 shadow-sm"><h2 className="font-black">إدارة الفصول</h2><div className="mt-3 flex gap-2"><input aria-label="اسم فصل جديد" value={newClassName} onChange={e=>setNewClassName(e.target.value)} placeholder="اسم فصل جديد" className="min-w-0 flex-1 rounded-xl border px-3 py-2"/><button aria-label="إنشاء الفصل" type="button" onClick={()=>void createClass()} className="rounded-xl bg-sky-700 px-3 text-white"><Plus size={17}/></button></div><div className="mt-3 space-y-2">{classes.map(c=>rename.classId===c.id?<div key={c.id} className="flex gap-2"><input aria-label="اسم الفصل المعدل" value={rename.name} onChange={e=>setRename({...rename,name:e.target.value})} className="flex-1 rounded-lg border px-2"/><button type="button" onClick={()=>void renameClass()} className="font-black text-sky-700">حفظ</button></div>:<div key={c.id} className="flex items-center rounded-xl bg-slate-50 px-3 py-2"><span className="flex-1 font-bold">{c.name}</span><button type="button" aria-label={`تعديل ${c.name}`} onClick={()=>setRename({classId:c.id,name:c.name})}><Pencil size={15}/></button></div>)}</div></article>:null}
      </>:null}
      {section==='teachers'?<>
      {canOptional('SCHOOL_TEACHERS_ASSIGN')?<article className="rounded-3xl border bg-white p-5 shadow-sm">
        <h2 className="font-black">تكليف المعلمين</h2>
        <div className="mt-3 grid gap-2">
          <select aria-label="المعلم" value={assignment.teacherId} onChange={e=>setAssignment({...assignment,teacherId:e.target.value,subjectId:''})} className="rounded-xl border px-3 py-2"><option value="">اختر المعلم</option>{teachers.map(t=><option key={t.teacherId} value={t.teacherId}>{t.name}</option>)}</select>
          <select aria-label="فصل التكليف" value={assignment.classId} onChange={e=>setAssignment({...assignment,classId:e.target.value})} className="rounded-xl border px-3 py-2"><option value="">اختر الفصل</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select aria-label="مادة التكليف" value={assignment.subjectId} onChange={e=>setAssignment({...assignment,subjectId:e.target.value})} className="rounded-xl border px-3 py-2"><option value="">اختر المادة</option>{subjects.map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}</select>
          {subjectsError?<p className="text-xs font-bold text-rose-700">تعذر تحميل قائمة المواد؛ أعد فتح الصفحة قبل حفظ التكليف.</p>:null}
          <button type="button" disabled={!assignment.teacherId||!assignment.classId||!subjects.some(subject=>subject.id===assignment.subjectId)||Boolean(pending)} onClick={()=>void saveAssignment()} className="rounded-xl bg-emerald-700 py-2 font-black text-white disabled:opacity-40">حفظ التكليف</button>
        </div>
        <p className="mt-3 text-xs text-slate-500">التكليفات الفعالة: {assignments.filter(a=>a.status==='active').length}</p>
        <DirectorTeacherAssignments teacherId={assignment.teacherId} assignments={assignments} classes={classes} subjects={subjects} busy={Boolean(pending)} onDeactivate={row=>void stopAssignment(row)}/>
      </article>:null}
      </>:null}
    </section>:null}

    {navItems.length===0?<p className="mt-6 rounded-2xl border bg-white p-6 text-sm font-bold text-slate-600">ليس لديك أقسام مفعّلة في لوحة هذه المدرسة حاليًا.</p>:null}
      </div>
    </div>
  </div></main>;
}
