# Independent shared services & libraries architecture audit

**Read-only source audit, 2026-12-30.** Repository base
963558af08350b0fdadb83eb058a915243e5adc2 plus owner/other agents' staged and
unstaged candidate. No production reads, external calls, code modifications,
new dependencies, release or GitHub writes. Findings below are **code-proven
duplication/drift**, not claims of live failures or end-to-end acceptance. This
is evidence for the single execution Plan03, not a parallel roadmap.

## Keep existing foundations

- React 19.3/Vite 8.4.6/Tailwind 3.4.17, TypeScript 5.9.3 and Go modular monolith.
  Do not replace them or add a component framework/query/cache library solely for
  this audit. Existing package manifests/locks and architecture guards remain.
- Browser core: `apps/web/src/shared/api/http.ts` already owns API host,
  path normalization, credentials, headers, timeout/abort and error translation;
  direct external storage/media requests have deliberate separate API.
- Backend core: `internal/identity/transport/session/session.go` owns cookie/
  Bearer token and CSRF header extraction; `internal/identity/application/service.go`
  owns authentication/CSRF. Existing domain application/RBAC is authoritative.
- Media core: `internal/media/application/service.go:62-194` central presign,
  digest dedupe, pending verification and activation; R2 and Cloudinary provider
  interfaces; private draft figures are deliberately separate. No need for
  another media table, provider, or generalized permission bypass.
- Shared QuestionRichContent, QuestionStemLayout, AutomaticChoiceGrid and
  QuestionAssetImage already exist. Use them and the newly verified question
  rendering work; no duplicate math engine or arbitrary HTML.
- Existing `components/ui/Skeleton.tsx` is used by 9 files. RouteErrorBoundary
  isolates feature failures; preserve local vs absolute/root recovery behavior.
- `internal/reporting/application/service.go:202-243` uses streaming Go CSV
  writer and existing authorization; do not recalculate official measures in UI.

## P0: proven same transport, unequal behavior

1. **One media-upload protocol, three implementations**:
   - `apps/web/src/features/content/api/media-upload-client.ts:80-149` hashes
     bytes, presigns, XHR PUT with progress/cancel, completes, returns initial
     presign metadata (not actual complete response). Handshakes have timeout=0.
   - `apps/web/src/features/content/components/LibraryEditorPanel.tsx:134-195`
     repeats hash/presign/PUT/complete and ignores complete body; no progress/
     signal. Same route, another workflow, not another backend need.
   - `apps/web/src/features/questionbank/api/questionbank-client.ts:470-498`
     supports both provider PUT and POST+formFields and returns complete's
     active asset; 60s handshake. Figure-specific byte verification at lines
     365-400 is intentionally separate and must remain private same-origin.
   - `internal/media/transport/http/handler.go:56-82` actually includes method,
     headers, formFields, expiresAt, and complete returns verified asset.
   **Action:** extract provider-aware shared media request protocol; keep
   question image WebP conversion, PDF MIME checks, lecture video attachment
   and private-figure policy as feature-specific wrappers. Read and verify
   returned ID, active/verified status, byte length, MIME and digest; preserve
   progress/cancellation, bounded stage deadline, retry/idempotence, dedupe;
   refresh presigned reservation before expiry as existing service permits.
   Avoid changing actual object ACL/storage key rules. Ordinary browser direct
   upload remains direct; draft private upload stays authenticated.
   **Acceptance:** real local synthetic storage + Go/PG + browser for question
   import, library, course thumbnail/doc, lesson video, both provider contracts
   using controlled substitutes, cancel/timeout/expired/verification failure;
   same digest retries, no stale state attach, actual DB/media after reload;
   non-author cannot attach/read private assets, no extra provider requests.
   Representative file sizes, actual network payload and peak browser memory.
   Do not test with hosted services or paid resources.

