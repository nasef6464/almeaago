import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';

import { useAuth } from '../state/AuthProvider';
import { evaluateRoleGuard, type GuardPersona } from '../utils/role-guard';

const PERSONA_FOR_AR: Record<GuardPersona, string> = {
  student: 'للطالب',
  teacher: 'لمعلم المدرسة',
  supervisor: 'للمشرف',
  school_admin: 'لمدير المدرسة',
  parent: 'لولي الأمر',
  trainer: 'لمدرب المنصة',
  admin: 'لمدير المنصة',
};

/**
 * The single route guard for role dashboards. Guests go to login with a
 * return path; a signed-in user outside the allowed personas sees an
 * explicit denial with a link to their own dashboard — never a silent
 * redirect into another role's shell.
 */
export function RequireRole({
  allowed,
  children,
}: {
  allowed: GuardPersona[];
  children: ReactNode;
}) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const decision = evaluateRoleGuard({ loading, user, allowed });

  if (decision.status === 'loading') {
    return (
      <main dir="rtl" className="p-10 text-center font-black text-slate-500">
        جاري التحقق من الحساب...
      </main>
    );
  }
  if (decision.status === 'unauthenticated') {
    return (
      <Navigate
        replace
        to={`/login?returnTo=${encodeURIComponent(location.pathname + location.search)}`}
      />
    );
  }
  if (decision.status === 'forbidden') {
    const personas = allowed.map((persona) => PERSONA_FOR_AR[persona]).join(' أو ');
    return (
      <main dir="rtl" className="mx-auto max-w-lg px-4 py-16 text-center">
        <p role="alert" className="text-xl font-black text-rose-700">
          هذه الصفحة مخصصة {personas}.
        </p>
        <p className="mt-2 text-sm font-bold leading-7 text-slate-500">
          حسابك الحالي لا يملك هذه الصلاحية، فلم يتم فتح الصفحة.
        </p>
        <Link
          to={decision.homePath}
          className="mt-5 inline-flex rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white"
        >
          الذهاب إلى لوحتي
        </Link>
      </main>
    );
  }
  return <>{children}</>;
}
