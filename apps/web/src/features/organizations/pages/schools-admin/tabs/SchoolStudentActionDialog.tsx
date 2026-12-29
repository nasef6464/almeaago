import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../../auth/state/AuthProvider';
import { organizationsClient, OrganizationsApiError, type DirectorStudent, type SchoolClass } from '../../../api/organizations-client';

export type StudentAction = 'edit' | 'move' | 'active';

export function SchoolStudentActionDialog({ schoolId, student, classes, action, onClose, onSaved }: {
  schoolId: string; student: DirectorStudent; classes: SchoolClass[]; action: StudentAction;
  onClose: () => void; onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [name, setName] = useState(student.name);
  const [phone, setPhone] = useState(student.phone);
  const [classId, setClassId] = useState(student.classId || '');
  const { getCsrfToken } = useAuth();
  const title = action === 'edit' ? 'تعديل بيانات الطالب' : action === 'move' ? 'نقل الطالب' : student.isActive ? 'إيقاف حساب الطالب' : 'إعادة تنشيط حساب الطالب';
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { if (element?.open) element.close(); };
  }, []);
  async function save() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      if (action === 'edit') await organizationsClient.updateSchoolStudent(schoolId, student.studentId, {name:name.trim(),phone:phone.trim()}, csrf);
      else if (action === 'move') await organizationsClient.moveSchoolStudent(schoolId, student.studentId, classId, csrf);
      else await organizationsClient.setSchoolStudentActive(schoolId, student.studentId, !student.isActive, csrf);
      onSaved();
    } catch (cause) {
      setError(cause instanceof OrganizationsApiError && cause.status===409 ? 'تعارض في بيانات الطالب أو أنه مرتبط حالياً بمدرسة أخرى. راجع حسابه قبل التعديل.' : 'تعذّر تنفيذ التغيير. تأكد من البيانات والصلاحيات ثم أعد المحاولة.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return <dialog ref={dialog} aria-label={title} dir="rtl" className="m-auto w-[min(94vw,440px)] max-h-[90dvh] overflow-y-auto rounded-2xl bg-white p-5 shadow-xl backdrop:bg-black/50" onCancel={e => { e.preventDefault(); if (!pending.current) onClose(); }}>
    <h3 className="mb-3 font-black text-lg">{title}</h3>
    <p className="mb-4 break-words text-sm text-gray-600">{student.name} ({student.email})</p>
    <form onSubmit={event => { event.preventDefault(); void save(); }} className="space-y-3">
      {action === 'edit' && <>
        <label className="block text-sm">اسم الطالب<input required minLength={2} maxLength={120} value={name} onChange={event=>setName(event.target.value)} className="mt-1 w-full rounded-lg border p-2" disabled={busy}/></label>
        <label className="block text-sm">رقم الجوال<input type="tel" maxLength={40} value={phone} onChange={event=>setPhone(event.target.value)} className="mt-1 w-full rounded-lg border p-2" disabled={busy}/></label>
      </>}
      {action === 'move' && <label className="block text-sm">الفصل المستهدف<select required value={classId} onChange={event=>setClassId(event.target.value)} className="mt-1 w-full rounded-lg border p-2" disabled={busy}>
        <option value="">اختر الفصل</option>
        {classes.filter(item=>item.status==='active').map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>}
      {action === 'active' && <p className="text-sm">{student.isActive ? 'سيُوقف تسجيل دخول الطالب إلى المنصة، ولن تُحذف درجاته أو سجلاته.' : 'سيُعاد السماح للطالب بتسجيل الدخول، مع الحفاظ على سجلاته.'}</p>}
      {error && <p role="alert" className="text-sm text-rose-700">{error}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" disabled={busy} onClick={onClose} className="min-h-10 rounded-lg border px-4">إلغاء</button>
        <button type="submit" disabled={busy || (action==='move' && (!classId || classId===student.classId))} className="min-h-10 rounded-lg bg-indigo-600 px-4 text-white disabled:opacity-50">{busy ? 'جارٍ الحفظ...' : action==='active' ? 'تأكيد' : 'حفظ'}</button>
      </div>
    </form>
  </dialog>;
}
