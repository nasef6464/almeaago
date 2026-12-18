import {buildHeaderNavigation} from './navigation';
import { useStudentExperience } from '../../learning/navigation';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Search,
  ShoppingCart,
  ChevronDown,
  Menu,
  X,
  User,
  LayoutGrid,
  BookOpen,
  FileText,
  Award,
  LogOut,
  Home,
  Grid,
  Book,
  Eye,
  EyeOff,
  LogIn,
  Shield,
  Gift,
  Building2,
} from 'lucide-react';
import { afterHeaderLoginPath, useAuth } from './authAdapter';
import { isStagingEnv } from './headerApi';
import { useStore } from './headerStore';
import type { HomepageSettings } from '../../presentation/homepage-types';
import { sanitizeHomepageSettings } from '../../presentation/homepageSanitizer';
import { ThemeToggle } from './dependencies/ThemeToggle';
import { SearchModal } from './dependencies/SearchModal';
import { NotificationBell } from './dependencies/NotificationBell';
import { HeaderAuthModal } from './dependencies/HeaderAuthModal';
import { StudentMembershipBadge } from '../../commerce/components/StudentMembershipBadge';

// These nodes keep intrinsic width for ResizeObserver, never take up inline
// space, and are not interactive or exposed to assistive technology.
const hiddenDesktopItem: React.CSSProperties = { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', width: 'max-content', top: 0, left: 0 };

const NavIcons: Record<string, React.ReactNode> = {
  home: <Home size={18} />,
  grid: <Grid size={18} />,
  'book-open': <BookOpen size={18} />,
  'file-text': <FileText size={18} />,
  book: <Book size={18} />,
  'layout-grid': <LayoutGrid size={18} />,
  gift: <Gift size={18} />,
  award: <Award size={18} />,
  building: <Building2 size={18} />,
};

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
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [logoutError, setLogoutError] = useState('');
  const [navigationLoadingExpired, setNavigationLoadingExpired] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const { homepageSettings, scope } = useStudentExperience();

  const location = useLocation();
  const navigate = useNavigate();
  const { paths, subjects: rawSubjects, levels: rawLevels, cartItems } = useStore();
  const subjects = rawSubjects.filter(scope.matchesNavigationContent);
  const levels = rawLevels.filter(level => scope.matchesNavigationContent({ pathId: level.pathId, levelId: level.id }));
  const { user, logout } = useAuth();

  const getDashboardPathForRole = (role?: string | null, targetUser?: any) => {
    const activeUser = targetUser || user;
    switch (role) {
      case 'admin':
        return '/admin-dashboard';
      case 'teacher':
        if (activeUser?.schoolId || (activeUser?.groupIds && activeUser.groupIds.length > 0) || !(activeUser?.managedPathIds?.length)) {
          return '/school-teacher-dashboard';
        }
        return '/instructor-dashboard';
      case 'supervisor':
        return '/supervisor-dashboard';
      case 'school_admin':
        return '/school-director-dashboard';
      case 'parent':
        return '/parent-dashboard';
      default:
        return '/dashboard';
    }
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
  const isPrivilegedUser = user?.role === 'admin' || user?.role === 'teacher' || user?.role === 'supervisor' || user?.role === 'school_admin';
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
    if (isMobileMenuOpen && navigationOpenerRef.current === desktopMoreRef.current) {
      desktopDrawerCloseRef.current?.focus();
    }
  }, [isMobileMenuOpen]);
  const isStrongPassword = (value: string) => value.length >= 8 && /[A-Za-z]/.test(value) && /\d/.test(value);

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

          <nav ref={desktopNavRef} aria-label="التنقل الرئيسي" className="hidden xl:flex items-center gap-0.5 min-w-0 flex-1 justify-center">
            {showNavigationLoading ? (
              <div className="flex items-center gap-3 px-3 py-2" aria-label="جارٍ تجهيز قائمة المنصة">
                {Array.from({ length: 4 }).map((_, index) => (
                  <span
                    key={`nav-loading-${index}`}
                    className={`h-4 animate-pulse rounded-full bg-gray-100 ${index === 0 ? 'w-16' : index === 1 ? 'w-24' : 'w-20'}`}
                  />
                ))}
              </div>
            ) : inlineItems.map((item, index) => {
              const clipped = index >= visibleDesktopItems;
              const icon = item.iconName ? NavIcons[item.iconName] : null;

              return (
                <div
                  key={`nav-${item.id}-${index}`}
                  className="relative group px-1.5 py-2 shrink-0"
                  aria-hidden={clipped || undefined}
                  style={clipped ? hiddenDesktopItem : undefined}
                  onMouseEnter={() => setActiveDropdown(item.id)}
                  onMouseLeave={() => {
                    setActiveDropdown(null);
                    setActiveStageId(null);
                  }}
                  onFocus={() => setActiveDropdown(item.id)}
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                      setActiveDropdown(null);
                      setActiveStageId(null);
                    }
                  }}
                >
                  <Link
                    to={item.link || '#'}
                    className="flex items-center gap-1.5 text-gray-700 font-bold hover:text-amber-500 transition-colors text-sm whitespace-nowrap"
                  >
                    {icon ? (
                      <span className="text-gray-400 group-hover:text-amber-500 transition-colors">{icon}</span>
                    ) : null}
                    {item.label}
                    {item.children ? <ChevronDown size={14} /> : null}
                  </Link>

                  {!clipped && item.children && activeDropdown === item.id ? (
                    <div className="absolute top-full right-0 w-72 sm:w-80 bg-white dark:bg-slate-900 shadow-2xl rounded-2xl border border-slate-100 dark:border-slate-800 border-t-2 border-t-amber-500 py-2.5 animate-fade-in z-50 backdrop-blur-md">
                      {item.children.map((child: Record<string, any>, childIndex: number) => {
                        if (child.isDivider) {
                          return <div key={`divider-${childIndex}`} className="h-px bg-slate-100 dark:bg-slate-800 my-1.5 mx-3" />;
                        }

                        if (child.isGroup) {
                          const hasSubjects = Array.isArray(child.subjects) && child.subjects.length > 0;
                          const isStageOpen = activeStageId === child.id;

                          return (
                            <div
                              key={`stage-${child.id}-${childIndex}`}
                              className="mx-2 my-1"
                              onMouseEnter={() => {
                                if (hasSubjects) setActiveStageId(child.id);
                              }}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  if (hasSubjects) {
                                    setActiveStageId((prev) => (prev === child.id ? null : child.id));
                                  } else {
                                    navigate(child.link || '#');
                                    setActiveDropdown(null);
                                    setActiveStageId(null);
                                  }
                                }}
                                className={`w-full px-3 py-2 text-xs font-black rounded-xl flex items-center justify-between transition-all cursor-pointer select-none text-right ${
                                  isStageOpen
                                    ? 'bg-indigo-600 text-white shadow-xs'
                                    : 'bg-slate-100/90 dark:bg-slate-800/90 text-indigo-950 dark:text-indigo-200 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 hover:text-indigo-700 dark:hover:text-indigo-300'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="text-sm shrink-0">📂</span>
                                  <span className="truncate">{child.label}</span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span
                                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded transition-colors ${
                                      isStageOpen
                                        ? 'bg-white/20 text-white'
                                        : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                                    }`}
                                  >
                                    مرحلة
                                  </span>
                                  {hasSubjects ? (
                                    <ChevronDown
                                      size={14}
                                      className={`transition-transform duration-200 ${
                                        isStageOpen ? 'rotate-180 text-white' : 'text-gray-400'
                                      }`}
                                    />
                                  ) : null}
                                </div>
                              </button>

                              {hasSubjects && isStageOpen ? (
                                <div className="mt-1 mr-2 pr-3 py-1 space-y-0.5 border-r-2 border-indigo-500/70 dark:border-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/30 rounded-lg animate-fade-in">
                                  {child.subjects.map((sub: Record<string, any>) => (
                                    <Link
                                      key={`sub-${sub.id}`}
                                      to={sub.link}
                                      onClick={() => {
                                        setActiveDropdown(null);
                                        setActiveStageId(null);
                                      }}
                                      className="block px-2.5 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-white/80 dark:hover:bg-slate-800/80 rounded-md transition-all flex items-center gap-2"
                                    >
                                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
                                      <span className="truncate">{sub.label}</span>
                                    </Link>
                                  ))}
                                  <Link
                                    to={child.link}
                                    onClick={() => {
                                      setActiveDropdown(null);
                                      setActiveStageId(null);
                                    }}
                                    className="block px-2.5 py-1.5 text-[11px] font-black text-indigo-600 dark:text-indigo-400 hover:underline pt-1 border-t border-indigo-100/70 dark:border-indigo-900/40"
                                  >
                                    استعراض كامل {child.label} ←
                                  </Link>
                                </div>
                              ) : null}
                            </div>
                          );
                        }

                        if (child.isMockExam || child.id?.includes('mock')) {
                          return (
                            <Link
                              key={`child-${child.id}-${childIndex}`}
                              to={child.link || '#'}
                              onClick={() => {
                                setActiveDropdown(null);
                                setActiveStageId(null);
                              }}
                              className="mx-2 my-1.5 px-3 py-2 text-xs font-black rounded-xl bg-gradient-to-r from-purple-50 via-purple-100/50 to-indigo-50 dark:from-purple-950/40 dark:to-indigo-950/40 text-purple-900 dark:text-purple-200 border border-purple-200/80 dark:border-purple-800/60 flex items-center justify-between shadow-xs hover:from-purple-100 hover:to-indigo-100 transition-all hover:scale-[1.01]"
                            >
                              <span className="flex items-center gap-2">
                                <Award size={15} className="text-purple-600 dark:text-purple-400 shrink-0" />
                                {child.label}
                              </span>
                              <span className="text-[10px] bg-purple-600 text-white font-black px-1.5 py-0.5 rounded-full shadow-xs">محاكاة</span>
                            </Link>
                          );
                        }

                        if (child.isPackage || child.id?.includes('packages')) {
                          return (
                            <Link
                              key={`child-${child.id}-${childIndex}`}
                              to={child.link || '#'}
                              onClick={() => {
                                setActiveDropdown(null);
                                setActiveStageId(null);
                              }}
                              className="mx-2 my-1.5 px-3 py-2 text-xs font-black rounded-xl bg-gradient-to-r from-amber-50 via-amber-100/50 to-orange-50 dark:from-amber-950/40 dark:to-orange-950/40 text-amber-950 dark:text-amber-200 border border-amber-300/80 dark:border-amber-700/60 flex items-center justify-between shadow-xs hover:from-amber-100 hover:to-orange-100 transition-all hover:scale-[1.01]"
                            >
                              <span className="flex items-center gap-2">
                                <Gift size={15} className="text-amber-600 dark:text-amber-400 shrink-0" />
                                {child.label}
                              </span>
                              <span className="text-[10px] bg-amber-500 text-white font-black px-1.5 py-0.5 rounded-full shadow-xs">عرض خاص</span>
                            </Link>
                          );
                        }

                        return (
                          <Link
                            key={`child-${child.id}-${childIndex}`}
                            to={child.link || '#'}
                            onClick={() => {
                              setActiveDropdown(null);
                              setActiveStageId(null);
                            }}
                            className="block py-2 text-xs font-bold transition-colors text-slate-700 dark:text-slate-200 hover:bg-indigo-50/70 dark:hover:bg-indigo-900/30 hover:text-indigo-700 dark:hover:text-indigo-300 px-3 mx-2 rounded-lg"
                          >
                            {child.label}
                          </Link>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })}
            {!showNavigationLoading && (hasDesktopOverflow || desktopMeasured) ? (
              <button type="button" ref={desktopMoreRef} onClick={(event) => { navigationOpenerRef.current = event.currentTarget; setIsMobileMenuOpen(true); }}
                aria-hidden={!hasDesktopOverflow || undefined}
                style={!hasDesktopOverflow ? hiddenDesktopItem : undefined}
                aria-expanded={isMobileMenuOpen} aria-haspopup="menu"
                className="flex items-center gap-1 px-1.5 py-2 text-sm font-bold text-gray-700 hover:text-amber-500 whitespace-nowrap shrink-0">
                المزيد <ChevronDown size={14} />
              </button>
            ) : null}
          </nav>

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

            {user?.role === 'student' ? (
              <div className="hidden lg:inline-flex items-center">
                <StudentMembershipBadge />
              </div>
            ) : null}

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
                      className="flex items-center gap-2 hover:opacity-85 transition-opacity"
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
                        {user.role === 'student' ? <div className="mt-2 lg:hidden"><StudentMembershipBadge /></div> : null}
                      </div>

                      {user.role === 'teacher' ? (
                        <>
                          {(user.schoolId || (user.groupIds && user.groupIds.length > 0) || !((user as any).managedPathIds?.length)) && (
                            <UserMenuItem to="/school-teacher-dashboard" icon={<LayoutGrid size={18} />} label="لوحة معلم المدرسة" />
                          )}
                          {Boolean((user as any).managedPathIds?.length || (user as any).managedSubjectIds?.length) && (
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
                          label={user.role === 'admin' ? text.adminPanel : text.dashboard}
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
                  onClick={() => { setIsSignUp(false); setIsLoginModalOpen(true); }}
                  className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white px-3 sm:px-4 py-2 rounded-lg font-bold transition-colors"
                >
                  <LogIn size={18} />
                  <span className="hidden sm:inline">{text.login}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {isMobileMenuOpen ? (
        <div role="navigation" aria-label="قائمة التنقل الكاملة" className="fixed inset-0 z-40 bg-white overflow-y-auto pb-20 animate-fade-in">
          <div className="sticky top-0 z-10 hidden border-b border-slate-100 bg-white px-4 py-3 xl:flex">
            <button
              type="button"
              ref={desktopDrawerCloseRef}
              onClick={closeNavigation}
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-100"
            >
              <X size={20} aria-hidden="true" /> إغلاق القائمة
            </button>
          </div>
          <div className="p-4 pt-20 xl:pt-4">
            {navigationMenu.map((item, index) => {
              const icon = item.iconName ? NavIcons[item.iconName] : null;

              return (
                <div key={`mobile-nav-${item.id}-${index}`} className="mb-4">
                  <Link
                    to={item.link || '#'}
                    data-mobile-nav={String(item.id || '')}
                    className="flex items-center gap-3 font-bold text-lg text-gray-800 mb-2"
                    onClick={() => setIsMobileMenuOpen(false)}
                  >
                    {icon ? <span className="text-amber-500">{icon}</span> : null}
                    {item.label}
                  </Link>

                  {item.children ? (
                    <div className="pr-9 space-y-2 border-r-2 border-gray-100 mr-1">
                      {item.children
                        .filter((child: Record<string, any>) => !child.isDivider)
                        .map((child: Record<string, any>, childIndex: number) => {
                          if (child.isGroup) {
                            const hasSubjects = Array.isArray(child.subjects) && child.subjects.length > 0;
                            const isExpanded = expandedMobileStageId === child.id;

                            return (
                              <div key={`mobile-stage-${child.id}-${childIndex}`} className="my-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (hasSubjects) {
                                      setExpandedMobileStageId((prev) => (prev === child.id ? null : child.id));
                                    } else {
                                      navigate(child.link || '#');
                                      setIsMobileMenuOpen(false);
                                    }
                                  }}
                                  className={`w-full py-2 px-3 text-xs font-black rounded-lg flex items-center justify-between transition-colors text-right ${
                                    isExpanded
                                      ? 'bg-indigo-600 text-white shadow-xs'
                                      : 'bg-slate-100 dark:bg-slate-800 text-indigo-950 dark:text-indigo-200'
                                  }`}
                                >
                                  <span className="flex items-center gap-2">
                                    <span>📂</span>
                                    <span>{child.label}</span>
                                  </span>
                                  <span className="flex items-center gap-1.5">
                                    <span
                                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                                        isExpanded
                                          ? 'bg-white/20 text-white'
                                          : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400'
                                      }`}
                                    >
                                      مرحلة
                                    </span>
                                    {hasSubjects ? (
                                      <ChevronDown
                                        size={14}
                                        className={`transition-transform duration-200 ${isExpanded ? 'rotate-180 text-white' : 'text-gray-400'}`}
                                      />
                                    ) : null}
                                  </span>
                                </button>

                                {hasSubjects && isExpanded ? (
                                  <div className="mr-3 pr-3 py-1 space-y-1 border-r-2 border-indigo-400 dark:border-indigo-600 mt-1">
                                    {child.subjects.map((sub: Record<string, any>) => (
                                      <Link
                                        key={`mobile-sub-${sub.id}`}
                                        to={sub.link}
                                        className="block py-1.5 px-2 text-xs font-bold text-slate-700 dark:text-slate-300 hover:text-indigo-600"
                                        onClick={() => setIsMobileMenuOpen(false)}
                                      >
                                        • {sub.label}
                                      </Link>
                                    ))}
                                    <Link
                                      to={child.link}
                                      className="block py-1 px-2 text-[11px] font-black text-indigo-600 dark:text-indigo-400"
                                      onClick={() => setIsMobileMenuOpen(false)}
                                    >
                                      استعراض كامل {child.label} ←
                                    </Link>
                                  </div>
                                ) : null}
                              </div>
                            );
                          }
                          if (child.isMockExam || child.id?.includes('mock')) {
                            return (
                              <Link
                                key={`mobile-child-${child.id}-${childIndex}`}
                                to={child.link || '#'}
                                className="flex items-center justify-between py-2 px-3 text-xs font-black rounded-lg bg-gradient-to-r from-purple-50 to-indigo-50 dark:from-purple-950/40 dark:to-indigo-950/40 text-purple-900 dark:text-purple-200 border border-purple-200 dark:border-purple-800 my-1"
                                onClick={() => setIsMobileMenuOpen(false)}
                              >
                                <span className="flex items-center gap-2">
                                  <Award size={14} className="text-purple-600" />
                                  {child.label}
                                </span>
                                <span className="text-[10px] bg-purple-600 text-white font-bold px-1.5 py-0.5 rounded">محاكاة</span>
                              </Link>
                            );
                          }
                          if (child.isPackage || child.id?.includes('packages')) {
                            return (
                              <Link
                                key={`mobile-child-${child.id}-${childIndex}`}
                                to={child.link || '#'}
                                className="flex items-center justify-between py-2 px-3 text-xs font-black rounded-lg bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-orange-950/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 my-1"
                                onClick={() => setIsMobileMenuOpen(false)}
                              >
                                <span className="flex items-center gap-2">
                                  <Gift size={14} className="text-amber-600" />
                                  {child.label}
                                </span>
                                <span className="text-[10px] bg-amber-500 text-white font-bold px-1.5 py-0.5 rounded">عرض</span>
                              </Link>
                            );
                          }
                          return (
                            <Link
                              key={`mobile-child-${child.id}-${childIndex}`}
                              to={child.link || '#'}
                              className="block py-1.5 px-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:text-indigo-600"
                              onClick={() => setIsMobileMenuOpen(false)}
                            >
                              {child.label}
                            </Link>
                          );
                        })}
                    </div>
                  ) : null}
                </div>
              );
            })}

            {!user ? (
              <div className="mt-6 border-t border-gray-100 pt-4">
                <button
                  type="button"
                  data-mobile-login="true"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setIsSignUp(false);
                    setIsLoginModalOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-3 font-bold text-white transition-colors hover:bg-emerald-600"
                >
                  <LogIn size={18} />
                  <span>{text.login}</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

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

      <SearchModal open={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
    </header>
  );
};

const UserMenuItem = ({ to, icon, label }: { to: string; icon: React.ReactNode; label: string }) => (
  <Link
    to={to}
    className="flex items-center gap-3 px-4 py-2 text-sm text-gray-600 dark:text-gray-200 hover:bg-blue-50 dark:hover:bg-slate-800 hover:text-blue-700 dark:hover:text-blue-400 transition-colors font-medium"
  >
    {icon}
    {label}
  </Link>
);

export { Header as OriginalHeader };
