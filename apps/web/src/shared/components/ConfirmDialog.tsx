import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ModalDialog } from './ModalDialog';

// Unified replacement for the browser's native confirmation dialog.
// Either render <ConfirmDialog> controlled, or use useConfirmDialog() for a
// promise-based call that keeps existing handler logic unchanged:
//   const { askConfirm, confirmDialog } = useConfirmDialog();
//   if (!(await askConfirm({ title, description }))) return;
//   ...render {confirmDialog} once in the page.

export interface ConfirmDialogProps {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" (default) for deletions, "primary" for neutral confirmations. */
  variant?: 'danger' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'تأكيد',
  cancelLabel = 'إلغاء',
  variant = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  return (
    <ModalDialog
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      role="alertdialog"
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
      testId="confirm-dialog"
    >
      <div className="mt-5 flex flex-wrap items-center justify-start gap-2">
        <button
          type="button"
          data-testid="confirm-dialog-confirm"
          disabled={busy}
          onClick={onConfirm}
          className={`rounded-xl px-5 py-2.5 text-sm font-black text-white disabled:opacity-50 ${
            variant === 'danger' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700'
          }`}
        >
          {busy ? 'جارٍ التنفيذ...' : confirmLabel}
        </button>
        {/* Safe default: initial focus lands on cancel, not on the destructive action. */}
        <button
          type="button"
          data-testid="confirm-dialog-cancel"
          data-modal-autofocus
          disabled={busy}
          onClick={onCancel}
          className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-black text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          {cancelLabel}
        </button>
      </div>
    </ModalDialog>
  );
}

export interface ConfirmRequestOptions {
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'danger' | 'primary';
}

interface PendingConfirm {
  options: ConfirmRequestOptions;
  resolve: (confirmed: boolean) => void;
}

export function useConfirmDialog(): {
  askConfirm: (options: ConfirmRequestOptions) => Promise<boolean>;
  confirmDialog: ReactNode;
} {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);

  const settle = useCallback((confirmed: boolean) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(confirmed);
  }, []);

  const askConfirm = useCallback(
    (options: ConfirmRequestOptions) =>
      new Promise<boolean>((resolve) => {
        // A second request supersedes the first; never leave a caller hanging.
        pendingRef.current?.resolve(false);
        const next: PendingConfirm = { options, resolve };
        pendingRef.current = next;
        setPending(next);
      }),
    [],
  );

  useEffect(
    () => () => {
      pendingRef.current?.resolve(false);
      pendingRef.current = null;
    },
    [],
  );

  const confirmDialog = pending ? (
    <ConfirmDialog
      open
      title={pending.options.title}
      description={pending.options.description}
      confirmLabel={pending.options.confirmLabel}
      cancelLabel={pending.options.cancelLabel}
      variant={pending.options.variant}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
    />
  ) : null;

  return { askConfirm, confirmDialog };
}
