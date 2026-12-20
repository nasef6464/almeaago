import { useAuthForm, type AuthFormProps } from './useAuthForm';
import { Loader2, MessageCircle, X } from 'lucide-react';
import { Link } from 'react-router-dom';

import { AuthErrorBanner } from './AuthErrorBanner';
import { GoogleButton } from './GoogleButton';
import { PasswordField } from './PasswordField';
import { SmartLoginInput } from './SmartLoginInput';

export function AuthModal({ open, initialSignUp = false, onClose }: AuthFormProps) {
  const {
    isSignUp,
    authError,
    setAuthError,
    submitting,
    smartInput,
    setSmartInput,
    smartPassword,
    setSmartPassword,
    showSmartPassword,
    setShowSmartPassword,
    otpSent,
    setOtpSent,
    otpCode,
    setOtpCode,
    otpExpiresIn,
    setOtpExpiresIn,
    signupName,
    setSignupName,
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    showPassword,
    setShowPassword,
    showConfirmPassword,
    setShowConfirmPassword,
    inputType,
    close,
    submitLogin,
    submitSignup,
    toggleMode,
    startGoogle,
    sendWhatsAppOTP,
    submitWhatsAppOTP,
  } = useAuthForm({ open, initialSignUp, onClose });

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="animate-fade-in w-full max-w-md overflow-hidden rounded-3xl border border-slate-100 bg-white shadow-2xl transition-all dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 pb-4 pt-6 dark:border-gray-800">
          <div>
            <h2 id="auth-modal-title" className="text-xl font-black text-gray-900 dark:text-white">
              {isSignUp ? 'إنشاء حساب جديد' : 'تسجيل الدخول'}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-gray-400 dark:text-gray-400">
              {isSignUp
                ? 'انضم إلى منصة المئة وابدأ رحلة تميزك اليوم'
                : 'مرحباً بعودتك! اختر الطريقة الأنسب لك'}
            </p>
          </div>
          <button
            id="login-modal-close"
            type="button"
            onClick={close}
            className="rounded-full p-2 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-slate-800"
            aria-label="إغلاق النافذة"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-4 p-6">
          <AuthErrorBanner message={authError} />

          <GoogleButton signUp={isSignUp} onClick={startGoogle} />

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-gray-200 dark:bg-gray-700" />
            <span className="text-xs font-medium text-gray-400">
              {isSignUp ? 'أو أنشئ حسابك بالبريد الإلكتروني' : 'أو بالبيانات المسجلة'}
            </span>
            <div className="h-px flex-1 bg-gray-200 dark:bg-gray-700" />
          </div>

          {!isSignUp ? (
            <form id="smart-login-form" onSubmit={submitLogin} className="space-y-3.5">
              <SmartLoginInput
                value={smartInput}
                onChange={(value) => {
                  setSmartInput(value);
                  setAuthError('');
                  setOtpSent(false);
                  setOtpCode('');
                  setOtpExpiresIn(0);
                }}
              />

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-sm font-bold text-gray-700 dark:text-gray-300">
                    كلمة المرور
                  </label>
                  <Link
                    to="/forgot-password"
                    onClick={close}
                    className="text-xs font-bold text-emerald-600 hover:underline dark:text-emerald-400"
                  >
                    نسيت كلمة المرور؟
                  </Link>
                </div>
                <PasswordField
                  id="smart-login-password"
                  label=""
                  value={smartPassword}
                  onChange={setSmartPassword}
                  shown={showSmartPassword}
                  onToggle={() => setShowSmartPassword((value) => !value)}
                  autoComplete="current-password"
                />
              </div>

              <button
                id="smart-login-submit"
                type="submit"
                disabled={
                  submitting ||
                  smartInput.trim().length < 4 ||
                  !smartPassword.trim()
                }
                className="w-full rounded-xl bg-emerald-500 py-3 text-base font-black text-white shadow-sm transition-all hover:bg-emerald-600 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 size={17} className="animate-spin" />
                    جارٍ تسجيل الدخول...
                  </span>
                ) : (
                  'تسجيل الدخول'
                )}
              </button>

              {inputType === 'phone' && smartInput.trim().length > 3 ? (
                <div className="space-y-2 border-t border-gray-100 pt-3 dark:border-gray-800">
                  <p className="text-center text-xs font-medium text-gray-400">
                    أو الدخول السريع عبر رمز واتساب
                  </p>

                  {!otpSent ? (
                    <button
                      id="smart-otp-send-btn"
                      type="button"
                      disabled={submitting}
                      onClick={() => void sendWhatsAppOTP()}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] py-2.5 text-sm font-bold text-white shadow-sm transition-all hover:bg-[#1ebe5d] disabled:opacity-50"
                    >
                      {submitting ? (
                        <Loader2 size={16} className="animate-spin" />
                      ) : (
                        <MessageCircle size={18} />
                      )}
                      إرسال رمز التحقق على واتساب
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <input
                        id="smart-otp-code"
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={6}
                        value={otpCode}
                        onChange={(event) => setOtpCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                        className="w-full rounded-xl border-2 border-[#25D366] bg-white px-4 py-3 text-center text-2xl font-mono tracking-widest outline-none transition focus:border-[#1ebe5d] focus:ring-0 dark:bg-slate-800 dark:text-white"
                        dir="ltr"
                        placeholder="• • • • • •"
                        autoFocus
                      />
                      <p className="text-center text-xs font-medium text-[#25D366]">
                        ✓ تم إرسال الرمز على واتساب بنجاح
                        {otpExpiresIn > 0 ? ` — صالح ${Math.ceil(otpExpiresIn / 60)} دقائق` : ''}
                      </p>
                      <button
                        id="smart-otp-verify-btn"
                        type="button"
                        disabled={submitting || otpCode.length !== 6}
                        onClick={() => void submitWhatsAppOTP()}
                        className="w-full rounded-xl bg-[#25D366] py-2.5 text-sm font-bold text-white shadow-sm transition-all hover:bg-[#1ebe5d] disabled:opacity-50"
                      >
                        {submitting ? (
                          <span className="flex items-center justify-center gap-2">
                            <Loader2 size={16} className="animate-spin" />
                            جارٍ التحقق...
                          </span>
                        ) : (
                          'تحقق ودخول'
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setOtpSent(false);
                          setOtpCode('');
                          setOtpExpiresIn(0);
                        }}
                        className="w-full py-1 text-xs font-medium text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                      >
                        إعادة إرسال الرمز
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </form>
          ) : (
            <form id="signup-form" onSubmit={submitSignup} className="space-y-3.5">
              <div>
                <label className="mb-1 block text-sm font-bold text-gray-700 dark:text-gray-300">
                  الاسم الكامل <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  aria-label="Name"
                  required
                  value={signupName}
                  onChange={(event) => setSignupName(event.target.value)}
                  className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 outline-none transition-colors focus:border-emerald-400 dark:border-gray-700 dark:bg-slate-800 dark:text-white"
                  placeholder="الاسم الثلاثي للطالب"
                  autoFocus
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-bold text-gray-700 dark:text-gray-300">
                  البريد الإلكتروني <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  aria-label="Email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-xl border-2 border-gray-200 px-4 py-2.5 text-left outline-none transition-colors focus:border-emerald-400 dark:border-gray-700 dark:bg-slate-800 dark:text-white"
                  dir="ltr"
                  placeholder="user@example.com"
                />
              </div>

              <div>
                <PasswordField
                  label="كلمة المرور *"
                  value={password}
                  onChange={setPassword}
                  shown={showPassword}
                  onToggle={() => setShowPassword((value) => !value)}
                  placeholder="8 أحرف على الأقل"
                  autoComplete="new-password"
                />
                <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 font-medium transition-colors ${
                      password.length >= 8
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-gray-400 dark:text-gray-500'
                    }`}
                  >
                    {password.length >= 8 ? '✓' : '○'} 8 أحرف فأكثر
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 font-medium transition-colors ${
                      /[A-Za-z]/.test(password) && /\d/.test(password)
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-gray-400 dark:text-gray-500'
                    }`}
                  >
                    {/[A-Za-z]/.test(password) && /\d/.test(password) ? '✓' : '○'} حروف وأرقام
                  </span>
                </div>
              </div>

              <div>
                <PasswordField
                  label="تأكيد كلمة المرور *"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  shown={showConfirmPassword}
                  onToggle={() => setShowConfirmPassword((value) => !value)}
                  placeholder="أعد كتابة كلمة المرور"
                  autoComplete="new-password"
                  inputClassName={
                    confirmPassword && password !== confirmPassword
                      ? '!border-red-300 focus:!border-red-400'
                      : confirmPassword && password === confirmPassword
                        ? '!border-emerald-300 focus:!border-emerald-400'
                        : ''
                  }
                />
                {confirmPassword && password !== confirmPassword ? (
                  <p className="mt-1 text-xs font-medium text-red-500">
                    كلمتا المرور غير متطابقتين
                  </p>
                ) : null}
              </div>

              <p className="text-center text-[11px] leading-relaxed text-gray-400 dark:text-gray-400">
                بإنشائك للحساب فإنك توافق على{' '}
                <Link
                  to="/terms"
                  onClick={close}
                  className="text-emerald-600 underline underline-offset-2 dark:text-emerald-400"
                >
                  شروط الاستخدام
                </Link>{' '}
                و{' '}
                <Link
                  to="/privacy"
                  onClick={close}
                  className="text-emerald-600 underline underline-offset-2 dark:text-emerald-400"
                >
                  سياسة الخصوصية
                </Link>
              </p>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-emerald-500 py-3 text-base font-black text-white shadow-sm transition-all hover:bg-emerald-600 active:scale-[0.99] disabled:opacity-60"
              >
                {submitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 size={17} className="animate-spin" />
                    جارٍ إنشاء الحساب...
                  </span>
                ) : (
                  'إنشاء حساب جديد'
                )}
              </button>
            </form>
          )}

          <div className="border-t border-gray-100 pt-3 text-center dark:border-gray-800">
            <button
              id="toggle-signup-login"
              type="button"
              onClick={toggleMode}
              className="text-sm font-medium text-gray-600 transition-colors hover:text-emerald-600 dark:text-gray-300 dark:hover:text-emerald-400"
            >
              {isSignUp ? (
                <span>
                  لديك حساب بالفعل؟{' '}
                  <span className="font-bold text-emerald-600 underline underline-offset-2 dark:text-emerald-400">
                    تسجيل الدخول
                  </span>
                </span>
              ) : (
                <span>
                  ليس لديك حساب في المنصة؟{' '}
                  <span className="font-bold text-emerald-600 underline underline-offset-2 dark:text-emerald-400">
                    إنشاء حساب جديد
                  </span>
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
