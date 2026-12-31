import React from 'react';
import { X } from 'lucide-react';
import type { TaxonomyCore } from '../../content/api/content-types';
import type { SchoolSummary } from '../../organizations/api/organizations-client';
import type { AdminUser, UserRole } from '../api/auth-types';
import type { EditUserFormState } from '../pages/useUsersAdmin';
import { TrainerAccessFields } from './TrainerAccessFields';

interface EditUserModalProps {
  editingUser: AdminUser | null;
  editForm: EditUserFormState;
  setEditForm: (form: EditUserFormState) => void;
  isSubmitting: boolean;
  schools: SchoolSummary[];
  taxonomy: TaxonomyCore;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function EditUserModal({
  editingUser,
  editForm,
  setEditForm,
  isSubmitting,
  schools,
  taxonomy,
  onClose,
  onSubmit,
}: EditUserModalProps) {
  if (!editingUser) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl sm:p-8 space-y-5">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-lg font-black text-slate-900">تعديل بيانات {editingUser.name}</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1 text-slate-400 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">الاسم</label>
            <input
              type="text"
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">الدور</label>
              <select
                disabled={editForm.scopeState !== 'ready'}
                value={editForm.role}
                onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}
                className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold"
              >
                <option value="student">طالب</option>
                <option value="teacher">معلم / مدرب</option>
                <option value="parent">ولي أمر</option>
                <option value="school_admin">مدير مدرسة</option>
                <option value="supervisor">مشرف</option>
                <option value="admin">مدير المنصة</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">حالة الحساب</label>
              <select
                value={editForm.isActive ? 'active' : 'inactive'}
                onChange={(e) => setEditForm({ ...editForm, isActive: e.target.value === 'active' })}
                className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold"
              >
                <option value="active">نشط</option>
                <option value="inactive">متوقف</option>
              </select>
            </div>
          </div>

          {editForm.role === 'school_admin' && (
            <div className="space-y-3 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-4">
              <div>
                <label className="block text-xs font-black text-indigo-900 mb-1">المدرسة التابع لها مدير المدرسة</label>
                <select
                  value={editForm.schoolId}
                  onChange={(e) => setEditForm({ ...editForm, schoolId: e.target.value })}
                  className="w-full rounded-xl border border-gray-200 bg-white p-2 text-xs font-bold"
                >
                  <option value="">اختر المدرسة</option>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {editForm.role === 'teacher' && (
            <div className="space-y-3 rounded-2xl border bg-slate-50 p-4">
              <div>
                <label className="block text-xs font-black text-slate-700 mb-1">المدرسة المسندة (إن وجدت)</label>
                <select
                  value={editForm.schoolId}
                  onChange={(e) => setEditForm({ ...editForm, schoolId: e.target.value })}
                  className="w-full rounded-xl border border-gray-200 bg-white p-2 text-xs font-bold"
                >
                  <option value="">لا توجد مدرسة (مدرب منصة مستقل)</option>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              {editForm.scopeState === 'loading' ? <p role="status">جارٍ تحميل صلاحيات المدرب…</p>
                : editForm.scopeState === 'error' ? <p role="alert">تعذر تحميل صلاحيات المدرب. أغلق النافذة وأعد فتحها للمحاولة مجددًا.</p>
                : <TrainerAccessFields taxonomy={taxonomy} value={editForm} onChange={next => setEditForm({ ...editForm, ...next, scopeChanged: true })} />}
            </div>
          )}

          {editForm.saveError && <p role="alert" className="text-sm font-bold text-rose-700">{editForm.saveError}</p>}
          <div className="pt-2 flex items-center justify-end gap-2 border-t">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={isSubmitting || editForm.scopeState !== 'ready'}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {isSubmitting ? 'جاري الحفظ...' : 'حفظ التعديلات'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
