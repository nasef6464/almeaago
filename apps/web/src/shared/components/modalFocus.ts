// Pure focus-trap helpers for ModalDialog, kept DOM-light so they can be
// unit-tested with node:test without a browser environment.

export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

interface FocusableLike {
  tabIndex: number;
  hasAttribute(name: string): boolean;
  getAttribute(name: string): string | null;
}

export function isFocusableCandidate(element: FocusableLike): boolean {
  if (element.tabIndex < 0) return false;
  if (element.hasAttribute('disabled')) return false;
  if (element.getAttribute('aria-hidden') === 'true') return false;
  return true;
}

export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isFocusableCandidate,
  );
}

/**
 * Index that Tab / Shift+Tab should move to inside the trap.
 * Returns -1 when there is nothing focusable (focus stays on the panel).
 * A current index of -1 (focus escaped or on the panel) enters at the
 * first element, or the last one when tabbing backwards.
 */
export function nextFocusIndex(currentIndex: number, count: number, shiftKey: boolean): number {
  if (count <= 0) return -1;
  if (currentIndex < 0 || currentIndex >= count) return shiftKey ? count - 1 : 0;
  return shiftKey ? (currentIndex - 1 + count) % count : (currentIndex + 1) % count;
}

/**
 * Stack of currently open dialogs. Only the topmost dialog answers
 * Escape / Tab, so nested dialogs close one layer at a time.
 */
export interface ModalStack {
  push(id: symbol): void;
  remove(id: symbol): void;
  isTop(id: symbol): boolean;
  readonly size: number;
}

export function createModalStack(): ModalStack {
  const stack: symbol[] = [];
  return {
    push(id) {
      if (!stack.includes(id)) stack.push(id);
    },
    remove(id) {
      const index = stack.indexOf(id);
      if (index >= 0) stack.splice(index, 1);
    },
    isTop(id) {
      return stack.length > 0 && stack[stack.length - 1] === id;
    },
    get size() {
      return stack.length;
    },
  };
}
