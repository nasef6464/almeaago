# Architecture Guardrails

Status: Active. The enforceable subset below is implemented in
`scripts/engineering/architecture-guard.mjs` and runs in Engineering & Docs CI on
code, architecture-doc and engineering-script changes. No runtime behavior is
changed by this document or the guard.

## Automated checks

Run the existing guard from a complete checkout with Node and Go installed.
The CLI checks the module name, web manifest, API entry point and populated
source trees before scanning. Missing inputs and parser failures return 2.
Imports and function bodies use the standard Go parser from PRs #584–586.

## Enforced now

1. `internal/<domain>/transport` must not import any `internal/<domain>/repository` package.
2. `internal/<domain>/application` must not import any `internal/<domain>/repository` package.
3. `internal/<domain>/domain` must not import `application`, `repository`, or `transport` packages.
4. `internal/platform` must not import an application domain.
5. Inside `apps/web/src/features`, production feature code (test/spec harness files are exempt) must not call `fetch()` directly. Use `shared/api/http` (`apiFetch` for product APIs, `externalFetch` for presigned/data URLs); the allowlist is empty and only an approved ADR can extend it.
6. No strongly connected group of two or more internal modules. See [ADR 0010](ADR-0010-DOMAIN-CONTRACTS.md).
7. Production TypeScript and Go files stay within 500 and 700 physical lines respectively. Both exception maps (`directFetchAllowlist` and `oversizedAllowlist`) are empty as of PR #587 (`be2a1600`). The CLI rejects adding entries, including stale entries. A future policy change requires review of the guard and an ADR.
8. Backend CI runs `TestMountedOpenAPI` on API and specification changes. It rejects documented methods absent from the wired router, normalizes path variable names and trailing slashes and compares undocumented methods with [the exact gap inventory](../../api/openapi/coverage-gaps.txt). New gaps fail even when the total stays constant. Remove resolved rows in the same PR. Backend CI forbids additions against the base branch. Three verb-dispatch handlers are explicitly mapped. This test does not certify payloads or authorization.

## Review signals

`--json` includes all graph edges and groups of matching formatted Go AST bodies
with at least eight statements outside nested functions. Names and literal values in the body
are significant. Short wrappers and renamed variants can be missed. Review
the locations before sharing code. Similarity, complexity (15+), length
(100+ lines) and direct interface methods (8+) do not block changes.
Tests are excluded from production direction and size checks.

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

## Verification

Run `go test ./cmd/api -run '^TestMountedOpenAPI$' -count=1 -v` to verify the missing operation inventory. For each gap compare the handler, caller, role, expected errors and real storage outcome before documenting the operation. Keep CSRF extraction in Identity transport, verification in Identity application and error mapping with the owning HTTP adapter. Preserve localized and legacy response envelopes.
