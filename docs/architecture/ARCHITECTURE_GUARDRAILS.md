# Architecture Guardrails

Status: Proposed for owner review. The enforceable subset below is implemented in
`scripts/engineering/architecture-guard.mjs` and can be run locally now. CI wiring is
intentionally not enabled in this slice: repository policy requires scoped approval
for CI policy and path-trigger changes. No runtime behavior is changed by this
document or the guard.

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
5. Inside `apps/web/src/features`, an existing allowlisted file may keep its direct `fetch()` calls; a new file that calls `fetch()` fails the guard.

The current repository passes all five rules. The Go rules have no exceptions.
The direct-fetch allowlist in `scripts/engineering/architecture-baseline.json`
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
(`apiFetch` / `csrfHeaders`) so the base URL, credentials, Accept header and
CSRF header name have one implementation. When migrating an allowlisted feature,
remove its entry from the baseline in the same change. Never add a new baseline
entry to make a failing PR green; an exception requires an ADR and owner review.

## CI wiring (pending scoped approval)

The proposed wiring is a short addition to the existing Engineering & Docs CI:
run `node --test scripts/engineering/architecture-guard.test.mjs` and
`node scripts/engineering/architecture-guard.mjs`, and widen that workflow's path
filter to cover `internal/**`, `cmd/**`, `apps/web/src/**` and
`docs/architecture/**`. That changes CI triggers and cost, so it is left out of
this slice until the owner approves it with measured before/after usage.

## Follow-ups (not in this slice)

1. Extend `apps/web/src/shared/api/http.ts` with shared error-envelope handling
   after the remaining feature clients are migrated, and keep shrinking the
   allowlist.
2. Add a CSRF route inventory check after the CSRF handling is centralized.
3. Decide whether cross-domain ports are enforced; document with an ADR.
4. Add OpenAPI route coverage checks when the missing result routes are documented.
