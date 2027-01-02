import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ModalDialog } from './ModalDialog';

// Unified replacement for the browser's native prompt dialog, mirroring
// ConfirmDialog/useConfirmDialog: promise-based, same call-site shape.
//   const { askInput, inputDialog } = useInputDialog();
//   const value = await askInput({ title, label, defaultValue });
//   ...render {inputDialog} once in the page.
// Confirm resolves the entered string (possibly empty); cancel, Escape,
// backdrop and unmount resolve null, exactly like the native prompt, so caller
// validation and payloads stay unchanged.

export interface InputDialogProps {
  open: boolean;
  title: ReactNode;
  label: ReactNode;
  description?: ReactNode;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  inputMode?: 'text' | 'numeric' | 'decimal';
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

export function InputDialog({
  open,
  title,
  label,
  description,
  defaultValue = '',
  confirmLabel = 'متابعة',
  cancelLabel = 'إلغاء',
  inputMode = 'text',
  onConfirm,
  onCancel,
}: InputDialogProps) {
  const [value, setValue] = useState(defaultValue);
  const inputId = useId();
  return (
    <ModalDialog
      open={open}
      onClose={onCancel}
      title={title}
      description={description}
      testId="input-dialog"
    >
      <form
        className="mt-4"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(value);
        }}
      >
        <label htmlFor={inputId} className="block text-sm font-black text-slate-700">
          {label}
        </label>
        <input
          id={inputId}
          type="text"
          inputMode={inputMode}
          data-testid="input-dialog-field"
          data-modal-autofocus
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onFocus={(event) => event.target.select()}
          className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-bold text-slate-900 outline-none focus:border-indigo-400"
        />
        <div className="mt-5 flex flex-wrap items-center justify-start gap-2">
          <button
            type="submit"
            data-testid="input-dialog-confirm"
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white hover:bg-indigo-700"
          >
            {confirmLabel}
          </button>
          <button
            type="button"
            data-testid="input-dialog-cancel"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 px-5 py-2.5 text-sm font-black text-slate-600 hover:bg-slate-50"
          >
            {cancelLabel}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}

export interface InputRequestOptions {
  title: ReactNode;
  label: ReactNode;
  description?: ReactNode;
  defaultValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  inputMode?: 'text' | 'numeric' | 'decimal';
}

interface PendingInput {
  id: number;
  options: InputRequestOptions;
  resolve: (value: string | null) => void;
}

export function useInputDialog(): {
  askInput: (options: InputRequestOptions) => Promise<string | null>;
  inputDialog: ReactNode;
} {
  const [pending, setPending] = useState<PendingInput | null>(null);
  const pendingRef = useRef<PendingInput | null>(null);
  const requestId = useRef(0);

  const settle = useCallback((value: string | null) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(value);
  }, []);

  const askInput = useCallback(
    (options: InputRequestOptions) =>
      new Promise<string | null>((resolve) => {
        // A second request supersedes the first; never leave a caller hanging.
        pendingRef.current?.resolve(null);
        const next: PendingInput = { id: ++requestId.current, options, resolve };
        pendingRef.current = next;
        setPending(next);
      }),
    [],
  );

  useEffect(
    () => () => {
      pendingRef.current?.resolve(null);
      pendingRef.current = null;
    },
    [],
  );

  const inputDialog = pending ? (
    <InputDialog
      // Remount per request so each prompt starts from its own default value.
      key={pending.id}
      open
      title={pending.options.title}
      label={pending.options.label}
      description={pending.options.description}
      defaultValue={pending.options.defaultValue}
      confirmLabel={pending.options.confirmLabel}
      cancelLabel={pending.options.cancelLabel}
      inputMode={pending.options.inputMode}
      onConfirm={(value) => settle(value)}
      onCancel={() => settle(null)}
    />
  ) : null;

  return { askInput, inputDialog };
}
