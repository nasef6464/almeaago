# media

Asset metadata, signed direct uploads, storage-provider lifecycle and deduplication.

## Direct upload contract (quarantine-first)

1. Authenticated staff asks Media for a short-lived upload target.
2. Media validates MIME, declared size, SHA-256 and purpose.
3. A `pending_upload` asset is reserved in PostgreSQL under its final,
   hash-addressed object key. No client capability for that key is issued.
4. The browser uploads bytes directly to the **private quarantine namespace**
   (`quarantine/v1/{finalKey}` in the private bucket, `private, no-store`, no
   public URL) with a presigned PUT whose signature binds content type, cache
   control, claimed-hash metadata and the exact declared **content length**.
   Bytes never pass through the Go API on upload.
5. The client calls completion within the recorded upload window.
6. Media streams the quarantined object back server-side and verifies the
   actual bytes: exact size, recomputed SHA-256 (uploader-claimed metadata
   hashes are never trusted), magic bytes for the declared MIME type, and
   decoded image dimensions within limits (20,000 px per side, 40 MP).
   The same stream is written to a unique server-only staged key
   (`staging/v1/{random}/{finalKey}` in the private bucket) that no presign
   is ever issued for. This matters because the quarantine presigned PUT
   stays reusable until expiry: promoting from the quarantine key would let
   swapped bytes ride in after verification (TOCTOU). A failed verification
   aborts and deletes the staged object and never touches the final key.
7. Only then does the server copy the **staged** object to the final key
   (public or private bucket by key routing, metadata replaced with verified
   values), mark the asset `active` — the activation UPDATE re-checks
   ownership (or admin override) and the unexpired upload window — and
   delete the quarantine and staged objects. Completion is staff-only
   (admin/teacher), including the idempotent already-active path.

An unexpired pending reservation belongs to its creator (admins may resume
it). After the upload window lapses, the next staff member requesting the
same hash takes the reservation over and `created_by` moves to them, so an
abandoned or poisoned reservation cannot block a hash forever. Quarantine
bytes are always re-uploaded and re-verified before promotion.

Providers without the quarantine capability fail closed: presign and
completion return unavailable instead of falling back to a client PUT on the
final key. The R2 client additionally refuses `PresignPut` for final keys
outright, and is only `Available` with a distinct private bucket configured
(`R2_PRIVATE_BUCKET` different from the public bucket) — without it, uploads
are unavailable rather than unverifiable.

Hash-addressed question images use:
`questions/v2/{QUESTION_CODE}/{SHA256}.{ext}`

Verified live hashes are deduplicated without re-upload. Hashed immutable
objects receive long CDN cache metadata on promotion; private final objects
stay `private, no-store`. Provider secrets never leave the backend.

## Cloudinary staging option (disabled for direct uploads)

The Cloudinary adapter (`provider/cloudinary`) signs multipart POST uploads
and verifies resource metadata, but it does not implement the quarantine
capability: it cannot keep unverified bytes private, bind an exact content
length, stream them back for digest verification, or promote server-side.
Media therefore fails closed if it is ever wired as the provider. It remains
in tree for reference only; question media uploads are unified on Cloudflare
R2 (`cmd/api` wires R2 exclusively). Re-enabling Cloudinary requires a
quarantine-equivalent flow, not a metadata check: a signed hash context is
supplied by the browser and is not an independently recomputed digest.

Business logic belongs in this domain. Cross-domain access must use explicit contracts, not arbitrary table access.
