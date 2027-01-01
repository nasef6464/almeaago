import { useEffect, useRef, useState, type Ref } from 'react';
import {
  acceptAttribute,
  createUploadSelectionGate,
  deliverLatestUploadSelection,
  type InspectedUpload,
  type UploadPolicy,
} from '../upload/unifiedUpload';

/**
 * The single raw `<input type="file">` outside the question factory.
 * Every migrated screen renders this with a named policy; the destination
 * handler only receives files that passed size/type rules, magic-byte
 * sniffing and SHA-256 fingerprinting. Validation errors are shown in
 * Arabic next to the input and also reported via `onError` when the screen
 * has its own error surface.
 */
export interface UnifiedFileInputProps {
  policy: UploadPolicy;
  onFile: (inspected: InspectedUpload) => void;
  onError?: (messageAr: string) => void;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  id?: string;
  /** For screens that trigger the hidden input from their own button. */
  inputRef?: Ref<HTMLInputElement>;
  /** Suppress the inline error when the screen renders `onError` itself. */
  hideInlineError?: boolean;
}

export function UnifiedFileInput({
  policy,
  onFile,
  onError,
  disabled,
  className,
  ariaLabel,
  id,
  inputRef,
  hideInlineError,
}: UnifiedFileInputProps) {
  const [error, setError] = useState('');
  // Sequence token: inspection is async, so a slower earlier selection must
  // never overwrite a newer pick (or surface its stale error).
  const selectionGate = useRef(createUploadSelectionGate());
  useEffect(() => {
    const gate = selectionGate.current;
    return () => gate.invalidate();
  }, []);
  return (
    <>
      <input
        type="file"
        id={id}
        ref={inputRef}
        accept={acceptAttribute(policy)}
        aria-label={ariaLabel}
        disabled={disabled}
        className={className}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          void deliverLatestUploadSelection(file, policy, selectionGate.current, {
            onFile: (inspected) => {
              setError('');
              onFile(inspected);
            },
            onError: (message) => {
              setError(message);
              onError?.(message);
            },
          });
        }}
      />
      {error && !hideInlineError ? (
        <span role="alert" className="block text-xs font-bold text-rose-600">
          {error}
        </span>
      ) : null}
    </>
  );
}
