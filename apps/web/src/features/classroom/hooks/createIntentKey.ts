/**
 * One idempotency key per create intent. The server binds a key to the
 * exact create fingerprint: replaying the same intent with the same key
 * returns the same session (lost-response retry), but reusing the key
 * after the teacher changes the intent (scope, questions, mode) is a
 * fingerprint mismatch the server rejects with 409 — and if the key is
 * kept, every later attempt 409s forever and the teacher is stuck.
 *
 * Rules: same fingerprint reuses the key; a changed fingerprint mints a
 * new key; a 409 response resets the key so the next deliberate attempt
 * starts fresh; other failures (network, 5xx) keep the key because the
 * create may have landed and the retry must replay, not duplicate.
 */
export interface CreateIntentKeyState {
  key: string;
  fingerprint: string;
}

export function emptyCreateIntentKey(): CreateIntentKeyState {
  return { key: '', fingerprint: '' };
}

export function keyForCreateIntent(
  state: CreateIntentKeyState,
  fingerprint: string,
  generate: () => string,
): { state: CreateIntentKeyState; key: string } {
  if (state.key && state.fingerprint === fingerprint) {
    return { state, key: state.key };
  }
  const key = generate();
  return { state: { key, fingerprint }, key };
}

export function resetCreateKeyOnError(
  state: CreateIntentKeyState,
  error: unknown,
): CreateIntentKeyState {
  const status =
    error && typeof error === 'object' && 'status' in error
      ? (error as { status?: unknown }).status
      : undefined;
  return status === 409 ? emptyCreateIntentKey() : state;
}
