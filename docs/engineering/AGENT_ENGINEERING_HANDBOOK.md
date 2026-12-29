# ALMEAA — Engineering agent handbook and skill routing
2026-12-20 | Active governance supplement to AGENTS.md and Engineering Pillars A–H. Not a competing roadmap, product redesign, or proof of runtime implementation.

## Entry and authority
Read AGENTS.md, active plan03 and current checkpoint; inspect exact HEAD, open PRs, ownership and Legacy source. Read this routing table and only relevant pillar/skill sections. One implementation writer per owned scope; independent review proportional to risk. No production or unauthorized merge. Existing skills remain canonical under .agents/skills. New skills below are native project instructions, not imported executable packages.

## Selective routing and context budget
Use `node scripts/engineering/skill-router.mjs <task> [additional-route ...]` to select at most three primary skills per route; `--list` shows route names and `--check` verifies that every tracked canonical skill is reachable. Followup paths are deferred, not mandatory preload. The router does not inspect natural-language intent automatically: the agent selects the route based on the approved task and adds affected domains as evidence warrants. Read current checkpoint sections and affected code, not the entire repository. Revalidate stale context against HEAD and live PRs; mandatory risk checks remain binding. For content see CONTENT_PRODUCTION_STANDARD.md.

## Mandatory engineering method
1. Define actor, problem, scope/non-goals, observable acceptance, invariants and failure cases. Identify owner domain and all consumers; inspect existing code before proposing changes.
2. Choose smallest safe vertical slice; for material design choices compare alternatives, record tradeoffs/ADR and migration/rollback. Reproduce bugs before changing code, distinguish test/environment/product failure.
3. Implement contract-first; use exact library version docs (Context7 or official fallback), type-safe interfaces, server authority, bounded resources. Never introduce a new dependency without benefit and review.
4. Test positive, negative, boundary, concurrency and retry cases as applicable. Verify actual storage and reload; mock evidence is not live evidence. Review diff for security, correctness, simplicity, performance, accessibility and maintenance.
5. Record changed files, source/target SHA, test commands/results, limitations, PR/CI and next action in existing checkpoint. Do not change acceptance to hide failure. Keep merge, deployment and parity status separate.

### Acceptance trace and preventive failure review
For each bounded Plan03 slice record `requirement/invariant → task and owner → acceptance case → exact test/evidence/result` in the existing checkpoint/verification entry, not a new roadmap. Distinguish mocked, isolated actual-stack and externally verified evidence. Record unresolved cases and blockers, never replace them with a generic PASS.
Before coding, inspect current HEAD and ownership via `agent-toolchain.mjs resume [base-sha]`. If a supplied base is unavailable or cannot be proven an ancestor of HEAD (including shallow history), reconcile from verified repository history; do not treat an arbitrary diff as continuation. Then use impact and read only the feature's authoritative contracts, adjacent consumers and tests.
Select failure cases appropriate to the slice: invalid/empty/boundary inputs, disallowed or revoked actor, changed scope while requests are in flight, retries/duplicate/concurrent actions, upstream timeout/disconnect and recoverability, stale cache, data growth and bounded payload/queries. For a material behavior change identify the monitoring signal and rollback/recovery step. On UI failure show honest restricted/unavailable/empty states; do not substitute fabricated data. Each applicable case must have a verifiable outcome or an explicit not-tested reason. Review the implementation against the agreed invariants before release.

### Vibe Engineering crosswalk — use the existing A–H control board
Keep all 40 sub-pillars in the master reference and 28 canonical skills. This is a routing crosswalk, not new skills or a competing roadmap. A recommendation is not implementation proof.

