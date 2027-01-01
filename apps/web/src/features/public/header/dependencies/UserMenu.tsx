import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, BookOpen, FileText, LayoutGrid, LogIn, LogOut, Shield, User } from 'lucide-react';
import { useAuth } from '../authAdapter';
import { NotificationBell } from './NotificationBell';
import { StudentMembershipBadge } from '../../../commerce/components/StudentMembershipBadge';
import type { DashboardPathResolver, HeaderUser } from './header-types';
import { hasPersona } from '../../../auth/utils/role-guard';

interface UserMenuText {
  account: string;
  guest: string;
  dashboard: string;
  courses: string;
  quizzes: string;
  profile: string;
  adminPanel: string;
  logout: string;
  login: string;
}

interface UserMenuProps {
  user: HeaderUser | null;
  isUserMenuOpen: boolean;
  setIsUserMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  userMenuButtonRef: React.RefObject<HTMLButtonElement | null>;
  getDashboardPathForRole: DashboardPathResolver;
  onOpenLogin: () => void;
  text: UserMenuText;
}

export function UserMenu({
  user,
  isUserMenuOpen,
  setIsUserMenuOpen,
  userMenuButtonRef,
  getDashboardPathForRole,
  onOpenLogin,
  text,
}: UserMenuProps) {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const isPrivilegedUser = hasPersona(user, 'admin') || hasPersona(user, 'teacher') || hasPersona(user, 'supervisor') || hasPersona(user, 'school_admin');
  return (
    <div className="relative">
      {user ? (
        <>
          <div className="flex items-center gap-1 sm:gap-2 bg-slate-50 dark:bg-slate-800/80 pl-1 pr-1 sm:pr-3 py-1 rounded-full border border-slate-200/80 dark:border-slate-700/60 shadow-xs">
            {/* جرس الإشعارات مدمج على بطاقة الحساب والاسم لتوفير المساحة الأفقية */}
            <NotificationBell />

            <div className="hidden sm:block h-5 w-px bg-slate-200 dark:bg-slate-700" />

            <button
              ref={userMenuButtonRef}
              onClick={() => setIsUserMenuOpen((value) => !value)}
              className="flex cursor-pointer items-center gap-2 hover:opacity-85 transition-opacity"
              aria-label="قائمة المستخدم"
              aria-expanded={isUserMenuOpen}
              aria-haspopup="menu"
            >
              <div className="hidden 2xl:block text-right">
                <span className="block text-[10px] text-gray-400 font-medium leading-none">{text.account}</span>
                <span className="block text-xs font-black text-gray-800 dark:text-gray-100 leading-tight mt-0.5 max-w-[120px] truncate" title={user.displayName || text.guest}>
                  {user.displayName || text.guest}
                </span>
              </div>
              <img
                src={user.photoURL}
                alt="User"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover border-2 border-white dark:border-slate-700 shadow-sm shrink-0"
              />
            </button>
          </div>

          {isUserMenuOpen ? (
            <div className="absolute top-full left-0 mt-2 w-64 bg-white dark:bg-slate-900 shadow-xl rounded-xl border border-gray-100 dark:border-slate-800 py-2 animate-fade-in z-50">
              <div className="px-4 py-3 border-b border-gray-100 dark:border-slate-800 mb-2">
                <p className="font-bold text-gray-800 dark:text-gray-100">{user.displayName || text.guest}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">{user.email}</p>
                {hasPersona(user, 'student') ? <div className="mt-2"><StudentMembershipBadge className="w-full [&>div]:max-h-[60dvh] [&>div]:overflow-y-auto [&>div]:max-w-[calc(100vw-2.5rem)]" /></div> : null}
              </div>

              {hasPersona(user, 'teacher') ? (
                <>
                  {(user.schoolId || (user.groupIds && user.groupIds.length > 0) || !(user.managedPathIds?.length)) && (
                    <UserMenuItem to="/school-teacher-dashboard" icon={<LayoutGrid size={18} />} label="لوحة معلم المدرسة" />
                  )}
                  {Boolean(user.managedPathIds?.length || user.managedSubjectIds?.length) && (
                    <UserMenuItem to="/instructor-dashboard" icon={<BookOpen size={18} />} label="لوحة مدرب المنصة" />
                  )}
                </>
              ) : (
                <UserMenuItem to={getDashboardPathForRole(user.role, user)} icon={<LayoutGrid size={18} />} label={text.dashboard} />
              )}
              <UserMenuItem to="/dashboard?tab=paths" icon={<BookOpen size={18} />} label={text.courses} />
              <UserMenuItem to="/dashboard?tab=assessments" icon={<FileText size={18} />} label={text.quizzes} />
              <UserMenuItem to="/achievements" icon={<Award size={18} />} label="أوسمتي وإنجازاتي" />
              <UserMenuItem to="/profile" icon={<User size={18} />} label={text.profile} />

              {isPrivilegedUser ? (
                <UserMenuItem
                  to={getDashboardPathForRole(user.role)}
                  icon={<Shield size={18} />}
                  label={hasPersona(user, 'admin') ? text.adminPanel : text.dashboard}
                />
              ) : null}

              <div className="border-t border-gray-100 dark:border-slate-800 mt-2 pt-2">
                {logoutError ? (
                  <p role="alert" className="mx-4 mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-bold text-red-700 dark:bg-rose-950/40 dark:text-rose-300">
                    {logoutError}
                  </p>
                ) : null}
                <button
                  type="button"
                  data-logout-explicit="true"
                  disabled={logoutBusy}
                  onClick={async () => {
                    if (logoutBusy) return;
                    setLogoutBusy(true);
                    setLogoutError('');
                    try {
                      await logout();
                      setIsUserMenuOpen(false);
                      navigate('/?auth=login', { replace: true });
                    } catch {
                      setLogoutError('تعذر تسجيل الخروج؛ لم يتم إنهاء جلستك. حاول مرة أخرى.');
                    } finally {
                      setLogoutBusy(false);
                    }
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2 text-sm text-red-600 dark:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/40 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <LogOut size={18} />
                  {logoutBusy ? 'جارٍ تسجيل الخروج…' : text.logout}
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <button
          aria-label={text.login}
          onClick={onOpenLogin}
          className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white px-3 sm:px-4 py-2 rounded-lg font-bold transition-colors"
        >
          <LogIn size={18} />
          <span className="hidden sm:inline">{text.login}</span>
        </button>
      )}
    </div>
  );
}

const UserMenuItem = ({ to, icon, label }: { to: string; icon: React.ReactNode; label: string }) => (
  <Link
    to={to}
    className="flex items-center gap-3 px-4 py-2 text-sm text-gray-600 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-blue-700 dark:hover:text-blue-400 transition-colors font-medium"
  >
    {icon}
    {label}
  </Link>
);
