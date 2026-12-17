import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Key } from 'lucide-react';

import { useAuth } from '../../auth/state/AuthProvider';
import { commerceClient } from '../api/commerce-client';
import { accessCodeSuccessMessage } from '../access-code-message';

// Standalone access-code redemption (school or voucher codes). The server validates the
// code, consumes a use and issues the entitlement; nothing is granted locally.
export function RedeemCodePage() {
  const { user, loading } = useAuth();
  return <RedeemCodeForm key={user?.id || 'guest'} authLoading={loading} />;
}

function RedeemCodeForm({ authLoading }: { authLoading: boolean }) {
  const { user, getCsrfToken } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');
  const active = useRef(false);
  const submitting = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authLoading || submitting.current) return;
    setError('');
    setSuccess('');
    const value = code.trim();
    if (!value) {
      setError('الرجاء إدخال رمز تفعيل صحيح.');
      return;
    }
    if (!user) {
      navigate('/login');
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const csrf = await getCsrfToken();
      if (!active.current) return;
      const redemption = await commerceClient.redeemAccessCode(value, csrf);
      if (!active.current) return;
      setSuccess(accessCodeSuccessMessage(redemption?.alreadyRedeemed, 'تم تفعيل رمز الوصول بنجاح. أصبح المحتوى المصرح به متاحاً لحسابك.'));
      setCode('');
    } catch (err) {
      if (active.current) setError(err instanceof Error ? err.message : 'تعذر التحقق من رمز التفعيل. يرجى التأكد من الرمز وإعادة المحاولة.');
    } finally {
      submitting.current = false;
      if (active.current) setBusy(false);
    }
  };

  return (
    <main dir="rtl" className="mx-auto max-w-xl px-4 py-12">
      <div className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2 text-lg font-black text-gray-900">
          <Key size={20} className="text-amber-500" />
          <h1>تفعيل كود</h1>
        </div>
        <p className="mb-4 text-sm text-gray-500">أدخل كود المدرسة أو كود التفعيل الذي وصلك لفتح المحتوى المصرح به.</p>
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-label="كود التفعيل"
            placeholder="أدخل الكود"
            className="flex-1 rounded-xl border border-gray-200 px-4 py-3 text-sm outline-none focus:border-amber-500"
          />
          <button type="submit" disabled={busy || authLoading} className="rounded-xl bg-amber-500 px-5 py-3 text-sm font-black text-white disabled:opacity-50">
            {busy ? 'جارٍ التحقق...' : 'تفعيل الكود'}
          </button>
        </form>
        {success ? <p role="status" className="mt-3 text-sm font-bold text-emerald-700">{success}</p> : null}
        {error ? <p role="alert" className="mt-3 text-sm font-bold text-rose-700">{error}</p> : null}
        <Link to="/courses" className="mt-5 inline-block text-sm font-bold text-indigo-700">تصفح الدورات</Link>
      </div>
    </main>
  );
}