| Pillar | Preventive review focus |
|---|---|
| A (performance) | Measured per-journey latency, queries/bytes, pagination, hot-read cache/fallback, bounded concurrency, resource budget; isolate synthetic load. |
| B (security) | Actor/resource/scope, input and server authority, rate limits, secrets, independent failure/negative tests; no raw private data in telemetry. |
| C (operations) | Bounded monitoring, error classification, background work and delivery retries, health/recovery, tested restore (not only backup existence), migration compatibility and rollback. |
| D (experience) | Loading, empty, restricted, unavailable, double-submit/retry safety, fast refresh/reconnect, responsive RTL; don't hide one allowed result because another read fails. |
| E (education) | Validated learning/assessment/content and evidence thresholds; never let generic AI suggestions alter scores or approved pedagogy. |
| F (privacy/accessibility) | Student and school isolation, audited entitlements, data minimization/retention, accessible Arabic/English. |
| G (architecture) | SDD/contract first, smallest justified design, SOLID and ownership, reuse before refactor, explicit communication/failure boundaries. |
| H (delivery) | Restore exact context/base, compare options, independent review, trace acceptance to tests, exact CI, deployment identity and limitations. |

## Routing by engineering concern
| Pillar / concern | Existing canonical skill (almeaa- prefix) or new procedure | Evidence / triggers |
|---|---|---|
| G/H requirements, architecture, debugging, review | engineering-method | scope, acceptance, root cause, ownership, ADR if needed, independent review |
| G2 API / Go | api-contract-validator | strict DTO, OpenAPI, authorization, errors, client/server contract |
| A1–A3/A5 database and scale | performance-reliability + db-migrator | plans, query count, bounded pages, scoped invalidation, transaction/rollback |
| A4/A6/D UI | parity-checker + rtl-browser-verifier | legacy paired screenshots 390/820/1440, real actions, loading/error/empty states |
| D/F2/F3 accessibility | accessibility-privacy | keyboard/focus, names, contrast, RTL, manual + automated evidence |
| B/F1/F4 security & privacy | rbac-audit + accessibility-privacy | actor/resource/scope isolation, CSRF/XSS, secrets, negative tests, retention |
| C operations and reliability | performance-reliability + ci-health-monitor | timeouts, RED metrics, trace, recovery, dependency checks |
| E learning intelligence | learning-workflow-validator + content-taxonomy-guard + ai-tutor-guard | approved mathematical/pedagogical contract, deterministic scoring, replay guards |
| B/G commerce | commerce-tap-guard | signed webhook, server pricing, atomic entitlement, retries |
| B/G schools and parents | school-director-validator + rbac-audit | assignment, membership, contract and entitlement distinct; linked children only |
| E/F Arabic content | arabic-normalizer + content-taxonomy-guard + bilingual-item-authoring | original text, math, question identity, media/version and review |
| E/F question & lesson production | bilingual-item-authoring + educational-content-review + instructional-content-production + educational-visual-design | reviewed banks/items, clean SVG/WebP visuals, curriculum alignment, no unreviewed publishing |
| G/H code craftsmanship | code-craft | English technical identifiers/comments, SOLID module sizing, preserve Arabic/English learner contracts |
| H delivery | pr-controller + release-orchestrator + ci-health-monitor | exact-head CI, real parity, reproducible checkpoint |
| H toolchain/context | agent-context-evaluation + engineering-method | targeted context, pinned sources, evaluation and safe adoption |
| G material system design | system-design | boundaries, alternatives, ADR, failure modes and rollback |
| G/H TDD, defects, safe refactor | test-debug-refactor | RED/GREEN, hypotheses, characterized behavior |
| B new trust boundaries and dependencies | security-threat-model | threat inventory, controls and negative tests |
| E institutional education | institutional-education | educational validity and assessment evidence |
| C/H institutional operations | institutional-operations | service objectives, incident recovery and cost evidence |

