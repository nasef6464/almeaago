import {buildHeaderNavigation} from './navigation';
import { useStudentExperience } from '../../learning/navigation';
import React, { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Search, ShoppingCart, X } from 'lucide-react';
import { useAuth } from './authAdapter';
import { isStagingEnv } from './headerApi';
import { useStore } from './headerStore';
import { ThemeToggle } from './dependencies/ThemeToggle';
import { SearchModal } from './dependencies/SearchModal';
import { StudentMembershipBadge } from '../../commerce/components/StudentMembershipBadge';
import { DesktopNavMenu } from './dependencies/DesktopNavMenu';
import { MobileMenu } from './dependencies/MobileMenu';
import { UserMenu } from './dependencies/UserMenu';
import type { DashboardPathResolver } from './dependencies/header-types';
import { PERSONA_DASHBOARD_PATH, homePathForUser, type GuardPersona } from '../../auth/utils/role-guard';

const HeaderAuthModal = lazy(() =>
  import('./dependencies/HeaderAuthModal').then((module) => ({ default: module.HeaderAuthModal })),
);

const text = {
  account: '\u062d\u0633\u0627\u0628\u064a',
  guest: '\u0645\u0633\u062a\u062e\u062f\u0645',
  dashboard: '\u0644\u0648\u062d\u0629 \u0627\u0644\u062a\u062d\u0643\u0645',
  courses: '\u062f\u0648\u0631\u0627\u062a\u064a',
  quizzes: '\u0627\u062e\u062a\u0628\u0627\u0631\u0627\u062a\u064a',
  achievements: '\u0627\u0644\u0634\u0647\u0627\u062f\u0627\u062a \u0648\u0627\u0644\u0625\u0646\u062c\u0627\u0632\u0627\u062a',
  profile: '\u0627\u0644\u0645\u0644\u0641 \u0627\u0644\u0634\u062e\u0635\u064a',
  adminPanel: '\u0644\u0648\u062d\u0629 \u0627\u0644\u0625\u062f\u0627\u0631\u0629',
  logout: '\u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062e\u0631\u0648\u062c',
  login: '\u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644',
  createAccount: '\u0625\u0646\u0634\u0627\u0621 \u062d\u0633\u0627\u0628 \u062c\u062f\u064a\u062f',
  email: '\u0627\u0644\u0628\u0631\u064a\u062f \u0627\u0644\u0625\u0644\u0643\u062a\u0631\u0648\u0646\u064a',
  password: '\u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631',
  signUp: '\u0625\u0646\u0634\u0627\u0621 \u062d\u0633\u0627\u0628',
  signIn: '\u062f\u062e\u0648\u0644',
  or: '\u0623\u0648',
  continueWithGoogle: '\u0627\u0644\u0645\u062a\u0627\u0628\u0639\u0629 \u0628\u0627\u0633\u062a\u062e\u062f\u0627\u0645 \u062c\u0648\u062c\u0644',
  forgotPassword: '\u0646\u0633\u064a\u062a \u0643\u0644\u0645\u0629 \u0627\u0644\u0645\u0631\u0648\u0631\u061f',
  hasAccount: '\u0644\u062f\u064a \u062d\u0633\u0627\u0628 \u0628\u0627\u0644\u0641\u0639\u0644\u061f \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644',
  noAccount: '\u0644\u064a\u0633 \u0644\u062f\u064a\u0643 \u062d\u0633\u0627\u0628\u061f \u0625\u0646\u0634\u0627\u0621 \u062d\u0633\u0627\u0628 \u062c\u062f\u064a\u062f',
  main: '\u0627\u0644\u0631\u0626\u064a\u0633\u064a\u0629',
  quizzesNav: '\u0627\u062e\u062a\u0628\u0627\u0631\u0627\u062a',
  blog: '\u0627\u0644\u0645\u062f\u0648\u0646\u0629',
  offersPrefix: '\u0639\u0631\u0648\u0636 \u0648\u0628\u0627\u0642\u0627\u062a',
  platform: '\u0645\u0646\u0635\u0629',
  hundred: '\u0627\u0644\u0645\u0626\u0629',
  subtitle: '\u0642\u062f\u0631\u0627\u062a & \u062a\u062d\u0635\u064a\u0644\u064a',
  authFallbackError: '\u062d\u062f\u062b \u062e\u0637\u0623 \u0623\u062b\u0646\u0627\u0621 \u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062f\u062e\u0648\u0644',
  continueWithWhatsApp: '\u062a\u0633\u062c\u064a\u0644 \u0628\u0627\u0644\u0648\u0627\u062a\u0633\u0627\u0628',
  otpPhone: '\u0631\u0642\u0645 \u0627\u0644\u0648\u0627\u062a\u0633\u0627\u0628',
  otpCode: '\u0631\u0645\u0632 \u0627\u0644\u062a\u062d\u0642\u0642',
  otpSend: '\u0625\u0631\u0633\u0627\u0644 \u0627\u0644\u0631\u0645\u0632',
  otpVerify: '\u062a\u062d\u0642\u0642 \u0648\u062f\u062e\u0648\u0644',
};
export const Header: React.FC<{requestedAuthMode?:'login'|'signup'|null;onAuthIntentConsumed?:()=>void;onAuthClose?:()=>void}> = ({requestedAuthMode,onAuthIntentConsumed,onAuthClose}) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const desktopMoreRef = useRef<HTMLButtonElement | null>(null);
  const navigationOpenerRef = useRef<HTMLButtonElement | null>(null);
  const desktopDrawerCloseRef = useRef<HTMLButtonElement | null>(null);
  const desktopNavRef = useRef<HTMLElement | null>(null);
  const [visibleDesktopItems, setVisibleDesktopItems] = useState(4);
  const [desktopMeasured, setDesktopMeasured] = useState(false);
  const userMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [activeStageId, setActiveStageId] = useState<string | null>(null);
  const [expandedMobileStageId, setExpandedMobileStageId] = useState<string | null>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [navigationLoadingExpired, setNavigationLoadingExpired] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const { homepageSettings, scope } = useStudentExperience();

  const location = useLocation();
  const { paths, subjects: rawSubjects, levels: rawLevels, cartItems } = useStore();
  const subjects = rawSubjects.filter(scope.matchesNavigationContent);
  const levels = rawLevels.filter(level => scope.matchesNavigationContent({ pathId: level.pathId, levelId: level.id }));
  const { user } = useAuth();

  const getDashboardPathForRole: DashboardPathResolver = (role, targetUser) => {
    const activeUser = targetUser || user;
    // Legacy scope hint only: the session payload does not carry managed
    // paths, so a pure platform trainer normally lands on the school
    // dashboard first and its guard redirects them to the trainer one.
    if (
      role === 'teacher' &&
      !activeUser?.schoolId &&
      !(activeUser?.groupIds && activeUser.groupIds.length > 0) &&
      (activeUser?.managedPathIds?.length || activeUser?.managedSubjectIds?.length)
    ) {
      return PERSONA_DASHBOARD_PATH.trainer;
    }
    if (activeUser) return homePathForUser(activeUser);
    return PERSONA_DASHBOARD_PATH[role as GuardPersona] ?? PERSONA_DASHBOARD_PATH.student;
  };

  useEffect(() => {
    setIsMobileMenuOpen(false);
    setIsUserMenuOpen(false);
    setActiveDropdown(null);
  }, [location]);

  useEffect(() => {
    const authParam = new URLSearchParams(location.search).get('auth');
    const isAuthRoute = location.pathname === '/login' || location.pathname === '/signup';
    const shouldOpen = isAuthRoute || authParam === 'login' || authParam === 'signup' || Boolean(requestedAuthMode);
    if (!shouldOpen) return;

    setIsSignUp(location.pathname === '/signup' || authParam === 'signup' || requestedAuthMode === 'signup');
    setIsLoginModalOpen(true);
    if (onAuthIntentConsumed) onAuthIntentConsumed();
  }, [location.pathname, location.search, requestedAuthMode, onAuthIntentConsumed]);

  const navigationMenu = useMemo(() => buildHeaderNavigation({homepageSettings,paths,levels,subjects,user,scope}), [homepageSettings?.navigation,levels,paths,subjects,user?.role,scope]);
  const showNavigationLoading = Boolean(user) && paths.length === 0 && navigationMenu.length <= 2 && !navigationLoadingExpired;
  const inlineItems = navigationMenu.slice(0, 4);
  const hasDesktopOverflow = navigationMenu.length > visibleDesktopItems;
  // Measure the same inline items even when they are hidden, so labels and
  // account controls can change without reintroducing an overlap.
  useLayoutEffect(() => {
    const nav = desktopNavRef.current;
    if (!nav || showNavigationLoading) return;
    const items = Array.from(nav.children).slice(0, inlineItems.length);
    const measure = () => {
      const available = nav.getBoundingClientRect().width;
      if (!available) return;
      setDesktopMeasured(true);
      const more = desktopMoreRef.current?.getBoundingClientRect().width || 0;
      const gap = Number.parseFloat(getComputedStyle(nav).columnGap) || 0;
      const widths = items.map((item) => item.getBoundingClientRect().width);
      const total = widths.reduce((sum, width) => sum + width, 0);
      if (navigationMenu.length === widths.length && total + gap * Math.max(0, widths.length - 1) <= available) {
        setVisibleDesktopItems(widths.length);
        return;
      }
      // Wait until the desktop-only measurement button has mounted.
      if (!more) return;
      let used = more;
      let count = 0;
      for (const width of widths) {
        if (used + gap + width > available) break;
        used += gap + width;
        count++;
      }
      setVisibleDesktopItems(count);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(nav);
    items.forEach((item) => observer.observe(item));
    if (desktopMoreRef.current) observer.observe(desktopMoreRef.current);
    measure();
    return () => observer.disconnect();
  }, [navigationMenu, inlineItems.length, showNavigationLoading, desktopMeasured]);
  const closeNavigation = useCallback(() => {
    setIsMobileMenuOpen(false);
    for (const trigger of [navigationOpenerRef.current, mobileMenuTriggerRef.current, desktopMoreRef.current]) {
      if (trigger?.getClientRects().length && getComputedStyle(trigger).visibility === 'visible') {
        trigger.focus();
        break;
      }
    }
  }, []);
  useEffect(() => {
    if (!isMobileMenuOpen) return;
    if (navigationOpenerRef.current === desktopMoreRef.current) desktopDrawerCloseRef.current?.focus();
    const dismissOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || navigationOpenerRef.current?.contains(target)) return;
      if (!desktopDrawerCloseRef.current?.closest('[role="navigation"]')?.contains(target)) {
        setIsMobileMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', dismissOutside);
    return () => document.removeEventListener('pointerdown', dismissOutside);
  }, [isMobileMenuOpen]);

  useEffect(() => {
    if (!user || paths.length > 0) {
      setNavigationLoadingExpired(false);
      return;
    }

    const timer = window.setTimeout(() => {
      setNavigationLoadingExpired(true);
    }, 1800);

    return () => window.clearTimeout(timer);
  }, [paths.length, user]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const wasMobileMenuOpen = isMobileMenuOpen;
        const wasUserMenuOpen = isUserMenuOpen;
        setIsMobileMenuOpen(false);
        setIsUserMenuOpen(false);
        setActiveDropdown(null);
        setActiveStageId(null);
        if (wasMobileMenuOpen) {
          closeNavigation();
        } else if (wasUserMenuOpen) {
          userMenuButtonRef.current?.focus();
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobileMenuOpen, isUserMenuOpen, closeNavigation]);

const brandLogoUrl = String(homepageSettings?.brand?.logoUrl || '').trim();
  const brandLogoAlt = String(homepageSettings?.brand?.logoAlt || 'منصة المئة').trim();
  const brandLogoText = String(homepageSettings?.brand?.logoText || text.platform).trim();
  const brandLogoAccentText = String(homepageSettings?.brand?.logoAccentText || text.hundred).trim();

  return (
    <header className="bg-white border-b border-gray-100 sticky top-0 z-50 shadow-sm font-sans overflow-x-clip dark:bg-gray-950 dark:border-gray-800">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-6">
        <div className="flex justify-between items-center h-16 sm:h-20 gap-2">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0 shrink-0">
            <button
              ref={mobileMenuTriggerRef}
              className="xl:hidden relative p-2 text-gray-600 hover:bg-gray-100 rounded-lg aria-expanded:z-50 aria-expanded:bg-white"
              onClick={(event) => {
                if (isMobileMenuOpen) closeNavigation();
                else {
                  navigationOpenerRef.current = event.currentTarget;
                  setIsMobileMenuOpen(true);
                }
              }}
              aria-label={isMobileMenuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
              aria-expanded={isMobileMenuOpen}
            >
              {isMobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
            </button>

            <Link to="/" className="flex items-center gap-2.5 min-w-0 group">
              {brandLogoUrl ? (
                <img
                  src={brandLogoUrl}
                  alt={brandLogoAlt}
                  className="h-9 w-9 sm:h-11 sm:w-11 rounded-full object-contain bg-white border border-amber-100 shadow-sm shrink-0"
                />
              ) : null}
              <div className="flex flex-col justify-center min-w-0 leading-tight">
                <div className="text-lg sm:text-2xl font-black text-amber-500 flex items-center min-w-0">
                  <span className="text-blue-900 dark:text-blue-400">{brandLogoText}</span>
                  <span className="mx-1">{brandLogoAccentText}</span>
                  {isStagingEnv ? (
                    <span className="mr-1.5 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-black text-amber-700 tracking-wider border border-amber-300/40 select-none">
                      STAGING
                    </span>
                  ) : null}
                </div>
                <span className="text-[10px] sm:text-xs font-bold text-gray-400 dark:text-gray-400 tracking-tight leading-none mt-0.5">
                  {text.subtitle}
                </span>
              </div>
            </Link>
          </div>

          <DesktopNavMenu
            desktopNavRef={desktopNavRef}
            desktopMoreRef={desktopMoreRef}
            navigationOpenerRef={navigationOpenerRef}
            inlineItems={inlineItems}
            visibleDesktopItems={visibleDesktopItems}
            showNavigationLoading={showNavigationLoading}
            hasDesktopOverflow={hasDesktopOverflow}
            desktopMeasured={desktopMeasured}
            isMobileMenuOpen={isMobileMenuOpen}
            activeDropdown={activeDropdown}
            activeStageId={activeStageId}
            setActiveDropdown={setActiveDropdown}
            setActiveStageId={setActiveStageId}
            setIsMobileMenuOpen={setIsMobileMenuOpen}
          />

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <ThemeToggle />

            <button
              onClick={() => setIsSearchOpen(true)}
              className="text-gray-500 hover:text-amber-500 transition-colors dark:text-gray-300"
              title="بحث (Ctrl+K)"
              aria-label="فتح البحث"
            >
              <Search size={20} />
            </button>

            <Link to="/cart" className="relative text-gray-500 hover:text-amber-500 transition-colors dark:text-gray-300">
              <ShoppingCart size={20} />
              <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                {cartItems.length}
              </span>
            </Link>

            {user?.role === 'student' && (user.schoolName || (user as { schoolId?: string }).schoolId) ? (
              <div className="hidden lg:inline-flex items-center">
                <StudentMembershipBadge />
              </div>
            ) : null}

            <UserMenu
              user={user}
              isUserMenuOpen={isUserMenuOpen}
              setIsUserMenuOpen={setIsUserMenuOpen}
              userMenuButtonRef={userMenuButtonRef}
              getDashboardPathForRole={getDashboardPathForRole}
              onOpenLogin={() => { setIsSignUp(false); setIsLoginModalOpen(true); }}
              text={text}
            />

          </div>
        </div>
      </div>

      {isMobileMenuOpen ? (
        <MobileMenu
          navigationMenu={navigationMenu}
          user={user}
          expandedMobileStageId={expandedMobileStageId}
          setExpandedMobileStageId={setExpandedMobileStageId}
          setIsMobileMenuOpen={setIsMobileMenuOpen}
          closeNavigation={closeNavigation}
          desktopDrawerCloseRef={desktopDrawerCloseRef}
          onOpenLogin={() => { setIsMobileMenuOpen(false); setIsSignUp(false); setIsLoginModalOpen(true); }}
          text={text}
        />
      ) : null}

      {isLoginModalOpen ? (
        <Suspense fallback={null}>
          <HeaderAuthModal
        open={isLoginModalOpen}
        isSignUp={isSignUp}
        setIsSignUp={setIsSignUp}
        onClose={() => {
          setIsLoginModalOpen(false);
          onAuthClose?.();
        }}
        onAuthComplete={() => {
          setIsUserMenuOpen(false);
          setActiveDropdown(null);
          setIsMobileMenuOpen(false);
          setIsLoginModalOpen(false);
        }}
        getDashboardPathForRole={getDashboardPathForRole}
        forgotPasswordText={text.forgotPassword}
        authFallbackErrorText={text.authFallbackError}
          />
        </Suspense>
      ) : null}

      <SearchModal open={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
    </header>
  );
};

export { Header as OriginalHeader };
