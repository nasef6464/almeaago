/**
 * Canonical SHA-256 hex digest helper for client-side uploads, figure sources,
 * and batch manifests. Replaces duplicate copies across features.
 */
export async function sha256Hex(source: Blob | ArrayBuffer | Uint8Array): Promise<string> {
  const bytes =
    source instanceof Uint8Array
      ? source
      : source instanceof ArrayBuffer
        ? new Uint8Array(source)
        : new Uint8Array(await source.arrayBuffer());
  const buffer = bytes.slice().buffer;
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