2. **CSV escaping and file download drift**:
   `exportDirectorStudents.ts:14-32`, `useDirectorNoorImport.ts:170-184`,
   `SchoolReportsTab.tsx:14-16,78-82`, `useSchoolAccessCodeActions.ts:76-85`
   and `ClassroomHistoryReport.tsx:10-22` duplicate CSV quoting, BOM,
   neutralization and Blob download with differing whitespace/control handling.
   `CommerceAdminPage.tsx:132-157` quotes values but has no formula-neutralizing
   helper. Canonical backend reporting protects formula-like values separately;
   backend neutralizer has a narrower ASCII whitespace/control policy than
   some frontends. No proof of real harmful data or live incident.
   **Action:** shared pure CSV serializer with canonical documented policy
   per data cell vs numeric field and a common browser saveBlob helper.
   Reuse backend Go csv writer for actual reporting, not JS reserialization.
   Preserve UTF-8 BOM, Arabic, quoted fields, newline handling, phone/code
   leading zeros, exact scope/date/denominator and read permissions; don't
   silently change password export semantics or call CSV XLSX. Credentials/
   codes remain restricted/explicit, no new shared cache or logging.
   **Acceptance:** equivalent synthetic matrix in both Go and TypeScript:
   Arabic/quotes/commas/line endings/formula-like text/leading Unicode controls/
   legitimate numbers/phone tokens; complete CSV opens and equals scoped source;
   file name, MIME, browser cleanup, denial, stale scope, empty/unavailable.
   Test actual role UI and downloads, no real credentials or student data.

3. **Authentication presentation duplicated**:
   `app/App.tsx:472` mounts AuthModal while
   `features/public/header/OriginalHeader.tsx:17,343` mounts HeaderAuthModal.
   `AuthProvider.tsx` already centralizes backend authentication/CSRF.
   `useHeaderAuthForm.ts:7-19,136-153` duplicates input inference, password
   policy, Arabic digit conversion; `useAuthForm.ts:49-91` uses existing
   `identify-login-input.ts` and `publicLoginError.ts`. Header normalizes
   Arabic digits in password on national ID/phone but other modal only trims;
   this is an actual source-path discrepancy, not proof which user password
   policy is intended. Error mapping repeated exactly in header vs shared
   helper. Preserve password bytes according to explicitly verified server/
   Legacy behavior; transform identifiers, not passwords by assumption.
   **Action:** share pure login input classification, password/OTP validation/
   state machine + safe display mapping; keep route-specific navigation/
   returnTo, popup visual identity and backend login/CSRF/throttle decisions.
   `AuthProvider.tsx:ensureCsrf` can coalesce concurrent same-session token reads
   only if session-generation invalidation is proven; no global session reuse.
   **Acceptance:** both actual entry routes, synthetic email/phone/national ID,
   Arabic digits/password cases per approved contract, success/OTP expiry/
   wrong/disabled/locked/logout, return to authorized original screen,
   401/403/429 unchanged, late response/session switch cannot leak. No real OTP.

4. **Reusable HTTP envelopes/error handling, not auth or domain unification**:
   19 exact `request<T>` declarations by targeted grep, plus separately named
   req/get/read wrappers; content, learning, auth, assessment, organizations,
   commerce and more. Most already use apiFetch. Concrete discrepancies:
   `auth-client.ts:25-65` handles raw text/string envelope and 204 but drops
   HTTP status; `content-request.ts:39-59` retains status/body;
   `learning-request.ts:10-34` handles null/proxy but uses its own logic;
   `organizations-client.ts:191-194` assumes b.message; question bank imports
   require exact typed error body; `attempt-client.ts:196-220` must retain
   raw/code for locked attempt workflows. Reporting CSV is binary stream.
   `shared/api/http.ts:apiErrorText/localizedApiMessage` is foundation.
   `public/header/dependencies/search-transport.ts:9-19` defaults to raw
   fetch via injected transport (not a direct fetch(...) token; architecture grep
   may miss), bypasses default timeout/path normalization.
   Backend inventory exact grep: 18 writeJSON, 14 writeError, 8 decodeJSON
   across domains. `media/transport/http/handler.go:184-193` and
   `identity/transport/http/handler.go:624-633` decode one JSON value without
   the trailing-value check used in `content/transport/http/handler.go:109-123`,
   `commerce/transport/http/handler.go:118-119`. Keep route limits (64KiB/
   256KiB/import-specific) and stricter required-field rules.
   **Action:** shared transport primitives for JSON read/error envelope,
   status+code+safe UI wording, raw body reserved for necessary typed workflow
   contracts; abort/timeout semantics, 204, unexpected content, no display/log
   raw server internals. Gradual compatibility wrappers; never collapse roles
   or switch error class identities/HTTP semantics globally. Shared Go decode/
   JSON response helpers with configured size and strictness; role checks,
   use-case error mappings, auth/CSRF decisions remain domain-owned.
   **Acceptance:** local HTTP negative/positive contract for each migrated
   domain, null/text/HTML/204/timeout/abort/403/409/429, question import typed
   report, exact attempt conflict codes and recovery, authorized binary export,
   route size/trailing/unknown-field validation and no extra queries.

