import { useEffect, useState } from 'react';

export function useCourseSidebar() {
  // The desktop syllabus is in-flow, while the narrow-screen syllabus is a
  // modal-like overlay. Never carry an implicit desktop open state into it.
  const [isDesktopLayout, setIsDesktopLayout] = useState(() =>
    typeof window === 'undefined' || window.matchMedia('(min-width: 1280px)').matches,
  );
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [narrowSidebarOpen, setNarrowSidebarOpen] = useState(false);
  const isSidebarOpen = isDesktopLayout ? desktopSidebarOpen : narrowSidebarOpen;
  const setIsSidebarOpen = isDesktopLayout ? setDesktopSidebarOpen : setNarrowSidebarOpen;
  useEffect(() => {
    const query = window.matchMedia('(min-width: 1280px)');
    const syncLayout = () => {
      if (!query.matches && document.getElementById('course-player-syllabus')?.contains(document.activeElement)) {
        document.querySelector<HTMLButtonElement>('button[aria-controls="course-player-syllabus"]')?.focus();
      }
      setNarrowSidebarOpen(false);
      setIsDesktopLayout(query.matches);
    };
    query.addEventListener('change', syncLayout);
    // Synchronize if the viewport changed between the initial render and effect.
    syncLayout();
    return () => query.removeEventListener('change', syncLayout);
  }, []);

  useEffect(() => {
    if (!isSidebarOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isDesktopLayout) setNarrowSidebarOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isSidebarOpen, isDesktopLayout]);

  return { isDesktopLayout, narrowSidebarClose: () => setNarrowSidebarOpen(false), isSidebarOpen, setIsSidebarOpen };
}
