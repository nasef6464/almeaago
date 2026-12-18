import React from 'react';
import { X } from 'lucide-react';
import type { TaxonomyCore } from '../../content/api/content-types';
import type { SchoolSummary } from '../../organizations/api/organizations-client';
import type { UserRole } from '../api/auth-types';
import type { CreateUserFormState } from '../pages/useUsersAdmin';
import { TRAINER_PERMISSION_ITEMS } from '../pages/usersAdminConstants';

interface CreateUserModalProps {
  open: boolean;
  createForm: CreateUserFormState;
  setCreateForm: (form: CreateUserFormState) => void;
  createError: string;
  isSubmitting: boolean;
  schools: SchoolSummary[];
  taxonomy: TaxonomyCore;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export function CreateUserModal({
  open,
  createForm,
  setCreateForm,
  createError,
  isSubmitting,
  schools,
  taxonomy,
  onClose,
  onSubmit,
}: CreateUserModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-8 space-y-5">
        <div className="flex items-center justify-between border-b pb-3">
          <h2 className="text-lg font-black text-slate-900">إضافة مستخدم جديد</h2>
          <button type="button" onClick={onClose} className="rounded-full p-1 text-slate-400 hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={onSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">الاسم الكامل *</label>
            <input
              required
              type="text"
              value={createForm.name}
              onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
              className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold"
              placeholder="محمد أحمد..."
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">البريد الإلكتروني *</label>
              <input
                required
                type="email"
                value={createForm.email}
                onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold font-mono"
                placeholder="user@example.com"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">كلمة المرور *</label>
              <input
                required
                type="password"
                value={createForm.password}
                onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold font-mono"
                placeholder="لا تقل عن 6 أحرف"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-1">الدور الأساسي</label>
              <select
                value={createForm.role}
                onChange={(e) => setCreateForm({ ...createForm, role: e.target.value as UserRole })}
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
              <label className="block text-xs font-black text-slate-700 mb-1">رقم الجوال</label>
              <input
                type="tel"
                value={createForm.phone}
                onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                className="w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold font-mono"
                placeholder="05xxxxxxxx"
              />
            </div>
          </div>

          {createForm.role === 'school_admin' && (
            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-3.5 space-y-2">
              <div className="text-xs font-black text-indigo-900">المدرسة التابع لها مدير المدرسة</div>
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">اختر المدرسة المسندة</label>
                <select
                  value={createForm.schoolId}
                  onChange={(e) => setCreateForm({ ...createForm, schoolId: e.target.value })}
                  className="w-full rounded-xl border border-gray-200 bg-white p-2 text-xs font-bold"
                  data-testid="school-admin-school-select"
                >
                  <option value="">اختر المدرسة</option>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {createForm.role === 'teacher' && (
            <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-3.5 space-y-3">
              <div className="text-xs font-black text-indigo-900">نطاق عمل المعلم / المدرب</div>
              <div className="flex gap-4 text-xs font-bold">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="trainerType"
                    checked={createForm.trainerType === 'platform_trainer'}
                    onChange={() => setCreateForm({ ...createForm, trainerType: 'platform_trainer' })}
                  />
                  <span>مدرب منصة</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    name="trainerType"
                    checked={createForm.trainerType === 'school_teacher'}
                    onChange={() => setCreateForm({ ...createForm, trainerType: 'school_teacher' })}
                  />
                  <span>معلم مدرسة</span>
                </label>
              </div>
              {createForm.trainerType === 'school_teacher' && (
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">المدرسة التابع لها</label>
                  <select
                    value={createForm.schoolId}
                    onChange={(e) => setCreateForm({ ...createForm, schoolId: e.target.value })}
                    className="w-full rounded-xl border border-gray-200 bg-white p-2 text-xs font-bold"
                  >
                    <option value="">اختر المدرسة</option>
                    {schools.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              )}
              {createForm.trainerType === 'platform_trainer' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">المسارات المسندة</label>
                    <select
                      multiple
                      value={createForm.managedPathIds}
                      onChange={(e) =>
                        setCreateForm({
                          ...createForm,
                          managedPathIds: Array.from(e.target.selectedOptions, (o) => o.value),
                        })
                      }
                      className="w-full rounded-xl border border-gray-200 bg-white p-2 text-xs font-bold h-24"
                    >
                      {(taxonomy?.paths || []).map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">صلاحيات المدرب التفصيلية</label>
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-gray-200 bg-white p-2.5">
                      {TRAINER_PERMISSION_ITEMS.map((item) => (
                        <label key={item.key} className="flex items-center gap-2 text-xs font-bold text-slate-700">
                          <input
                            type="checkbox"
                            checked={Boolean(createForm.permissions[item.key])}
                            onChange={(e) =>
                              setCreateForm({
                                ...createForm,
                                permissions: { ...createForm.permissions, [item.key]: e.target.checked },
                              })
                            }
                            className="h-3.5 w-3.5 rounded border-gray-300 text-indigo-600"
                          />
                          <span>{item.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {createError ? (
            <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
              {createError}
            </div>
          ) : null}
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
              disabled={isSubmitting}
              className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {isSubmitting ? 'جاري الحفظ...' : 'إنشاء المستخدم'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
