import { ShieldAlert, UserCheck, X } from 'lucide-react';
import { SchoolCreateDialog } from '../../components/SchoolCreateDialog';
import { useSchoolsAdmin } from './SchoolsAdminContext';
import { useAuth } from '../../../auth/state/AuthProvider';

export function SchoolsAdminModals() {
  const { selectedSchool, classes, selectedClassId, isAssignDirectorOpen, setIsAssignDirectorOpen, candidateDirectors, selectedDirectorUserId, setSelectedDirectorUserId, directorAssigning, directorAssignNotice, directorAssignError, isWizardOpen, setIsWizardOpen, isRenameOpen, setIsRenameOpen, renameValue, setRenameValue, isDeleteConfirmOpen, setIsDeleteConfirmOpen, deletePending, isAddClassOpen, setIsAddClassOpen, newClassName, setNewClassName, isAddStudentOpen, setIsAddStudentOpen, newStudentForm, setNewStudentForm, handleAssignDirector, openCreatedSchool, handleRenameSchool, handleDeleteSchool, handleCreateClass, handleAddStudent, studentAddBusy, classCreateBusy } = useSchoolsAdmin();
  const { user, getCsrfToken } = useAuth();

  return (
    <>
    <SchoolCreateDialog
            key={user?.id}
            actorId={user?.id ?? ''}
            open={isWizardOpen}
            getCsrfToken={getCsrfToken}
            onClose={() => setIsWizardOpen(false)}
            onCreated={school => void openCreatedSchool(school)}
          />

    {isRenameOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
                <h3 className="text-base font-black text-gray-900 mb-3">تعديل اسم المدرسة</h3>
                <input
                  type="text"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                />
                <div className="flex justify-end gap-2 mt-4">
                  <button
                    type="button"
                    onClick={() => setIsRenameOpen(false)}
                    className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-600"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRenameSchool()}
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700"
                  >
                    حفظ التعديل
                  </button>
                </div>
              </div>
            </div>
          )}

    {isDeleteConfirmOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
                <div className="flex items-center gap-3 text-rose-600 mb-2">
                  <ShieldAlert size={22} />
                  <h3 className="text-base font-black text-gray-900">تأكيد أرشفة المدرسة</h3>
                </div>
                <p className="text-xs font-bold text-gray-500 leading-5">
                  هل أنت متأكد من أرشفة المدرسة «{selectedSchool?.name}»؟ سيتم إلغاء روابط الحسابات والفصول والإسنادات المدرسية مع الحفاظ على السجلات. إعادة فتح المدرسة لاحقاً لا تعيد الروابط الملغاة تلقائياً.
                </p>
                <div className="flex justify-end gap-2 mt-5">
                  <button
                    type="button"
                    onClick={() => setIsDeleteConfirmOpen(false)}
                    className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-600"
                  >
                    تراجع
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSchool()}
                    disabled={deletePending}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
                  >
                    {deletePending ? 'جاري الأرشفة...' : 'تأكيد الأرشفة'}
                  </button>
                </div>
              </div>
            </div>
          )}

    {isAddClassOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
                <h3 className="text-base font-black text-gray-900 mb-3">إضافة فصل دراسي جديد</h3>
                <form onSubmit={handleCreateClass} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 mb-1">اسم الفصل</label>
                    <input
                      type="text"
                      required
                      value={newClassName}
                      onChange={(e) => setNewClassName(e.target.value)}
                      placeholder="مثال: أول ثانوي / أ"
                      className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      disabled={classCreateBusy}
                      onClick={() => setIsAddClassOpen(false)}
                      className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-600"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit" disabled={classCreateBusy}
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {classCreateBusy?'جارٍ الإضافة...':'إضافة الفصل'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

    {isAddStudentOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl">
                <h3 className="text-base font-black text-gray-900 mb-3">إضافة طالب إلى الفصل</h3>
                <form onSubmit={handleAddStudent} className="space-y-3">
                  <div>
                    <label htmlFor="admin-new-student-name" className="block text-xs font-bold text-gray-600 mb-1">اسم الطالب الرباعي</label>
                    <input
                      type="text"
                      required
                      id="admin-new-student-name"
                      value={newStudentForm.name}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, name: e.target.value })}
                      placeholder="مثال: خالد فهد السالم"
                      className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-new-student-email" className="block text-xs font-bold text-gray-600 mb-1">البريد الإلكتروني</label>
                    <input
                      type="email"
                      required
                      id="admin-new-student-email"
                      value={newStudentForm.email}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, email: e.target.value })}
                      placeholder="student@school.edu.sa"
                      className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-new-student-password" className="block text-xs font-bold text-gray-600 mb-1">كلمة مرور الطالب</label>
                    <input id="admin-new-student-password" type="password" autoComplete="new-password" required minLength={8} maxLength={160} pattern="(?=.*[A-Za-z])(?=.*[0-9]).{8,160}" value={newStudentForm.password} onChange={e=>setNewStudentForm({...newStudentForm,password:e.target.value})} className="w-full rounded-xl border border-gray-200 p-2.5 text-xs" />
                    <p className="text-xs text-gray-500">ثمانية أحرف على الأقل، مع حروف إنجليزية وأرقام. سلّمها للطالب بطريقة آمنة.</p>
                  </div>
                  <div>
                    <label htmlFor="admin-new-student-class" className="block text-xs font-bold text-gray-600 mb-1">الفصل المستهدف</label>
                    <select id="admin-new-student-class" required
                      value={newStudentForm.classId || selectedClassId}
                      onChange={(e) => setNewStudentForm({ ...newStudentForm, classId: e.target.value })}
                      className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">اختر الفصل</option>
                      {classes.filter(c=>c.status==='active').map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      disabled={studentAddBusy}
                      onClick={() => { setIsAddStudentOpen(false); setNewStudentForm({name:"",email:"",password:"",classId:""}); }}
                      className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-600"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit" disabled={studentAddBusy}
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {studentAddBusy ? 'جارٍ التسجيل...' : 'تسجيل الطالب'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

    {isAssignDirectorOpen && selectedSchool && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
              <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={() => setIsAssignDirectorOpen(false)} />
              <div className="relative w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8 space-y-5">
                <div className="flex items-center justify-between border-b pb-3">
                  <div className="flex items-center gap-2">
                    <UserCheck className="text-indigo-600" size={20} />
                    <h2 className="text-lg font-black text-slate-900">تعيين مدير لمدرسة «{selectedSchool.name}»</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsAssignDirectorOpen(false)}
                    className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                  >
                    <X size={18} />
                  </button>
                </div>

                {directorAssignNotice && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-800" data-testid="director-assign-success">
                    {directorAssignNotice}
                  </div>
                )}

                {directorAssignError && (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800" data-testid="director-assign-error">
                    {directorAssignError}
                  </div>
                )}

                <form onSubmit={handleAssignDirector} className="space-y-4">
                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">
                      اختر مدير المدرسة من قائمة المدراء المسجلين
                    </label>
                    <select
                      value={selectedDirectorUserId}
                      onChange={(e) => setSelectedDirectorUserId(e.target.value)}
                      className="w-full rounded-xl border border-gray-200 bg-white p-2.5 text-xs font-bold"
                      data-testid="assign-director-select"
                    >
                      <option value="">-- اختر مدير المدرسة --</option>
                      {candidateDirectors.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.email})
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[11px] font-bold text-slate-400">
                      أو يمكنك كتابة المعرف (UUID) يدوياً في الحقل أدناه إذا كان الحساب غير مدرج في القائمة المختصرة:
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-700 mb-1">
                      المعرف التعريفي لمدير المدرسة (User ID)
                    </label>
                    <input
                      type="text"
                      value={selectedDirectorUserId}
                      onChange={(e) => setSelectedDirectorUserId(e.target.value)}
                      placeholder="مثال: e1f49618-b219-4b68-b74e-0a06840742ea"
                      className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-mono font-bold"
                      data-testid="assign-director-input"
                    />
                  </div>

                  <div className="rounded-2xl border border-blue-100 bg-blue-50/50 p-3 text-xs text-blue-900 space-y-1">
                    <div className="font-black">معلومات الصلاحيات المفوضة:</div>
                    <p className="text-[11px] font-bold text-slate-600 leading-5">
                      سيتم تفعيل عضوية المدير بحالة <code>active</code> ومنحه الصلاحيات الكاملة لإدارة المدرسة والفصول والطلاب وتكليف المعلمين وإنشاء الاختبارات المدرسية.
                    </p>
                  </div>

                  <div className="pt-2 flex items-center justify-end gap-2 border-t">
                    <button
                      type="button"
                      onClick={() => setIsAssignDirectorOpen(false)}
                      className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="submit"
                      disabled={directorAssigning || !selectedDirectorUserId.trim()}
                      className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
                      data-testid="submit-assign-director-btn"
                    >
                      {directorAssigning ? 'جاري تعيين المدير...' : 'تأكيد التعيين والتفعيل'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
    </>
  );
}