## P1: measured next operational slices

5. **Search and table workload**:
   `auth/pages/UsersAdminPage.tsx:143-146` sets searchTerm per keystroke;
   `auth/pages/useUsersAdmin.ts:109-164` on every change fetches user list
   plus global summary, old work only disabled by active boolean, not aborted.
   `questionbank/components/QuestionFiltersPanel.tsx:60-61` updates raw search
   and `useQuestionBankList.ts:146-210` requests list plus coverage on each
   filter, aborts prior browser request; for the legacy unscoped staff table
   only, bounded per-page detail fallback in groups of 10 may issue additional
   authorized requests. Do not remove that data or widen backend scope.
   Good reference: `content/hooks/useContentAdminData.ts:61-89` uses
   scope-key, debounced search and clears stale results;
   `useScopedCourseCatalog.ts:5-47` generic scoped paginated hook already used
   for course lessons/assessments; `useSchoolAssessmentPicker.ts:28-61` uses
   300ms debounce + scope-keyed selection + AbortController.
   Public search has independent permission boundary and bounded result session.
   **Action:** shared scoped paged-query mechanism (debounce only text,
   immediate filter/page changes, AbortController, latest key, reset selection,
   loading/error/empty/retry) starting with Users and QuestionBank. Global user
   summary refresh on relevant mutations instead of every search, validate
   unchanged summary contract before altering. Do not use public search's
   data privileges for school/staff private queries. SQL page-size/filters and
   role scope remain authoritative.
   **Acceptance:** simulate fast typing, slow stale response, tenant/role/filter
   switch, empty/failed request, page/selection resets and valid persistent
   mutations; count actual local network requests/bytes and SQL timings before/
   after on realistic synthetic fixture. No production load. If query is
   materially scoped, no stale data from previous scope is shown.

6. **Media display URL policy**:
   `features/learning/components/QuestionAssetImage.tsx:14-77` central
   authorized lookup for active image asset, but direct legacy data/HTTP URL
   branch bypasses safeImageURL. `questionbank/utils/questionMedia.ts:1-58`
   independently parses legacy text/image markers, stronger URL constraints;
   `assessment/pages/attemptHelpers.ts:38-48` repeats extraction. Also
   `learning/courseFileURL.ts` is a distinct document-link parser, not a
   question image API. Several feature imports cross from learning to
   assessment/questionbank/classroom.
   **Action:** shared question media normalization/renderer at shared boundary
   and typed URL categories (trusted same-origin private figure, approved
   direct URL, approved inline image for legacy only, documents/video);
   unify extraction while preserving exact current renderer/preview evidence.
   Centralize only public-safe coalescing where justified; do not cache
   private URLs/permissions across users or scope. Distinct signed private
   asset retrieval and no token printing. No mass content rewrite.
   **Acceptance:** real author preview/student attempt/review/classroom/public
   barcode with valid/invalid URLs, published vs pending, old image+new text,
   repeated figure and broken image retry; 390/820/1440, scope revocation,
   zoom and accessibility without duplicate draws or hidden stem/choices.
   Existing question release's tests must not be invalidated for breadth.

