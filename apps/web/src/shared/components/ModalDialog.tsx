import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

export type ModalDialogProps = {
  open: boolean;
  title: string;
  titleId?: string;
  subtitle?: ReactNode;
  error?: string | null;
  maxWidthClassName?: string;
  closeLabel?: string;
  closeDisabled?: boolean;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
};

/**
 * Canonical accessible dialog shell built on the native `<dialog>` element:
 * provides modal focus trapping, Escape dismissal, trigger focus restoration,
 * and an in-dialog `role="alert"` error slot so failures are never hidden
 * behind a viewport backdrop (QF-17).
 */
export function ModalDialog({
  open,
  title,
  titleId = 'almeaa-modal-dialog-title',
  subtitle,
  error,
  maxWidthClassName = 'max-w-2xl',
  closeLabel = 'إغلاق النافذة',
  closeDisabled = false,
  onClose,
  children,
  footer,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
      openerRef.current?.focus();
      openerRef.current = null;
    }
    return () => {
      if (dialog.open) {
        dialog.close();
        openerRef.current?.focus();
        openerRef.current = null;
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      dir="rtl"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!closeDisabled) onClose();
      }}
      className={`m-auto w-[94%] ${maxWidthClassName} max-h-[92vh] overflow-y-auto rounded-3xl bg-white p-6 text-right shadow-2xl backdrop:bg-slate-950/60`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="min-w-0">
          <h2 id={titleId} className="text-lg font-black text-slate-900">
            {title}
          </h2>
          {subtitle ? <div className="mt-1 text-xs font-bold text-slate-500">{subtitle}</div> : null}
        </div>
        <button
          type="button"
          disabled={closeDisabled}
          onClick={onClose}
          aria-label={closeLabel}
          className="rounded-xl p-2 text-slate-600 transition hover:bg-slate-100 disabled:opacity-50"
        >
          <X size={20} />
        </button>
      </div>

      {error ? (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800"
        >
          {error}
        </div>
      ) : null}

      <div className="mt-4">{children}</div>

      {footer ? <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">{footer}</div> : null}
    </dialog>
  );
}
