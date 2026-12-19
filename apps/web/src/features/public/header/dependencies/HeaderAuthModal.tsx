import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, X } from 'lucide-react';
import { afterHeaderLoginPath, useAuth } from '../authAdapter';
import type { DashboardPathResolver, HeaderUser } from './header-types';

const toAsciiDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString());

const detectInputType = (value: string): 'email' | 'phone' | 'nationalId' | 'unknown' => {
  const v = toAsciiDigits(value.trim());
  if (v.includes('@')) return 'email';
  const digits = v.replace(/\D/g, '');
  if (/^[12]\d{9}$/.test(digits)) return 'nationalId';
  if (digits.length >= 8) return 'phone';
  return 'unknown';
};

const isStrongPassword = (value: string) =>
  value.length >= 8 && /[A-Za-z]/.test(value) && /\d/.test(value);

interface HeaderAuthModalProps {
  open: boolean;
  isSignUp: boolean;
  setIsSignUp: React.Dispatch<React.SetStateAction<boolean>>;
  onClose: () => void;
  onAuthComplete: () => void;
  getDashboardPathForRole: DashboardPathResolver;
  forgotPasswordText: string;
  authFallbackErrorText: string;
}
/**
 * Login / Sign-up / Smart-login / WhatsApp OTP modal extracted from OriginalHeader.
 */
