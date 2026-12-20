import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../state/AuthProvider';

export function ProfilePasswordCard() {
  const { changePassword } = useAuth();
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage('');
    setPasswordError('');

    if (!currentPassword) {
      setPasswordError('أدخل كلمة المرور الحالية.');
      return;
    }
    if (!newPassword || newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setPasswordError('يجب أن تحتوي كلمة المرور على 8 خانات على الأقل وحرف إنجليزي ورقم.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('كلمة المرور الجديدة غير متطابقة.');
      return;
    }

    setIsChangingPassword(true);
    try {
      const result = await changePassword(currentPassword, newPassword);
      setPasswordMessage(result.message || '✅ تم تحديث كلمة المرور بنجاح.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setTimeout(() => {
        setPasswordMessage('');
        setIsPasswordOpen(false);
      }, 2500);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'تعذر تحديث كلمة المرور.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <section className="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-6 sm:p-8">
      <button
        type="button"
        onClick={() => setIsPasswordOpen((v) => !v)}
        className="w-full flex items-center justify-between text-slate-900 font-black text-base hover:text-indigo-600 transition"
      >
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center font-black">
            🔑
          </div>
          <span>تغيير كلمة المرور</span>
        </div>
        {isPasswordOpen ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
      </button>

      {isPasswordOpen && (
        <form onSubmit={handlePasswordSubmit} className="mt-6 pt-6 border-t border-slate-100 space-y-5 animate-fade-in">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-black text-slate-700 mb-2">كلمة المرور الحالية</label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 text-sm font-bold focus:bg-white focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 outline-none transition"
              />
            </div>

            <div>
              <label className="block text-xs font-black text-slate-700 mb-2">كلمة المرور الجديدة</label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                placeholder="8 خانات على الأقل"
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 text-sm font-bold focus:bg-white focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 outline-none transition"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-black text-slate-700 mb-2">تأكيد كلمة المرور الجديدة</label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-2xl border border-slate-200 bg-slate-50/50 text-slate-900 text-sm font-bold focus:bg-white focus:border-indigo-600 focus:ring-4 focus:ring-indigo-100 outline-none transition"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="text-xs font-black text-indigo-600 hover:underline flex items-center gap-1"
            >
              {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
              {showPassword ? 'إخفاء كلمات المرور' : 'إظهار كلمات المرور'}
            </button>
          </div>

          {passwordError && (
            <div role="alert" className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-black">
              {passwordError}
            </div>
          )}

          {passwordMessage && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-black">
              {passwordMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={isChangingPassword}
            className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-black text-xs transition disabled:opacity-50"
          >
            {isChangingPassword ? 'جاري التحديث...' : 'تحديث كلمة المرور'}
          </button>
        </form>
      )}
    </section>
  );
}