## Platform-specific invariants
- Question identity is stable; references and versions, not duplicated questions/media. No answer keys or private explanations in active assessment responses. Server owns scoring; idempotent submit; immutable result history. Mastery uses scoped evidence, not AI-generated scores; preserve approved learning policies, OR constraints and test assembly rules.
- Keep B2C/B2B and one student identity; school membership, assignment, audience, parent relationship and entitlement separate. Deny cross-school/cross-student access server-side.
- PostgreSQL durable truth; Redis cache/queues/realtime are not independent authority. Protect retries, outbox when appropriate, WebSocket reconnect/revocation, R2 signed URLs and object references. AI provider adapters, prompt version, bounded context, redaction, cost and cache policy.
- No silent UI redesign. Preserve Arabic, RTL, math, focus, responsive and workflow; new UI only within approved scope. Do not publish developer instructions via frontend assets.
- Payments: server price, signature verification, unique provider events, transactional entitlement, audit and refund/revocation policy.
- Privacy: minimize and redact student data; synthetic fixtures; verify approved retention and local legal obligations with appropriate owner/legal review. No real personal data in prompts, graphs, external tools or logs.

## Pillar interpretation guardrails for review
Existing A–H reference has useful goals but dated percentages and examples are not live proof. Do not use a fixed row threshold to decide indexes: assess plans, selectivity, write cost and workload. EXPLAIN ANALYZE executes statements; use isolated safe reads. Cache keys include authorization scope/version where necessary; invalidate/revoke safely. Never cache protected question answers or student data offline by default. Measure actual latency in ms with endpoint/browser timing, not Lighthouse score or cache hit ratio as proxy; record load, environment and percentile. Accessibility target WCAG 2.2 AA is proposed advancement from existing 2.1 AA, not certification. Legal consent and retention rules require verified applicability, not blanket assumptions. Avoid destructive down migrations and blanket deletion; test safe forward recovery. Security scans are not a pentest certificate.

## Harness discovery and compatibility
- Codex: root AGENTS.md + .agents/skills/<name>/SKILL.md. Read metadata first, load relevant body on demand. Verify skill discovery and execution in installed version.
- Antigravity: AGENTS.md and .agents/skills per official docs; legacy .agent/skills supported. Avoid duplicating rule bodies. Verify workspace root and discovery.
- DeepSeek: model/API alone does not load repository files; harness controls filesystem, tools, instruction and skill registry. DeepSeek Harness supports a skill subsystem; actual adapter/config and permissions must be verified in installed environment. Fallback explicitly read AGENTS.md, this index, chosen SKILL.md via permitted tools. No claim of native auto-discovery before smoke test.
- Claude Code: optional adapter via its supported project rules/skill/plugin configuration; no duplicate canonical copies unless a tested sync mechanism is needed.
- All: least privilege, no hidden external installs, no private context to external MCP, no automatic production access. If tools unavailable report BLOCKED and use official docs/manual checks when possible.

## Evaluation and adoption
Test each new or changed skill with one positive trigger, one non-trigger, one failure/unsafe scenario, and a real representative task. Compare baseline and candidate on correctness, regression detection, evidence quality, context/time/cost where measurable. Capture tool/version, repo SHA and results; no synthetic PASS. Review external packages per AGENT_ENGINEERING_TOOL_REVIEW_2026-12-03.md. Skills are instructions, not enforcement: implement deterministic checks in existing CI only via approved tested PR. `docs-engineering-ci.yml` (`engineering-contracts`) runs `agent-toolchain.mjs` (`doctor`, `docs-check`, `ledgers`, `budget`, `maturity`), `skill-router.mjs --check --budget`, and `architecture-guard.mjs --metrics`; `frontend.yml` also runs the core toolchain/router checks. This proves structural validity, not model skill effectiveness.

## References (reviewed 2026-12-03)
- https://github.com/addyosmani/agent-skills — lifecycle engineering patterns; no wholesale import.
- https://developers.openai.com/api/reference/cli — project skill directory.
- https://developers.openai.com/blog/eval-skills — skill evaluation.
- https://antigravity.google/docs/skills/ and https://antigravity.google/docs/rules/ — discovery.
- https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/subsystems/skills.md — harness skill registry.
- https://owasp.org/projects/asvs — security verification; https://csrc.nist.gov/Projects/SSDF — secure development.
- https://www.w3.org/TR/WCAG22/ — accessibility; https://opentelemetry.io/docs/concepts/signals/ — telemetry.
