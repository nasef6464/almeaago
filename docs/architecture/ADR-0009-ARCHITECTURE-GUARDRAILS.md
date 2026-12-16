# ADR-0009: Executable Architecture Guardrails

Status: Accepted — implemented in PR #462; CI wiring follow-up under review.
Date: 2026-12-16.

## Context

The repository follows a modular monolith with domain/application/repository/transport
layers and consumer-side interfaces. On `main` at `e227fd06`:

- transport and application packages do not import repository packages, and
  domain packages do not import outer layers (verified by scan);
- 55 Go files exceed 500 lines and 45 TS/TSX files exceed 500 lines;
- 36 feature files still call `fetch()` directly and 27 duplicate CSRF handling;
- the layer rules are maintained by convention and review only.

A broad refactor is risky and would overlap active bug-fix work. A narrow,
deterministic guard can protect the good parts of the architecture and make the
remaining debt visible without changing runtime behavior.

## Decision

Add a dependency-free Node guard and unit tests under `scripts/engineering/`.
It enforces the layer directions already true on `main`, and freezes the existing
direct-fetch files in an explicit baseline. Existing features may migrate; new
direct fetch usage inside `apps/web/src/features` fails the guard. Metrics are
informational and not gates. The guard is available through `make arch-check`.
Engineering & Docs CI runs the guard and its tests on code,
architecture-doc and engineering-script changes.

## Consequences

- Positive: regressions in the documented dependency direction fail fast; the
  direct-fetch debt can only shrink; the rule is visible to agents and humans.
- Cost: baseline entries must be pruned as files migrate; enabling the proposed
  CI hook will add a small job and wider path triggers that need separate approval.
- Excluded: SOLID scoring, file/interface size gates, cross-domain import
  enforcement, and any runtime or public-contract change.

Update 2026-12-16: `apps/web/src/shared/api/http.ts` now centralizes the API base,
credentials, Accept default and CSRF header name. All 36 feature files have been migrated across four passes; the direct-fetch
baseline went from 36 to 0. Presigned uploads and data: URLs use the explicit
externalFetch helper so they keep raw fetch semantics.

## Alternatives

- Manual architecture reviews only: rejected because the current debt grew
  without detection.
- A repository-wide refactor first: rejected as risky and overlapping with
  active fixes; behavior-preserving slices remain the rule.
- Adding heavy architecture-lint dependencies: deferred until the lightweight
  rules prove useful and the toolchain is reviewed under the engineering rule.
