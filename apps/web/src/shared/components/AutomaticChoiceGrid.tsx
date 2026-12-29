import { type ReactNode, useLayoutEffect, useRef } from 'react';
import './automaticChoiceGrid.css';
import { choiceGridColumns, choiceGridDirection, isWideChoiceContainer } from '../choiceGridLayout';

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
    // The question's own text decides the choice layout: an English question
    // lays its choices out left-to-right even when a choice is only a number
    // or a formula. Read the stem rendered outside this grid, never an option.
    let directionHost: HTMLElement | null = grid.parentElement;
    while (directionHost) {
      const stem = Array.from(directionHost.querySelectorAll<HTMLElement>('.question-rich-content[dir]'))
        .find(element => !grid.contains(element));
      if (stem) {
        grid.dataset.choiceDirection = choiceGridDirection(stem.getAttribute('dir'));
        break;
      }
      directionHost = directionHost.parentElement;
    }
    const card = grid.closest<HTMLElement>('[data-learner-figure-fit]');
    let chrome = 70;
    let widestText = 0;
    let alive = true;
    let frameRequest = 0;
    let measuredWidth = -1;
    let lastFit = '';

    const measure = (available: number) => {
      widestText = 0;
      for (const text of grid.querySelectorAll<HTMLElement>('.choice-fit-text')) {
        widestText = Math.max(widestText, measureUnwrapped(text));
      }
      chrome = parseFloat(getComputedStyle(grid).getPropertyValue('--choice-fit-chrome')) || 70;
      measuredWidth = available;
      lastFit = '';
    };
    const place = () => {
      frameRequest = 0;
      if (!alive) return;
      const available = grid.clientWidth;
      if (available !== measuredWidth) measure(available);
      const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
      // Artwork sits below its choice body. Measure the real widest rendered
      // text/table even in mixed questions, and the actual CSS artwork frame.
      const probe = artworkProbe.current;
      const frame = probe?.getBoundingClientRect().width ?? 0;
      const artworkTile = grid.querySelector<HTMLElement>('.choice-artwork-tile');
      const tileStyle = artworkTile ? getComputedStyle(artworkTile) : undefined;
      const artworkChrome = tileStyle ? ['padding-left','padding-right','border-left-width','border-right-width']
        .reduce((sum, key) => sum + (parseFloat(tileStyle.getPropertyValue(key)) || 0), 0) : 0;
      const preferred = Math.max(72, chrome + widestText, hasImages ? frame + artworkChrome + 4 : 0);
      const columns = String(choiceGridColumns({
        count, hasImages, available, preferred, gap, desktop: isWideChoiceContainer(available),
      }));
      if (grid.style.getPropertyValue('--automatic-choice-columns') !== columns) {
        grid.style.setProperty('--automatic-choice-columns', columns);
      }
      if (card && probe) {
        // The fit writes card/grid heights. Never use those self-mutated heights
        // as invalidation inputs: observer callbacks after a fit are no-ops.
        const cardTop = card.getBoundingClientRect().top;
        const intrinsic = [
          available, columns, window.visualViewport?.height ?? window.innerHeight,
          Math.round(cardTop + window.scrollY),
          Math.round(grid.getBoundingClientRect().top - cardTop),
          probe.getBoundingClientRect().height,
        ].join(':');
        if (lastFit !== intrinsic) {
          lastFit = intrinsic;
          fitArtworkToViewport(grid, card, probe);
        }
      }
    };
    const schedule = () => {
      if (alive && !frameRequest) frameRequest = requestAnimationFrame(place);
    };
    const fontsChanged = () => {
      measuredWidth = -1;
      schedule();
    };
    // Out-of-observer animation frames coalesce viewport resize, CSS font
    // loading and intrinsic stem/artwork changes without a resize feedback loop.
    schedule();
    const observer = new ResizeObserver(schedule);
    observer.observe(grid);
    if (artworkProbe.current) observer.observe(artworkProbe.current);
    if (card) observer.observe(card);
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    void document.fonts.ready.then(fontsChanged);
    document.fonts.addEventListener('loadingdone', fontsChanged);
    return () => {
      alive = false;
      if (frameRequest) cancelAnimationFrame(frameRequest);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      card?.style.removeProperty('--learner-figure-fit-block');
      document.fonts.removeEventListener('loadingdone', fontsChanged);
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