export function HeaderAuthModal({
  open,
  isSignUp,
  setIsSignUp,
  onClose,
  onAuthComplete,
  getDashboardPathForRole,
  forgotPasswordText,
  authFallbackErrorText,
}: HeaderAuthModalProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    signInWithGoogle,
    signInWithEmail,
    signInWithNationalId,
    signInWithPhone,
    startWhatsAppOTP,
    verifyWhatsAppOTP,
    signUpWithEmail,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [signupName, setSignupName] = useState('');
  const [smartInput, setSmartInput] = useState('');
  const [smartPassword, setSmartPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [smartLoginLoading, setSmartLoginLoading] = useState(false);

  if (!open) return null;

  const smartInputType = detectInputType(smartInput);
  const smartInputIsPhone = smartInputType === 'phone';

  const resetFields = () => {
    setAuthError('');
    setSmartInput('');
    setSmartPassword('');
    setSignupName('');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setOtpSent(false);
    setOtpCode('');
  };

  const handleClose = () => {
    resetFields();
    onClose();
  };

  const handleEmailAuth = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isAuthSubmitting) return;
    setAuthError('');
    setIsAuthSubmitting(true);

    if (isSignUp) {
      if (!signupName.trim() || signupName.trim().length < 2) {
        setAuthError('يرجى كتابة الاسم الكامل (حرفين على الأقل).');
        setIsAuthSubmitting(false);
        return;
      }
      if (!isStrongPassword(password)) {
        setAuthError('كلمة المرور يجب أن تكون 8 أحرف على الأقل وتحتوي على حرف ورقم.');
        setIsAuthSubmitting(false);
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('كلمتا المرور غير متطابقتين.');
        setIsAuthSubmitting(false);
        return;
      }
    }

    try {
      const normalizedEmail = email.trim().toLowerCase();
      const normalizedPassword = password.trim();
      const sessionUser = isSignUp
        ? await signUpWithEmail(normalizedEmail, normalizedPassword, signupName.trim())
        : await signInWithEmail(normalizedEmail, normalizedPassword);

      const nextPath = afterHeaderLoginPath(location, getDashboardPathForRole(sessionUser.role, sessionUser));
      resetFields();
      onAuthComplete();
      navigate(nextPath, { replace: true });
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : authFallbackErrorText);
    } finally {
      setIsAuthSubmitting(false);
    }
  };

  const handleSmartLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (smartLoginLoading) return;
    setAuthError('');
    setSmartLoginLoading(true);
    const v = smartInput.trim();
    const pw = smartPassword.trim();
    const asciiV = toAsciiDigits(v);
    const asciiPw = toAsciiDigits(pw);
    const digits = asciiV.replace(/\D/g, '');
    try {
      let sessionUser: HeaderUser | undefined;
      if (smartInputType === 'email') {
        sessionUser = await signInWithEmail(v.toLowerCase(), pw);
      } else if (smartInputType === 'nationalId') {
        sessionUser = await signInWithNationalId(digits, asciiPw);
      } else if (smartInputType === 'phone') {
        sessionUser = await signInWithPhone(digits || asciiV, asciiPw);
      } else {
        setAuthError('أدخل بريد إلكتروني أو رقم جوال أو رقم الهوية');
        setSmartLoginLoading(false);
        return;
      }
      if (sessionUser) {
        resetFields();
        onAuthComplete();
        navigate(afterHeaderLoginPath(location, getDashboardPathForRole(sessionUser.role, sessionUser)), { replace: true });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : authFallbackErrorText;

      if (/Too many login attempts|تم تجاوز عدد المحاولات/i.test(message)) {
        setAuthError('توقف الدخول مؤقتًا لحماية حسابك. انتظر 15 دقيقة، أو اضغط «نسيت كلمة المرور» لاستعادة الدخول.');
      } else if (/Too many authentication attempts/i.test(message)) {
        setAuthError('محاولات دخول كثيرة من هذه الشبكة. انتظر قليلًا، أو استخدم «نسيت كلمة المرور» إذا نسيتها.');
      } else if (/Invalid email or password|Invalid credentials|رقم الهوية أو كلمة المرور غير صحيحة|الجوال أو كلمة المرور/i.test(message)) {
        setAuthError('بيانات الدخول غير صحيحة. راجعها، وإذا نسيت كلمة المرور اضغط «نسيت كلمة المرور» بدل تكرار المحاولات.');
      } else {
        setAuthError(message);
      }
    } finally {
      setSmartLoginLoading(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={isSignUp ? 'إنشاء حساب جديد' : 'تسجيل الدخول'} className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-slate-100 dark:border-slate-800 animate-fade-in transition-all">
        {/* Header */}
        <div className="flex justify-between items-center px-6 pt-6 pb-4 border-b border-gray-100 dark:border-gray-800">
          <div>
            <h2 className="text-xl font-black text-gray-900 dark:text-white">
              {isSignUp ? 'إنشاء حساب جديد' : 'تسجيل الدخول'}
            </h2>
            <p className="text-xs text-gray-400 dark:text-gray-400 mt-0.5 font-medium">
              {isSignUp ? 'انضم إلى منصة المئة وابدأ رحلة تميزك اليوم' : 'مرحباً بعودتك! اختر الطريقة الأنسب لك'}
            </p>
          </div>
          <button
            id="login-modal-close"
            onClick={handleClose}
            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100 dark:hover:bg-slate-800 rounded-full transition-colors"
            aria-label="إغلاق النافذة"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {authError ? (
            <div id="login-error-banner" className="p-3 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-sm rounded-xl border border-red-100 dark:border-red-900/50 flex items-start gap-2">
              <span className="text-red-400 mt-0.5 shrink-0">⚠️</span>
              <span className="leading-snug">{authError}</span>
            </div>
          ) : null}

          <button
            id="login-google-btn"
            onClick={async () => {
              try {
                await signInWithGoogle();
                onAuthComplete();
              } catch (error) {
                setAuthError(error instanceof Error ? error.message : authFallbackErrorText);
              }
            }}
            className="w-full flex items-center justify-center gap-3 bg-white dark:bg-slate-800 border-2 border-gray-200 dark:border-gray-700 hover:border-blue-400 dark:hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-slate-700/50 text-gray-700 dark:text-gray-200 font-bold py-3 px-4 rounded-xl transition-all shadow-sm"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className="shrink-0">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
            </svg>
            <span>{isSignUp ? 'التسجيل السريع بحساب Google' : 'الدخول بحساب Google'}</span>
          </button>

          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
            <span className="text-xs text-gray-400 font-medium">
              {isSignUp ? 'أو أنشئ حسابك بالبريد الإلكتروني' : 'أو بالبيانات المسجلة'}
            </span>
            <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
          </div>

          {!isSignUp ? (
            <form id="smart-login-form" onSubmit={handleSmartLogin} className="space-y-3.5">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
                  البريد أو الجوال أو رقم الهوية
                </label>
                <div className="relative">
                  <input
                    id="smart-login-input"
                    type="text"
                    inputMode="email"
                    value={smartInput}
                    onChange={(e) => {
                      setSmartInput(e.target.value);
                      setAuthError('');
                      setOtpSent(false);
                      setOtpCode('');
                    }}
                    className="w-full pr-4 pl-24 py-3 border-2 border-gray-200 dark:border-gray-700 dark:bg-slate-800 dark:text-white rounded-xl focus:ring-0 focus:border-emerald-400 outline-none transition-colors"
                    dir="auto"
                    placeholder="user@example.com أو 05xxxxxxxx أو 10xxxxxxx"
                    autoComplete="username"
                    autoFocus
                  />
                  {smartInput.trim().length > 3 && (
                    <span
                      className={`absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold px-2 py-0.5 rounded-full select-none ${
                        smartInputType === 'email'
                          ? 'bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300'
                          : smartInputType === 'nationalId'
                          ? 'bg-purple-100 dark:bg-purple-900/50 text-purple-700 dark:text-purple-300'
                          : smartInputType === 'phone'
                          ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
                      }`}
                    >
                      {smartInputType === 'email'
                        ? '✉ إيميل'
                        : smartInputType === 'nationalId'
                        ? '🪪 هوية'
                        : smartInputType === 'phone'
                        ? '📱 جوال'
                        : '...'}
                    </span>
                  )}
                </div>
                {/^\d+$/.test(toAsciiDigits(smartInput.trim())) && (
                  <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                    {smartInputType === 'nationalId'
                      ? '✓ رقم هوية وطنية معتمد (10 أرقام تبدأ بـ 1 أو 2)'
                      : smartInputType === 'phone'
                      ? '✓ رقم جوال'
                      : 'الهوية الوطنية: 10 أرقام تبدأ بـ 1 أو 2 | الجوال: يبدأ بـ 05'}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-sm font-bold text-gray-700 dark:text-gray-300">كلمة المرور</label>
                  <Link
                    to="/forgot-password"
                    onClick={handleClose}
                    className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-bold"
                  >
                    {forgotPasswordText}
                  </Link>
                </div>
                <div className="relative">
                  <input
                    id="smart-login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={smartPassword}
                    onChange={(e) => setSmartPassword(e.target.value)}
                    className="w-full pr-4 pl-11 py-3 border-2 border-gray-200 dark:border-gray-700 dark:bg-slate-800 dark:text-white rounded-xl focus:ring-0 focus:border-emerald-400 outline-none text-left transition-colors"
                    dir="ltr"
                    placeholder="••••••••"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1 focus:outline-none"
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button
                id="smart-login-submit"
                type="submit"
                disabled={smartLoginLoading || smartInput.trim().length < 4 || !smartPassword.trim()}
                className="w-full bg-emerald-500 hover:bg-emerald-600 active:scale-[0.99] text-white font-black py-3 rounded-xl transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed text-base"
              >
                {smartLoginLoading && !otpSent ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    جارٍ تسجيل الدخول...
                  </span>
                ) : (
                  'تسجيل الدخول'
                )}
              </button>

              {smartInputIsPhone && smartInput.trim().length > 3 && (
                <div className="border-t border-gray-100 dark:border-gray-800 pt-3 space-y-2">
                  <p className="text-xs text-center text-gray-400 font-medium">أو الدخول السريع عبر رمز واتساب</p>

                  {!otpSent ? (
                    <button
                      id="smart-otp-send-btn"
                      type="button"
                      disabled={smartLoginLoading}
                      onClick={async () => {
                        setAuthError('');
                        setSmartLoginLoading(true);
                        try {
                          await startWhatsAppOTP(smartInput.trim());
                          setOtpSent(true);
                        } catch (err) {
                          setAuthError(err instanceof Error ? err.message : 'حدث خطأ في إرسال الرمز');
                        } finally {
                          setSmartLoginLoading(false);
                        }
                      }}
                      className="w-full flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold py-2.5 rounded-xl transition-all disabled:opacity-50 text-sm shadow-sm"
                    >
                      {smartLoginLoading ? (
                        <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                      ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                      )}
                      إرسال رمز التحقق على واتساب
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <input
                        id="smart-otp-code"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                        className="w-full px-4 py-3 border-2 border-[#25D366] rounded-xl focus:ring-0 focus:border-[#1ebe5d] outline-none text-center text-2xl font-mono tracking-widest bg-white dark:bg-slate-800 dark:text-white"
                        dir="ltr"
                        placeholder="• • • • • •"
                        autoFocus
                      />
                      <p className="text-xs text-[#25D366] text-center font-medium">✓ تم إرسال الرمز على واتساب بنجاح</p>
                      <button
                        id="smart-otp-verify-btn"
                        type="button"
                        disabled={smartLoginLoading || otpCode.length !== 6}
                        onClick={async () => {
                          setAuthError('');
                          setSmartLoginLoading(true);
                          try {
                            const sessionUser = await verifyWhatsAppOTP(smartInput.trim(), otpCode.trim());
                            resetFields();
                            onAuthComplete();
                            setSmartLoginLoading(false);
                            navigate(afterHeaderLoginPath(location, getDashboardPathForRole(sessionUser.role, sessionUser)), { replace: true });
                          } catch (err) {
                            setAuthError(err instanceof Error ? err.message : 'رمز التحقق غير صحيح');
                            setSmartLoginLoading(false);
                          }
                        }}
                        className="w-full bg-[#25D366] hover:bg-[#1ebe5d] text-white font-bold py-2.5 rounded-xl transition-all disabled:opacity-50 text-sm shadow-sm"
                      >
                        {smartLoginLoading ? (
                          <span className="flex items-center justify-center gap-2"><span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />جارٍ التحقق...</span>
                        ) : 'تحقق ودخول'}
                      </button>
                      <button
                        type="button"
                        onClick={() => { setOtpSent(false); setOtpCode(''); }}
                        className="w-full text-xs text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 py-1 font-medium"
                      >
                        إعادة إرسال الرمز
                      </button>
                    </div>
                  )}
                </div>
              )}
            </form>
          ) : (
            <form id="signup-form" onSubmit={handleEmailAuth} className="space-y-3.5">
              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
                  الاسم الكامل <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  aria-label="Name"
                  required
                  value={signupName}
                  onChange={(e) => setSignupName(e.target.value)}
                  className="w-full px-4 py-2.5 border-2 border-gray-200 dark:border-gray-700 dark:bg-slate-800 dark:text-white rounded-xl focus:border-emerald-400 outline-none transition-colors"
                  placeholder="الاسم الثلاثي للطالب"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
                  البريد الإلكتروني <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  aria-label="Email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-4 py-2.5 border-2 border-gray-200 dark:border-gray-700 dark:bg-slate-800 dark:text-white rounded-xl focus:border-emerald-400 outline-none text-left transition-colors"
                  dir="ltr"
                  placeholder="user@example.com"
                />
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
                  كلمة المرور <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    aria-label="Password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pr-4 pl-11 py-2.5 border-2 border-gray-200 dark:border-gray-700 dark:bg-slate-800 dark:text-white rounded-xl focus:border-emerald-400 outline-none text-left transition-colors"
                    dir="ltr"
                    placeholder="8 أحرف على الأقل"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1 focus:outline-none"
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>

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
                <label className="block text-sm font-bold text-gray-700 dark:text-gray-300 mb-1">
                  تأكيد كلمة المرور <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    aria-label="Confirm Password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className={`w-full pr-4 pl-11 py-2.5 border-2 rounded-xl focus:outline-none text-left transition-colors dark:bg-slate-800 dark:text-white ${
                      confirmPassword && password !== confirmPassword
                        ? 'border-red-300 focus:border-red-400'
                        : confirmPassword && password === confirmPassword
                        ? 'border-emerald-300 focus:border-emerald-400'
                        : 'border-gray-200 dark:border-gray-700 focus:border-emerald-400'
                    }`}
                    dir="ltr"
                    placeholder="أعد كتابة كلمة المرور"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 p-1 focus:outline-none"
                    aria-label={showConfirmPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {confirmPassword && password !== confirmPassword && (
                  <p className="mt-1 text-xs text-red-500 font-medium">كلمتا المرور غير متطابقتين</p>
                )}
              </div>

              <p className="text-[11px] text-gray-400 dark:text-gray-400 leading-relaxed text-center">
                بإنشائك للحساب فإنك توافق على{' '}
                <Link to="/terms" onClick={handleClose} className="text-emerald-600 dark:text-emerald-400 underline underline-offset-2">
                  شروط الاستخدام
                </Link>{' '}
                و{' '}
                <Link to="/privacy" onClick={handleClose} className="text-emerald-600 dark:text-emerald-400 underline underline-offset-2">
                  سياسة الخصوصية
                </Link>
              </p>

              <button
                type="submit"
                disabled={isAuthSubmitting}
                className="w-full bg-emerald-500 hover:bg-emerald-600 active:scale-[0.99] text-white font-black py-3 rounded-xl transition-all disabled:opacity-60 shadow-sm text-base"
              >
                {isAuthSubmitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    جارٍ إنشاء الحساب...
                  </span>
                ) : (
                  'إنشاء حساب جديد'
                )}
              </button>
            </form>
          )}

          <div className="text-center pt-3 border-t border-gray-100 dark:border-gray-800">
            <button
              id="toggle-signup-login"
              onClick={() => {
                setIsSignUp((v) => !v);
                resetFields();
              }}
              className="text-sm text-gray-600 dark:text-gray-300 hover:text-emerald-600 dark:hover:text-emerald-400 font-medium transition-colors"
            >
              {isSignUp ? (
                <span>
                  لديك حساب بالفعل؟ <span className="font-bold text-emerald-600 dark:text-emerald-400 underline underline-offset-2">تسجيل الدخول</span>
                </span>
              ) : (
                <span>
                  ليس لديك حساب في المنصة؟ <span className="font-bold text-emerald-600 dark:text-emerald-400 underline underline-offset-2">إنشاء حساب جديد</span>
                </span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
