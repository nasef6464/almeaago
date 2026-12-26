import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, ChevronDown, Gift, LogIn, X } from 'lucide-react';
import type { HeaderNavChild, HeaderNavGroupChild, HeaderNavItem, HeaderNavLeafChild } from '../navigation';
import type { HeaderUser } from './header-types';
import { NavIcons } from './headerNavIcons';

interface MobileMenuProps {
  navigationMenu: HeaderNavItem[];
  user: HeaderUser | null;
  expandedMobileStageId: string | null;
  setExpandedMobileStageId: React.Dispatch<React.SetStateAction<string | null>>;
  setIsMobileMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  closeNavigation: () => void;
  desktopDrawerCloseRef: React.RefObject<HTMLButtonElement | null>;
  onOpenLogin: () => void;
  text: { login: string };
}

export function MobileMenu({
  navigationMenu,
  user,
  expandedMobileStageId,
  setExpandedMobileStageId,
  setIsMobileMenuOpen,
  closeNavigation,
  desktopDrawerCloseRef,
  onOpenLogin,
  text,
}: MobileMenuProps) {
  const navigate = useNavigate();
  // The full menu already exposes each path's mock exams below its subjects.
  // Avoid a second link labelled like the path but opening its mock tab.
  const pathMocks = new Set(navigationMenu.flatMap(item =>
    (item.children || []).flatMap(child => 'isMockExam' in child && child.isMockExam ? [child.link] : []),
  ));
  return (
    <div role="navigation" aria-label="قائمة التنقل الكاملة" className="fixed inset-0 z-40 bg-white overflow-y-auto pb-20 animate-fade-in xl:absolute xl:inset-auto xl:top-full xl:left-[max(1.5rem,calc(50%-24rem))] xl:max-h-[calc(100dvh-6rem)] xl:w-96 xl:rounded-2xl xl:border xl:border-slate-200 xl:pb-0 xl:shadow-xl">
      <div className="sticky top-0 z-10 hidden border-b border-slate-100 bg-white px-4 py-3 xl:flex">
        <button
          type="button"
          ref={desktopDrawerCloseRef}
          onClick={closeNavigation}
          className="inline-flex cursor-pointer h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-100"
        >
          <X size={20} aria-hidden="true" /> إغلاق القائمة
        </button>
      </div>
      <div className="p-4 pt-20 xl:pt-4">
        {navigationMenu.map((item, index) => {
          const icon = item.iconName ? NavIcons[item.iconName] : null;

          return (
            <div key={`mobile-nav-${item.id}-${index}`} className="mb-4">
              {!item.link || item.link === '#' ? (
                <h3 className="mb-2 text-lg font-bold text-gray-800">{item.label}</h3>
              ) : <Link
                to={item.link}
                data-mobile-nav={String(item.id || '')}
                className="flex items-center gap-3 font-bold text-lg text-gray-800 mb-2"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                {icon ? <span className="text-amber-500">{icon}</span> : null}
                {item.label}
              </Link>}

              {item.children ? (
                <div className="pr-9 space-y-2 border-r-2 border-gray-100 mr-1">
                  {item.children
                    .filter((child: HeaderNavChild): child is HeaderNavGroupChild | HeaderNavLeafChild => !('isDivider' in child))
                    .map((child, childIndex) => {
                      if ('isGroup' in child) {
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
                                {child.subjects.map((sub) => (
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
                      if (item.id === 'mock-exams' && pathMocks.has(child.link)) return null;
                      if (child.isMockExam || item.id === 'mock-exams') {
                        return (
                          <Link
                            key={`mobile-child-${child.id}-${childIndex}`}
                            to={child.link || '#'}
                            className="flex items-center justify-between py-2 px-3 text-xs font-black rounded-lg bg-gradient-to-r from-purple-50 to-indigo-50 dark:from-purple-950/40 dark:to-indigo-950/40 text-purple-900 dark:text-purple-200 border border-purple-200 dark:border-purple-800 my-1"
                            onClick={() => setIsMobileMenuOpen(false)}
                          >
                            <span className="flex items-center gap-2">
                              <Award size={14} className="text-purple-600" />
                              {item.id === 'mock-exams' ? `اختبارات محاكية ${child.label}` : child.label}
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
              onClick={onOpenLogin}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-3 font-bold text-white transition-colors hover:bg-emerald-600"
            >
              <LogIn size={18} />
              <span>{text.login}</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
