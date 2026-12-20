import { Award, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { TaxonomyPath } from '../../content/api/content-types';

type TaxonomyPathTheme = TaxonomyPath & { themeColor?: unknown; icon?: unknown; iconUrl?: unknown };
interface DynamicPathTheme {
  primaryGradient: string;
  glowColor: string;
  borderColor: string;
  softBg: string;
  iconBg: string;
  textColor: string;
  shortDesc: string;
  icon: React.ReactNode;
}

const pathThemeColorMap: Record<string, string> = {
  purple: '#6d28d9',
  violet: '#7c3aed',
  blue: '#1d4ed8',
  sky: '#0284c7',
  cyan: '#0891b2',
  teal: '#0d9488',
  emerald: '#047857',
  green: '#16a34a',
  amber: '#d97706',
  orange: '#ea580c',
  red: '#dc2626',
  rose: '#be123c',
  indigo: '#4f46e5',
  gray: '#475569',
};

function resolvePathColorHex(color?: string, fallback = '#4f46e5'): string {
  if (!color) return fallback;
  if (color.startsWith('#')) return color;
  return pathThemeColorMap[color.toLowerCase()] || fallback;
}

function resolvePathTarget(path: TaxonomyPath): string {
  const target = path.id || path.code || path.name;
  return `/category/${encodeURIComponent(target)}`;
}

function resolveDynamicPathTheme(path: TaxonomyPath, index: number): DynamicPathTheme {
  const code = (path.code || '').toUpperCase();
  const name = path.name || '';
  const themePath = path as TaxonomyPathTheme;
  const customColor = path.color || (typeof themePath.themeColor === 'string' ? themePath.themeColor : undefined);
  const customIcon = typeof themePath.icon === 'string' ? themePath.icon : undefined;
  const customIconUrl = typeof themePath.iconUrl === 'string' ? themePath.iconUrl : undefined;
  // 1. National Nafes Benchmark Exam (Saudi Royal Emerald)
  if (customColor === 'emerald' || code === 'NAFES' || name.includes('نافس')) {
    return {
      primaryGradient: 'from-emerald-600 via-emerald-700 to-teal-800',
      glowColor: 'rgba(5, 150, 105, 0.35)',
      borderColor: '#a7f3d0',
      softBg: '#047857',
      iconBg: '#047857',
      textColor: '#ffffff',
      shortDesc: 'معايير • نماذج • تدريب',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" className="w-7 h-7 sm:w-8 sm:h-8" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 2L3 7v6c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-9-5z" fill="currentColor" fillOpacity="0.18" strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M12 7l1.8 3.6 4 .6-2.9 2.8.7 4-3.6-1.9-3.6 1.9.7-4-2.9-2.8 4-.6L12 7z" fill="#facc15" stroke="#eab308" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      ),
    };
  }
  // 2. Tahsili Scientific Achievement (Deep Royal Blue)
  if (customColor === 'blue' || code === 'TAHSILI' || name.includes('تحصيلي')) {
    return {
      primaryGradient: 'from-blue-600 via-indigo-700 to-blue-800',
      glowColor: 'rgba(29, 78, 216, 0.35)',
      borderColor: '#bfdbfe',
      softBg: '#1d4ed8',
      iconBg: '#1d4ed8',
      textColor: '#ffffff',
      shortDesc: 'تأسيس • تجميعات • اختبارات',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" className="w-7 h-7 sm:w-8 sm:h-8" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="2.8" fill="#38bdf8"/>
          <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(30 12 12)" strokeLinecap="round"/>
          <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-30 12 12)" strokeLinecap="round"/>
        </svg>
      ),
    };
  }

  // 3. Qudrat General Aptitude (Royal Purple / Violet)
  if (customColor === 'purple' || code.includes('QUDRAT') || name.includes('قدرات')) {
    return {
      primaryGradient: 'from-purple-600 via-indigo-700 to-violet-800',
      glowColor: 'rgba(109, 40, 217, 0.35)',
      borderColor: '#ddd6fe',
      softBg: '#6d28d9',
      iconBg: '#6d28d9',
      textColor: '#ffffff',
      shortDesc: 'تأسيس • تدريب • محاكاة',
      icon: (
        <svg viewBox="0 0 24 24" fill="none" className="w-7 h-7 sm:w-8 sm:h-8" stroke="currentColor" strokeWidth="1.8">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" fill="#facc15" fillOpacity="0.25" stroke="#facc15" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      ),
    };
  }

  // 4. Custom Path with color defined in Admin Panel
  if (customColor) {
    const hex = resolvePathColorHex(customColor);
    return {
      primaryGradient: `from-slate-800 to-slate-950`,
      glowColor: `${hex}40`,
      borderColor: `${hex}55`,
      softBg: hex,
      iconBg: hex,
      textColor: '#ffffff',
      shortDesc: path.description ? path.description.slice(0, 32) : 'تأسيس • نماذج • تدريب',
      icon: customIconUrl ? (
        <img src={customIconUrl} alt="" className="w-7 h-7 sm:w-8 sm:h-8 object-contain" />
      ) : customIcon ? (
        <span className="text-2xl">{customIcon}</span>
      ) : (
        <Award size={26} />
      ),
    };
  }

  // 5. Fallback Vibrant Palettes for dynamically added paths
  const fallback = [
    { color: '#d97706', glow: 'rgba(217, 119, 6, 0.35)' },
    { color: '#be123c', glow: 'rgba(190, 18, 60, 0.35)' },
    { color: '#0d9488', glow: 'rgba(13, 148, 136, 0.35)' },
  ][index % 3];

  return {
    primaryGradient: '',
    glowColor: fallback.glow,
    borderColor: '#ffffff30',
    softBg: fallback.color,
    iconBg: fallback.color,
    textColor: '#ffffff',
    shortDesc: path.description ? path.description.slice(0, 32) : 'تأسيس • نماذج • تدريب',
    icon: <Sparkles size={26} />,
  };
}

export function OrganicPathCard({ path, index }: { path: TaxonomyPath; index: number }) {
  const theme = resolveDynamicPathTheme(path, index);
  const targetUrl = resolvePathTarget(path);

  return (
    <Link
      to={targetUrl}
      data-testid={`path-card-${path.code || index}`}
      className="group relative block min-h-[140px] sm:min-h-[155px] rounded-3xl p-5 text-center text-white shadow-md transition-all duration-300 hover:-translate-y-2 hover:shadow-2xl hover:scale-[1.02] active:scale-[0.98] overflow-hidden border border-white/15"
      style={{
        backgroundColor: theme.softBg,
        boxShadow: `0 10px 24px -4px ${theme.glowColor}`,
      }}
    >
      {/* Radial soft highlight matching category page cards */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.22),transparent_55%)] pointer-events-none" />

      <div className="relative z-10 flex flex-col items-center justify-center">
        {/* Frosted translucent icon container */}
        <div className="mb-3 inline-flex h-12 w-12 sm:h-13 sm:w-13 items-center justify-center rounded-2xl bg-white/20 shadow-xs backdrop-blur-md group-hover:scale-110 group-hover:-rotate-3 group-hover:bg-white/30 transition-all duration-300 border border-white/15 text-white">
          {theme.icon}
        </div>

        {/* Big Bold White Title */}
        <h3 className="mb-1 text-xl sm:text-2xl font-black leading-tight text-white tracking-tight break-words">
          {path.name}
        </h3>

        {/* Clean, short, minimal subtitle */}
        <div className="text-white/85 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 mt-0.5">
          {theme.shortDesc}
        </div>
      </div>
    </Link>
  );
}
