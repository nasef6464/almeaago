import { type ReactNode, useLayoutEffect, useRef } from 'react';
import './automaticChoiceGrid.css';

interface Props {
  children: ReactNode;
  className?: string;
  changeKey: string;
  count: number;
  hasImages?: boolean;
  hasLongMath?: boolean;
}

function measureUnwrapped(text: HTMLElement): number {
  const sample = text.cloneNode(true) as HTMLElement;
  sample.classList.add('automatic-choice-probe');
  sample.setAttribute('aria-hidden', 'true');
  text.after(sample);
  try {
    return Math.ceil(sample.getBoundingClientRect().width);
  } finally {
    sample.remove();
  }
}

/** Choose one shared column count using the widest rendered choice, not an authored layout. */
export function AutomaticChoiceGrid({ children, className, changeKey, count, hasImages, hasLongMath }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    let preferred = 108;
    let alive = true;
    const place = () => {
      const available = grid.clientWidth;
      const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
      const upper = Math.min(count, desktop.matches ? 4 : 2);
      const candidates = [4, 3, 2];
      // Four and six choices use complete rows when possible. Five choices can
      // use three or two; both leave only one unused grid slot.
      const fitting = candidates.find(n => n <= upper &&
        (n === 2 || count <= 5 || count % n === 0) &&
        !(count === 4 && n === 3) && n * preferred + (n - 1) * gap <= available);
      grid.style.setProperty('--automatic-choice-columns', String(fitting ?? 1));
    };
    const measure = () => {
      if (!alive) return;
      const widths = [...grid.querySelectorAll<HTMLElement>('.choice-fit-text')].map(measureUnwrapped);
      // This is the space outside the rendered text: labels, padding, border
      // and (in an attempt) the radio mark. The column calculation is shared.
      const chrome = parseFloat(getComputedStyle(grid).getPropertyValue('--choice-fit-chrome')) || 70;
      preferred = Math.max(hasImages ? 200 : 108, chrome + Math.max(0, ...widths));
      place();
    };
    measure();
    const observer = new ResizeObserver(place);
    observer.observe(grid);
    desktop.addEventListener('change', place);
    void document.fonts.ready.then(measure);
    document.fonts.addEventListener('loadingdone', measure);
    return () => {
      alive = false;
      observer.disconnect();
      desktop.removeEventListener('change', place);
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [changeKey, count, hasImages]);

  return <div ref={ref} data-long-math={hasLongMath || undefined} className={`automatic-choice-grid ${className ?? ''}`} role="group" aria-label="الاختيارات">{children}</div>;
}
