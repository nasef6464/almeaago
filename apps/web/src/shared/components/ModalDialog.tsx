import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { createModalStack, getFocusableElements, nextFocusIndex } from './modalFocus';

// Single shared modal for the whole platform: focus trap, Escape to close,
// focus restored to the trigger on close, aria-modal, RTL by default.
// New dialogs must build on this instead of hand-rolling fixed overlays,
// and confirmations must use ConfirmDialog instead of the browser dialog.

const openDialogs = createModalStack();

export interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  /** Use "alertdialog" for destructive confirmations. */
  role?: 'dialog' | 'alertdialog';
  dir?: 'rtl' | 'ltr';
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  /** Extra classes for the panel (width overrides etc.). */
  panelClassName?: string;
  testId?: string;
}

export function ModalDialog({
  open,
  onClose,
  title,
  description,
  children,
  role = 'dialog',
  dir = 'rtl',
  closeOnBackdrop = true,
  closeOnEscape = true,
  panelClassName = '',
  testId,
}: ModalDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dialogIdRef = useRef<symbol | null>(null);
  if (!dialogIdRef.current) dialogIdRef.current = Symbol('modal-dialog');
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const titleId = `modal-title-${uid}`;
  const descriptionId = `modal-description-${uid}`;

  useEffect(() => {
    if (!open) return;
    const dialogId = dialogIdRef.current as symbol;
    openDialogs.push(dialogId);
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const panel = panelRef.current;
    if (panel) {
      const autofocus = panel.querySelector<HTMLElement>('[data-modal-autofocus]');
      const target = autofocus ?? getFocusableElements(panel)[0] ?? panel;
      target.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (!openDialogs.isTop(dialogId)) return;
      if (event.key === 'Escape' && closeOnEscape) {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = getFocusableElements(panelRef.current);
      const currentIndex = focusable.indexOf(document.activeElement as HTMLElement);
      const nextIndex = nextFocusIndex(currentIndex, focusable.length, event.shiftKey);
      event.preventDefault();
      if (nextIndex >= 0) focusable[nextIndex].focus();
      else panelRef.current.focus();
    };
    document.addEventListener('keydown', onKeyDown, true);

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      openDialogs.remove(dialogId);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [open, closeOnEscape]);

  if (!open) return null;

  const dialog = (
    <div
      dir={dir}
      data-testid={testId}
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
      onMouseDown={(event) => {
        const target = event.target as HTMLElement;
        if (closeOnBackdrop && (target === event.currentTarget || target.dataset.modalBackdrop)) {
          onClose();
        }
      }}
    >
      <div
        aria-hidden="true"
        data-modal-backdrop="true"
        className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm"
      />
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={`relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-white p-6 text-right shadow-2xl outline-none ${panelClassName}`}
      >
        <h2 id={titleId} className="text-lg font-black text-slate-900">
          {title}
        </h2>
        {description ? (
          <p id={descriptionId} className="mt-2 whitespace-pre-line text-sm font-bold leading-6 text-slate-600">
            {description}
          </p>
        ) : null}
        {children}
      </div>
    </div>
  );

  // Portal keeps the dialog out of transformed/overflow ancestors; the
  // inline fallback keeps server-side rendering (and unit tests) working.
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
}
