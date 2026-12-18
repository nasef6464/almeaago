import { useEffect, useState } from 'react';

export function useAttemptNightMode() {
  const [isNightMode, setIsNightMode] = useState(() => {
    if (typeof document === 'undefined') return false;
    return document.documentElement.classList.contains('dark') || localStorage.getItem('almeaa_theme') === 'dark';
  });

  useEffect(() => {
    const handleThemeChange = (event: Event) => {
      const theme = (event as CustomEvent<{ theme: 'light' | 'dark' }>).detail?.theme;
      if (theme) setIsNightMode(theme === 'dark');
    };
    window.addEventListener('almeaa_theme_change', handleThemeChange);
    return () => window.removeEventListener('almeaa_theme_change', handleThemeChange);
  }, []);

  const toggleNightMode = () => {
    const next = !isNightMode;
    setIsNightMode(next);
    document.documentElement.classList.toggle('dark', next);
    try {
      localStorage.setItem('almeaa_theme', next ? 'dark' : 'light');
    } catch {
      // Ignore storage access failures in private browsing modes.
    }
    window.dispatchEvent(new CustomEvent('almeaa_theme_change', { detail: { theme: next ? 'dark' : 'light' } }));
  };

  return { isNightMode, toggleNightMode };
}
