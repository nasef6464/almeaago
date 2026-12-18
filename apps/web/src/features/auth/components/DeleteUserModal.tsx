import { AlertTriangle } from 'lucide-react';
import type { AdminUser } from '../api/auth-types';

interface DeleteUserModalProps {
  deletingUser: AdminUser | null;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeleteUserModal({
  deletingUser,
  isSubmitting,
  onClose,
  onConfirm,
}: DeleteUserModalProps) {
  if (!deletingUser) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" dir="rtl">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
      <div className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600 mx-auto">
          <AlertTriangle size={24} />
        </div>
        <div className="text-center">
          <h3 className="text-lg font-black text-slate-900">تأكيد حذف الحساب</h3>
          <p className="mt-1 text-xs text-slate-500 font-bold leading-5">
            هل أنت متأكد من حذف حساب <span className="text-slate-900 font-black">«{deletingUser.name}»</span>؟ لا يمكن التراجع عن هذا الإجراء بعد تنفيذه.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className="rounded-xl bg-rose-600 px-5 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {isSubmitting ? 'جاري الحذف...' : 'نعم، حذف الحساب'}
          </button>
        </div>
      </div>
    </div>
  );
}
