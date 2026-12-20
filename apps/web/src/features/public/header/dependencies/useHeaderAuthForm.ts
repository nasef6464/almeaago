import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { afterHeaderLoginPath, useAuth } from '../authAdapter';
import type { DashboardPathResolver, HeaderUser } from './header-types';

export const toAsciiDigits = (s: string) => s.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d).toString());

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

export interface HeaderAuthModalProps {
  open: boolean;
  isSignUp: boolean;
  setIsSignUp: React.Dispatch<React.SetStateAction<boolean>>;
  onClose: () => void;
  onAuthComplete: () => void;
  getDashboardPathForRole: DashboardPathResolver;
  forgotPasswordText: string;
  authFallbackErrorText: string;
}
export function useHeaderAuthForm({
  isSignUp,
  onClose,
  onAuthComplete,
  getDashboardPathForRole,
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


  return {
    location, navigate, signInWithGoogle, startWhatsAppOTP,
    verifyWhatsAppOTP, email, setEmail, password,
    setPassword, authError, setAuthError, isAuthSubmitting,
    otpCode, setOtpCode, otpSent, setOtpSent,
    signupName, setSignupName, smartInput, setSmartInput,
    smartPassword, setSmartPassword, confirmPassword, setConfirmPassword,
    showPassword, setShowPassword, showConfirmPassword, setShowConfirmPassword,
    smartLoginLoading, setSmartLoginLoading, smartInputType, smartInputIsPhone,
    resetFields, handleClose, handleEmailAuth, handleSmartLogin,
  };
}