7. **Fonts**:
   `main.tsx:6-17` loads local Tajawal subsets. Canonical math/figure fonts
   in candidate remain differentiated (OFL subset + SVG embed, not UI theme).
   `platformFonts.ts:72-94` requests external Google fonts for other options;
   `PlatformFontBootstrap.tsx:13-25,39-50` unconditionally retrieves settings
   for mounted app, manager fetches again on entry;
   `internal/content/transport/http/fonts.go:9-40` public settings response,
   admin-only patch via service; `internal/content/repository/postgres/fonts.go:
   13-39` JSONB stores and returns entire font settings, including up to two
   base64 blobs (`domain/fonts.go:58-84` each <=700k chars, client 500KiB max).
   Potential ~1.3–1.4 MB uncompressed JSON if both large custom fonts stored;
   actual production value unknown and not read. Client preview validates size,
   server validates regex/declared size but no actual binary font validation
   in this function. No evidence of current unsafe font or paid traffic.
   **Action:** separate tiny versioned theme metadata from immutable verified
   font assets; self-host chosen licensed font subsets when practical,
   enforce binary/mime/actual-size and licensing, preserve administrator-only
   publish and existing preview, update/reset behavior. Use conditional
   GET/cache only for public immutable metadata and static fonts (version/hash
   cache invalidation); respect brand choices, don't remove legitimate fonts
   or break math/print. Avoid separate cloud service or font provider fee.
   **Acceptance:** local actual admin upload/config/preview/save + anonymous/
   all roles reload same version; fallback on missing/offline font, no layout
   overflow, preserve mathematical glyph geometry and print; verify bytes,
   requests, caching/invalidation, invalid font rejected. Existing active
   settings backward compatible; migration/backfill only under reviewed plan.

## P2: UI consistency and maintenance only after functional slices

8. **Visual primitives, not redesign**:
   21 source files contain literal table tags, 61 files named
   modal/dialog/pagination/loading/empty/skeleton/toast/status/layout; count
   demonstrates spread, NOT 61 duplicate components. `components/ui/Skeleton.tsx`
   is an existing reusable seam. Native dialogs, overlays and print layouts
   have role-specific semantics. `SearchModal.tsx:48-59` is a custom overlay;
   compare actual keyboard/focus acceptance before extracting shared dialog
   primitive. AppErrorBoundary vs RouteErrorBoundary differ intentionally
   in blast radius/retry; share fallback text/chrome and sanitized logging
   but preserve full reload for catastrophic root and isolated retry.
   At least 11 distinct `window.print()` call sites in assessments, reporting,
   school/classroom, certificate, parent. Standardize print CSS/safe
   output boundary only after actual PDF/print-content isolation proof;
   preserve approved templates, data denominators, no hidden pupil info.
   Generic presentational pagination/empty/retry/table semantics can be shared;
   feature columns/actions/policies stay composable. Preserve Legacy visuals
   and Arabic terminology. No broad rewrite, no UI dependency solely for reuse.

## Recommended sequence with acceptance

A. One focused corrective media common transport or CSV common helper, because
code drift is concrete; test actual role journey and independent review.
B. Auth form shared pure functions after password semantics are verified,
then API JSON/error compatibility primitives domain-by-domain.
C. Search/paging two high-volume centers with measured before/after request and
query evidence, then reuse scoped hook where behavior matches.
D. Public font metadata/asset boundary and typed media display normalization
after current factory release and explicit compatibility gate.
E. UI/print primitives as incremental opt-in; no global design migration.

Record each actual slice under existing Plan03 + gap/verification ledgers,
not as a new competing program. Required local synthetic real-stack actor →
UI → HTTP → Go application → DB/storage → reload/role consumer and negative
tests, RTL 390/820/1440, same exact CI SHA, independent review. No hosted
load, no production queries, no new paid services, no claim that read-only
audit proved end-to-end correctness.
