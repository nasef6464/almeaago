import { type ReactNode, useLayoutEffect, useRef } from 'react';
import './automaticChoiceGrid.css';

interface Props {
  children: ReactNode;
  className?: string;
  changeKey: string;
  count: number;
  hasImages?: boolean;
  hasLongMath?: boolean;
  separatesStemArtwork?: boolean;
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

function fitArtworkToViewport(grid: HTMLElement, card: HTMLElement, artworkProbe: HTMLElement) {
  const property = '--learner-figure-fit-block';
  card.style.removeProperty(property);
  const bottom = (window.visualViewport?.height ?? window.innerHeight) - 8;
  const cardTop = card.getBoundingClientRect().top;
  const topOnEntry = Math.min(cardTop + window.scrollY, bottom / 2);
  const fits = () => grid.getBoundingClientRect().bottom - cardTop + topOnEntry <= bottom;
  if (fits()) return;

  // These two dimensions come from the same CSS scales as the visible figures.
  let high = parseFloat(getComputedStyle(artworkProbe).paddingTop);
  let low = artworkProbe.getBoundingClientRect().height - high;
  const apply = (height: number) => card.style.setProperty(property, `${height}px`);
  apply(low);
  // A sticky header, long text or a small viewport can make fit impossible.
  // Leave every option in the normal flow rather than clip it or shrink text.
  if (!fits()) return;
  while (high - low > 1) {
    const probe = Math.floor((low + high) / 2);
    if (probe <= low) break;
    apply(probe);
    if (fits()) low = probe;
    else high = probe;
  }
  apply(low);
}

/** Choose one shared column count using the widest rendered choice, not an authored layout. */
export function AutomaticChoiceGrid({ children, className, changeKey, count, hasImages, hasLongMath, separatesStemArtwork }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const artworkProbe = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    const card = grid.closest<HTMLElement>('[data-learner-figure-fit]');
    const desktop = window.matchMedia('(min-width: 1024px)');
    let chrome = 70;
    let widestArtworkText = 0;
    let widestText = 0;
    let alive = true;
    const place = () => {
      const available = grid.clientWidth;
      const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
      const artworkWidth = artworkProbe.current?.getBoundingClientRect().width ?? 0;
      // A readable figure frame costs space in addition to its own choice text.
      const preferred = Math.max(108, chrome + widestText,
        hasImages ? chrome + widestArtworkText + artworkWidth + 6 : 0);
      const upper = Math.min(count, desktop.matches ? 4 : 2);
      const candidates = [4, 3, 2];
      // Four and six choices use complete rows when possible. Five choices can
      // use three or two; both leave only one unused grid slot.
      const fitting = candidates.find(n => n <= upper &&
        (n === 2 || count <= 5 || count % n === 0) &&
        !(count === 4 && n === 3) && n * preferred + (n - 1) * gap <= available);
      grid.style.setProperty('--automatic-choice-columns', String(fitting ?? 1));
      if (card && artworkProbe.current) fitArtworkToViewport(grid, card, artworkProbe.current);
    };
    const measure = () => {
      if (!alive) return;
      widestText = 0;
      widestArtworkText = 0;
      for (const text of grid.querySelectorAll<HTMLElement>('.choice-fit-text')) {
        const width = measureUnwrapped(text);
        widestText = Math.max(widestText, width);
        if (text.closest('.choice-artwork-tile')?.querySelector('.automatic-choice-artwork:not([aria-hidden])')) {
          widestArtworkText = Math.max(widestArtworkText, width);
        }
      }
      // This is the space outside the rendered text: labels, padding, border
      // and (in an attempt) the radio mark. The column calculation is shared.
      chrome = parseFloat(getComputedStyle(grid).getPropertyValue('--choice-fit-chrome')) || 70;
      place();
    };
    measure();
    const observer = new ResizeObserver(place);
    observer.observe(grid);
    if (artworkProbe.current) observer.observe(artworkProbe.current);
    if (card) observer.observe(card);
    window.addEventListener('resize', place);
    window.visualViewport?.addEventListener('resize', place);
    desktop.addEventListener('change', place);
    void document.fonts.ready.then(measure);
    document.fonts.addEventListener('loadingdone', measure);
    return () => {
      alive = false;
      observer.disconnect();
      desktop.removeEventListener('change', place);
      window.removeEventListener('resize', place);
      window.visualViewport?.removeEventListener('resize', place);
      card?.style.removeProperty('--learner-figure-fit-block');
      document.fonts.removeEventListener('loadingdone', measure);
    };
  }, [changeKey, count, hasImages]);

  return <>
    {separatesStemArtwork ? <p aria-hidden="true" className="learner-choices-heading">الاختيارات</p> : null}
    <div ref={ref} data-long-math={hasLongMath || undefined} className={`automatic-choice-grid learner-figure-scale ${className ?? ''}`} role="group" aria-label="الاختيارات">
      {children}
    </div>
    {hasImages ? <span ref={artworkProbe} aria-hidden="true" className="choice-artwork-probe learner-figure-scale" /> : null}
  </>;
}
