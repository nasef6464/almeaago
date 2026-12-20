import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useAuth } from '../state/AuthProvider';
import { dashboardPathFor } from '../utils/dashboard-path';
import { identifyLoginInput, normalizeArabicIndicDigits } from '../utils/identify-login-input';
import { legacyLoginErrorMessage } from '../utils/publicLoginError';

export interface AuthFormProps {
  open: boolean;
  initialSignUp?: boolean;
  onClose(): void;
}

export function useAuthForm({ open, initialSignUp = false, onClose }: AuthFormProps) {
  const navigate = useNavigate();
  const {
    signIn,
    signInNationalId,
    signInPhone,
    signUp,
    startWhatsAppOTP,
    verifyWhatsAppOTP,
    googleStartURL,
  } = useAuth();

  const [isSignUp, setIsSignUp] = useState(initialSignUp);
  const [authError, setAuthError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [smartInput, setSmartInput] = useState('');
  const [smartPassword, setSmartPassword] = useState('');
  const [showSmartPassword, setShowSmartPassword] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpExpiresIn, setOtpExpiresIn] = useState(0);

  const [signupName, setSignupName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    if (open) {
      setIsSignUp(initialSignUp);
    }
  }, [initialSignUp, open]);

  const inputType = useMemo(() => identifyLoginInput(smartInput), [smartInput]);
  const strongPassword =
    password.length >= 8 && /[A-Za-z]/.test(password) && /\d/.test(password);

  function resetForm() {
    setAuthError('');
    setSmartInput('');
    setSmartPassword('');
    setShowSmartPassword(false);
    setOtpSent(false);
    setOtpCode('');
    setOtpExpiresIn(0);
    setSignupName('');
    setEmail('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    setSubmitting(false);
  }

  function close() {
    resetForm();
    onClose();
  }

  async function submitLogin(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;

    const identity = smartInput.trim();
    const digits = normalizeArabicIndicDigits(identity).replace(/\D/g, '');
    const enteredPassword = smartPassword.trim();

    if (!enteredPassword) {
      setAuthError('يرجى إدخال كلمة المرور.');
      return;
    }

    setSubmitting(true);
    setAuthError('');

    try {
      if (inputType === 'email') {
        const user = await signIn(identity.toLowerCase(), enteredPassword);
        close();
        navigate(dashboardPathFor(user));
        return;
      }

      if (inputType === 'nationalId') {
        const user = await signInNationalId(digits, enteredPassword);
        close();
        navigate(dashboardPathFor(user));
        return;
      }

      if (inputType === 'phone') {
        const user = await signInPhone(identity, enteredPassword);
        close();
        navigate(dashboardPathFor(user));
        return;
      }

      setAuthError('أدخل بريد إلكتروني أو رقم جوال أو رقم الهوية.');
    } catch (error) {
      setAuthError(legacyLoginErrorMessage(error instanceof Error ? error.message : 'حدث خطأ أثناء تسجيل الدخول'));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitSignup(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;

    if (signupName.trim().length < 2) {
      setAuthError('يرجى كتابة الاسم الكامل (حرفين على الأقل).');
      return;
    }
    if (!strongPassword) {
      setAuthError('كلمة المرور يجب أن تكون 8 أحرف على الأقل وتحتوي على حرف ورقم.');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('كلمتا المرور غير متطابقتين.');
      return;
    }

    setSubmitting(true);
    setAuthError('');

    try {
      const user = await signUp(signupName.trim(), email.trim().toLowerCase(), password.trim());
      close();
      navigate(dashboardPathFor(user));
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'حدث خطأ أثناء إنشاء الحساب');
    } finally {
      setSubmitting(false);
    }
  }

  function toggleMode() {
    resetForm();
    setIsSignUp((value) => !value);
  }

  function startGoogle() {
    const returnTo = window.location.pathname + window.location.search;
    window.location.assign(googleStartURL(returnTo || '/'));
  }

  async function sendWhatsAppOTP() {
    if (submitting) return;
    if (inputType !== 'phone') {
      setAuthError('أدخل رقم جوال سعودي صحيح أولاً.');
      return;
    }

    setSubmitting(true);
    setAuthError('');
    try {
      const result = await startWhatsAppOTP(smartInput);
      setOtpSent(true);
      setOtpCode('');
      setOtpExpiresIn(result.expiresInSeconds);
      setSmartPassword('');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'تعذر إرسال رمز واتساب الآن.');
    } finally {
      setSubmitting(false);
    }
  }

  async function submitWhatsAppOTP() {
    if (submitting) return;
    if (!/^[0-9]{6}$/.test(otpCode.trim())) {
      setAuthError('أدخل رمز التحقق المكوّن من 6 أرقام.');
      return;
    }

    setSubmitting(true);
    setAuthError('');
    try {
      const user = await verifyWhatsAppOTP(smartInput, otpCode.trim());
      close();
      navigate(dashboardPathFor(user));
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'تعذر التحقق من رمز واتساب.');
    } finally {
      setSubmitting(false);
    }
  }

  return {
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
  };
}
