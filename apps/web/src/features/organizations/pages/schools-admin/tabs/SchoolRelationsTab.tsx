import { useState } from 'react';
import { UserCheck } from 'lucide-react';
import { useSchoolsAdmin } from '../SchoolsAdminContext';
import { SchoolSupervisorPlacement } from './SchoolSupervisorPlacement';
import { useSchoolRelationsDirectory } from './useSchoolRelationsDirectory';
import { SchoolTeacherDialogs } from './SchoolTeacherDialogs';
import type { DirectorAssignment,DirectorTeacher } from '../../../api/organizations-client';

export function SchoolRelationsTab() {
  const { selectedSchool, activeSchoolIdRef, loadSchoolWorkspace, classes, directorsList, openAssignDirectorModal } = useSchoolsAdmin();
  const {teachers,assignments,assignmentTotal,assignmentPage,setAssignmentPage,teacherPage,setTeacherPage,subjectNames,staffLoading,assignmentLoading,error,assignmentError,refresh}=useSchoolRelationsDirectory(selectedSchool?.id||"");
  const [management,setManagement]=useState<{mode:'link'|'assign'|'revoke'|'unlink';assignment?:DirectorAssignment;teacher?:DirectorTeacher}|null>(null);
  function saved(){
    setManagement(null);
    if(selectedSchool&&activeSchoolIdRef.current===selectedSchool.id)void loadSchoolWorkspace(selectedSchool);
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
        <h2 className="text-lg font-black text-gray-900">المجتمع المدرسي والعلاقات الأكاديمية</h2>
        <p className="text-xs font-bold text-gray-500">
          ربط المعلمين بالفصول الدراسية ومتابعة إسناد الحصص والمهام.
        </p>

        {/* School Director Leadership */}
        <div className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-indigo-900 font-black text-sm">
              <UserCheck size={18} />
              <span>القيادة الإدارية ومدير المدرسة</span>
            </div>
            <button
              type="button"
              onClick={openAssignDirectorModal}
              className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-black text-white hover:bg-indigo-700 transition cursor-pointer"
              data-testid="relations-assign-director-btn"
            >
              {directorsList.length > 0 ? 'تعديل / تغيير المدير' : 'إسناد مدير المدرسة'}
            </button>
          </div>
          {directorsList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-amber-200 bg-amber-50/50 p-4 text-xs font-bold text-amber-800">
              لم يتم تعيين مدير معتمد لهذه المدرسة بعد. اضغط على الزر أعلاه لاختيار وتفويض مدير المدرسة.
            </div>
          ) : (
            <div className="divide-y divide-gray-100 bg-white rounded-xl border border-gray-100 p-3">
              {directorsList.map((dir, idx) => (
                <div key={dir.membership?.id || idx} className="flex flex-col sm:flex-row sm:items-center justify-between py-2 gap-2">
                  <div>
                    <div className="font-black text-xs text-gray-900">{dir.user?.name || 'مدير المدرسة'}</div>
                    <div className="text-[11px] font-mono text-gray-500">{dir.user?.email}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700 border border-emerald-100">
                      {dir.membership?.status === 'active' ? 'مدير معتمد نشط' : dir.membership?.status}
                    </span>
                    <span className="text-[10px] text-gray-400 font-mono">
                      {dir.membership?.permissions?.length || 0} صلاحيات مفوضة
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2"><h3 className="text-sm font-black text-gray-800">المعلمون المعتمدون بالمدرسة</h3><button type="button" onClick={()=>setManagement({mode:'link'})} className="min-h-10 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white">ربط معلم</button></div>
            {staffLoading ? <p role="status" className="text-xs">جارٍ تحميل المعلمين...</p> : error ? <p role="alert" className="text-xs text-rose-700">{error} <button type="button" className="underline" onClick={refresh}>إعادة المحاولة</button></p> : teachers.length === 0 ? (
              <p className="text-xs text-gray-400">لا يوجد معلمون مسجلون حالياً.</p>
            ) : (
              <div className="space-y-2">
                {teachers.slice((teacherPage-1)*25,teacherPage*25).map((t) => (
                  <div key={t.teacherId} className="flex items-center justify-between rounded-xl bg-white p-3 border border-gray-100">
                    <div>
                      <div className="font-black text-xs text-gray-800">{t.name}</div>
                      <div className="text-[10px] text-gray-400">{t.email}</div>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-700">
                      {t.isActive?'معتمد':'حساب موقوف'}
                    </span>
                    <button type="button" className="min-h-10 rounded-lg border border-rose-200 px-2 text-xs text-rose-700" onClick={()=>setManagement({mode:'unlink',teacher:t})}>فك ربط المعلم</button>
                  </div>
                ))}
              </div>
            )}
            {teachers.length>25&&<div className="flex justify-between text-xs"><button type="button" disabled={teacherPage===1} onClick={()=>setTeacherPage(teacherPage-1)}>السابق</button><span>{teacherPage}/{Math.ceil(teachers.length/25)}</span><button type="button" disabled={teacherPage*25>=teachers.length} onClick={()=>setTeacherPage(teacherPage+1)}>التالي</button></div>}
          </div>

          <div className="rounded-2xl border border-gray-100 bg-gray-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2"><h3 className="text-sm font-black text-gray-800">إسناد المواد والفصول</h3><button type="button" onClick={()=>setManagement({mode:'assign'})} className="min-h-10 rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white">إسناد مادة وفصل</button></div>
            <p className="text-xs font-bold text-gray-500 mb-3">
              إسنادات المعلمين المسجلة للمدرسة في قاعدة البيانات ({assignmentTotal}).
            </p>
            {assignmentLoading ? <p role="status" className="text-xs">جارٍ تحميل الإسنادات...</p> : assignmentError ? <p role="alert" className="text-xs text-rose-700">{assignmentError} <button type="button" className="underline" onClick={refresh}>إعادة المحاولة</button></p> : assignments.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 bg-white p-4 text-center text-xs font-bold text-gray-400">
                لا توجد إسنادات فصول مسجلة حاليًا.
              </div>
            ) : (
              <div className="space-y-2">
                {assignments.map((asg, idx) => {
                  const teacherName = teachers.find((t) => t.teacherId === asg.teacherId)?.name || "معلم غير مرتبط حاليًا";
                  const className = classes.find((c) => c.id === asg.classId)?.name || "فصل غير متاح";
                  return (
                    <div key={asg.assignmentId || idx} className="flex items-center justify-between rounded-xl bg-white p-3 border border-gray-100">
                      <div>
                        <div className="font-black text-xs text-gray-800">{teacherName}</div>
                        <div className="text-[10px] text-gray-500">{className}</div>
                        <div className="text-[10px] text-gray-600">{subjectNames[asg.subjectId]||"مادة غير متاحة"}</div>
                      </div>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-black text-indigo-700">
                        {asg.status === 'active' ? 'نشط' : 'ملغى'}
                      </span>
                      {asg.status==='active' && <button type="button" className="min-h-10 rounded-lg border border-rose-200 px-2 text-xs text-rose-700" onClick={()=>setManagement({mode:'revoke',assignment:asg})}>إلغاء الإسناد</button>}
                    </div>
                  );
                })}
              </div>
            )}
            {assignmentTotal>25&&<div className="flex justify-between text-xs"><button type="button" disabled={assignmentPage===1||assignmentLoading} onClick={()=>setAssignmentPage(assignmentPage-1)}>السابق</button><span>{assignmentPage}/{Math.ceil(assignmentTotal/25)}</span><button type="button" disabled={assignmentPage*25>=assignmentTotal||assignmentLoading} onClick={()=>setAssignmentPage(assignmentPage+1)}>التالي</button></div>}
          </div>
        </div>
      </div>
      {selectedSchool&&<SchoolSupervisorPlacement key={selectedSchool.id} schoolId={selectedSchool.id} classes={classes}/>}
      {management&&selectedSchool&&<SchoolTeacherDialogs schoolId={selectedSchool.id} classes={classes} teachers={teachers} mode={management.mode} assignment={management.assignment} teacher={management.teacher} onClose={()=>setManagement(null)} onSaved={saved}/>}
    </div>
  );
}
