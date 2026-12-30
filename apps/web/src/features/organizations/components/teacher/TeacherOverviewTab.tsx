import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpenCheck, Presentation, School, Trophy, UsersRound } from 'lucide-react';
import type { TeacherWorkspaceSchool } from '../../api/organizations-client';
import {useScopedStudentPage,type TeacherRosterClass} from '../../hooks/useScopedStudentPage';
import {ScopedRosterControls} from '../ScopedRosterControls';

interface TeacherOverviewTabProps {
  userName?: string;
  selectedSchool: TeacherWorkspaceSchool | undefined;
  studentsCount: number;
  actorId:string;
  teacherClasses:TeacherRosterClass[];
  assessmentsCount: string;
  onOpenScheduler: (assignmentId?: string) => void;
  onOpenCertificateModal: () => void;
  onOpenReports: (classId?:string) => void;
}

/**
 * Teacher workspace overview tab: priority banner, KPI cards, assigned classes, and roster preview.
 */
export function TeacherOverviewTab({
  userName,
  selectedSchool,
  studentsCount, actorId, teacherClasses,
  assessmentsCount,
  onOpenScheduler,
  onOpenCertificateModal,
  onOpenReports,
}: TeacherOverviewTabProps) {
  const roster=useScopedStudentPage({actorId,schoolId:selectedSchool?.schoolId||'',classes:teacherClasses});
  const classroomEnabled = selectedSchool?.modules === undefined || selectedSchool.modules.includes("SMART_CLASSROOM");
  return (
    <div className="space-y-6 animate-fade-in">
      <header className="rounded-3xl bg-gradient-to-l from-indigo-800 via-indigo-900 to-slate-900 p-6 sm:p-8 text-white shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <span className="rounded-md bg-indigo-500/30 px-2.5 py-1 text-xs font-black text-indigo-200">
              مساحة تعليمية مدرسية معتمدة
            </span>
            <h1 className="mt-3 text-2xl sm:text-3xl font-black">
              مرحباً بك، {userName || 'أستاذ المادة'} 👋
            </h1>
            <p className="mt-2 text-xs sm:text-sm text-indigo-100 max-w-xl leading-6 font-medium">
              من هنا تدير فصولك المسندة في {selectedSchool?.schoolName || 'المدرسة'}، وتبدأ الحصص التفاعلية، وتتابع الفجوات الصفية.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenScheduler()}
              className="flex items-center gap-1.5 rounded-2xl bg-indigo-500 hover:bg-indigo-600 px-4 py-3 text-xs font-black text-white shadow-md active:scale-95 transition-all"
            >
              <Presentation size={16} /> بدء حصة ذكية
            </button>
            <button
              type="button"
              onClick={onOpenCertificateModal}
              className="flex items-center gap-1.5 rounded-2xl bg-amber-500 hover:bg-amber-600 px-4 py-3 text-xs font-black text-white shadow-md active:scale-95 transition-all"
            >
              <Trophy size={16} /> قالب شهادة تقدير
            </button>
          </div>
        </div>
      </header>

      {/* Today's Priority Banner */}
      <section data-testid="teacher-today-focus" className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <p className="text-[11px] font-black text-indigo-600">الأولوية اليوم</p>
            <h2 className="mt-1 text-base font-black text-slate-900">ابدأ من فصلك، ثم راجع الفجوات.</h2>
            <p className="mt-1 text-xs font-bold text-slate-500">الحصة أولًا، والمتابعة بعد ظهور الأدلة.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenScheduler()}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-black text-white"
            >
              ابدأ حصة
            </button>
            <button
              type="button"
              onClick={()=>onOpenReports()}
              className="rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50 px-4 py-2 text-xs font-black text-indigo-700"
            >
              راجع الفجوات
            </button>
          </div>
        </div>
      </section>

      {/* 4 Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">طلاب فصولي</span>
            <UsersRound size={20} className="text-emerald-600" />
          </div>
          <div className="mt-3 text-2xl font-black text-slate-900">{studentsCount}</div>
          <p className="mt-1 text-[11px] text-slate-400">مجموع تسجيلات الفصول دون تكرار المادة</p>
        </div>

        <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">الحصص الذكية</span>
            <Presentation size={20} className="text-indigo-600" />
          </div>
          <div className="mt-3 text-2xl font-black text-slate-900">{classroomEnabled ? "مفعلة" : "غير مشمولة"}</div>
          <p className="mt-1 text-[11px] text-slate-400">{classroomEnabled ? "جاهزة للتفاعل الصفي" : "راجع عقد المدرسة"}</p>
        </div>

        <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">اختبارات المدرسة</span>
            <BookOpenCheck size={20} className="text-amber-600" />
          </div>
          <div className="mt-3 text-2xl font-black text-slate-900">{assessmentsCount}</div>
          <p className="mt-1 text-[11px] text-slate-400">اختبارات موجهة لفصولك</p>
        </div>

        <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500">المدرسة الحالية</span>
            <School size={20} className="text-purple-600" />
          </div>
          <div className="mt-3 text-sm font-black text-slate-900 truncate">
            {selectedSchool?.schoolName || 'غير متاحة'}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">كود الإسناد الرسمي</p>
        </div>
      </div>

      {/* Assigned Classes */}
      <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-black text-slate-900">فصولي المسندة وجدول الحصص</h2>
          <span className="text-xs text-slate-400">اضغط على أي فصل لبدء الحصة الذكية مباشرة</span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {(selectedSchool?.assignments || []).map((assignment) => (
            <div
              key={assignment.assignmentId}
              className="rounded-2xl border border-slate-100 bg-slate-50/50 p-5 hover:border-indigo-200 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-black text-slate-900 text-base">{assignment.className}</span>

                </div>
                <p className="mt-2 text-xs text-slate-500">
                  المادة: {assignment.subjectName || "غير محددة"}
                </p>
                <p className="mt-1 text-xs font-bold text-emerald-700">
                  {assignment.studentCount ?? 0} طالب
                </p>
                <p className="text-[11px] text-emerald-600/80 font-medium">
                  {assignment.studentCount ?? 0} طلاب مسجلين
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-200/60 flex items-center justify-between gap-2">
                {classroomEnabled && <Link
                  to={`/school-teacher-dashboard/classroom?schoolId=${encodeURIComponent(selectedSchool?.schoolId || '')}&assignmentId=${encodeURIComponent(assignment.assignmentId || '')}`}
                  className="flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-black text-white active:scale-95 transition-all"
                >
                  <Presentation size={14} /> بدء حصة ذكية لهذا الفصل
                </Link>}
                <button
                  type="button"
                  onClick={()=>onOpenReports(assignment.classId)}
                  className="text-xs font-bold text-slate-600 hover:text-indigo-600 transition-colors"
                >
                  تقارير الفصل ←
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Roster Preview */}
      <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs">
        <div className="mb-4">
          <h2 className="text-base font-black text-slate-900">قائمة طلاب فصولي المسندة</h2>
          <p className="mt-1 text-xs text-slate-500">اختر فصلًا من إسنادك المدرسي وابحث في قائمته النشطة، دون درجات.</p>
        </div>

        <ScopedRosterControls roster={roster} classLabel="الفصل في قائمة الطلاب" searchLabel="بحث عن طالب في الفصل"/>
        {roster.loading ? (
          <p role="status" className="text-sm text-slate-600">جارٍ تحميل طلاب الفصول…</p>
        ) : roster.error ? (
          <div role="alert" className="text-sm text-rose-700">
            تعذر تحميل طلاب الفصول. <button type="button" onClick={roster.retry} className="rounded-lg border px-3 py-2 font-bold">إعادة المحاولة</button>
          </div>
        ) : !roster.selectedClass ? (
          <p role="status" className="text-sm text-slate-600">اختر فصلًا مسندًا لعرض طلابه.</p>
        ) : roster.tooLong ? null : roster.students.length === 0 ? (
          <p role="status" className="text-sm text-slate-600">{roster.query.trim()?'لا توجد نتائج مطابقة في هذا الفصل.':'لا يوجد طلاب نشطون في هذا الفصل حاليًا.'}</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {roster.students.map(st=>(
                <div key={st.id} className="rounded-2xl border border-slate-100 bg-slate-50/60 p-3.5 flex items-center justify-between">
                  <div>
                    <h4 className="font-black text-xs text-slate-900">{st.name}</h4>
                    <p className="text-[10px] text-slate-500 mt-0.5">{st.className}</p>
                  </div>
                  <span className="text-[10px] text-emerald-600 font-bold">نشط</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
