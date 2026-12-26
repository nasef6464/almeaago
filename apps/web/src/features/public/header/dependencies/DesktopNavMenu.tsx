import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, ChevronDown, Gift } from 'lucide-react';
import type { HeaderNavItem } from '../navigation';
import { NavIcons } from './headerNavIcons';

// These nodes keep intrinsic width for ResizeObserver, never take up inline
// space, and are not interactive or exposed to assistive technology.
const hiddenDesktopItem: React.CSSProperties = { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', width: 'max-content', top: 0, left: 0 };

interface DesktopNavMenuProps {
  desktopNavRef: React.RefObject<HTMLElement | null>;
  desktopMoreRef: React.RefObject<HTMLButtonElement | null>;
  navigationOpenerRef: React.RefObject<HTMLButtonElement | null>;
  inlineItems: HeaderNavItem[];
  visibleDesktopItems: number;
  showNavigationLoading: boolean;
  hasDesktopOverflow: boolean;
  desktopMeasured: boolean;
  isMobileMenuOpen: boolean;
  activeDropdown: string | null;
  activeStageId: string | null;
  setActiveDropdown: React.Dispatch<React.SetStateAction<string | null>>;
  setActiveStageId: React.Dispatch<React.SetStateAction<string | null>>;
  setIsMobileMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export function DesktopNavMenu({
  desktopNavRef,
  desktopMoreRef,
  navigationOpenerRef,
  inlineItems,
  visibleDesktopItems,
  showNavigationLoading,
  hasDesktopOverflow,
  desktopMeasured,
  isMobileMenuOpen,
  activeDropdown,
  activeStageId,
  setActiveDropdown,
  setActiveStageId,
  setIsMobileMenuOpen,
}: DesktopNavMenuProps) {
  const navigate = useNavigate();
  return (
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
                {item.children.map((child, childIndex) => {
                  if ('isDivider' in child) {
                    return <div key={`divider-${childIndex}`} className="h-px bg-slate-100 dark:bg-slate-800 my-1.5 mx-3" />;
                  }

                  if ('isGroup' in child) {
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
                            {child.subjects.map((sub) => (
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
        <button type="button" ref={desktopMoreRef} onClick={(event) => { navigationOpenerRef.current = event.currentTarget; setIsMobileMenuOpen(open => !open); }}
          aria-hidden={!hasDesktopOverflow || undefined}
          style={!hasDesktopOverflow ? hiddenDesktopItem : undefined}
          aria-expanded={isMobileMenuOpen} aria-haspopup="menu"
          className="flex cursor-pointer items-center gap-1 px-1.5 py-2 text-sm font-bold text-gray-700 hover:text-amber-500 whitespace-nowrap shrink-0">
          المزيد <ChevronDown size={14} />
        </button>
      ) : null}
    </nav>
  );
}
