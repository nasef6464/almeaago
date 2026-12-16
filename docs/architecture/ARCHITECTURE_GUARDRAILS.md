# Architecture Guardrails

Status: Active. The enforceable subset below is implemented in
`scripts/engineering/architecture-guard.mjs` and runs in Engineering & Docs CI on
code, architecture-doc and engineering-script changes. No runtime behavior is
changed by this document or the guard.

## Why

The modular-monolith boundaries in `docs/architecture/PROJECT_MAP.md` are sound,
but the repository has no executable check that keeps them that way. Layer rules
currently hold by convention only, and feature code no longer calls fetch() directly (all 36 migrated files now go
through the shared API helpers). This guard turns the safest, already-true rules
into executable checks and blocks new direct-fetch debt and layer violations.

It does not attempt to score SOLID compliance or enforce arbitrary line counts.
Metrics are reported for trend only. Large files and wide interfaces are reviewed
per slice with the code-craft and system-design skills.

## Enforced now

1. `internal/<domain>/transport` must not import any `internal/<domain>/repository` package.
2. `internal/<domain>/application` must not import any `internal/<domain>/repository` package.
3. `internal/<domain>/domain` must not import `application`, `repository`, or `transport` packages.
4. `internal/platform` must not import an application domain.
5. Inside `apps/web/src/features`, production feature code (test/spec harness files are exempt) must not call `fetch()` directly. Use `shared/api/http` (`apiFetch` for product APIs, `externalFetch` for presigned/data URLs); the allowlist is empty and only an approved ADR can extend it.

The current repository passes all five rules. Go test files (`_test.go`) are exempt
from the Go rules because they may wire real repositories; all non-test Go files
follow them. The direct-fetch allowlist in `scripts/engineering/architecture-baseline.json`
is now empty; a new entry requires an ADR and owner review.

## Explicitly not enforced yet

- cross-domain imports (for example identity <-> organizations); this is known
  debt and needs an owner-approved port design before it can be ratcheted;
- interface size, file size and function size (metrics only, no hard gates);
- OpenAPI route coverage and CSRF duplication (planned follow-ups);
- old branch snapshots or historical evidence directories.

## How to use

```sh
make arch-check
node scripts/engineering/architecture-guard.mjs --metrics
node --test scripts/engineering/architecture-guard.test.mjs
```

Exit codes: 0 pass, 1 architecture violation, 2 guard could not run.

New browser HTTP code should use `apps/web/src/shared/api/http.ts`
(`apiFetch` / `externalFetch` / `csrfHeaders`) so the base URL, credentials,
Accept header and CSRF header name have one implementation. Presigned object
storage URLs and data: URLs use `externalFetch`, which keeps raw fetch semantics.
Never add a baseline entry to make a failing PR green; an exception requires an
ADR and owner review.

## CI wiring

Engineering & Docs CI runs the guard unit tests and `architecture-guard.mjs` on
its existing toolchain/ownership triggers plus pull requests and pushes touching
`internal/**`, `cmd/**`, `apps/web/src/**`, `docs/architecture/**` and
`docs/engineering/**`. The
extra job takes a few seconds in the existing lightweight workflow.

## Follow-ups (not in this slice)

1. Extend `apps/web/src/shared/api/http.ts` with shared error-envelope handling
   (the direct-fetch allowlist is already empty).
2. Add a CSRF route inventory check after the CSRF handling is centralized.
3. Decide whether cross-domain ports are enforced; document with an ADR.
4. Add OpenAPI route coverage checks when the missing result routes are documented.
