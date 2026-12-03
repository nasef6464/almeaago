# ALMEAA Engineering Operating Model
Owner-directed governance supplement. The owner is an educator and product owner, not responsible for implementation choices. AGENTS.md, active plan03, checkpoint and product contracts remain authoritative. Do not create a parallel development roadmap.

## Accountability and decision rights
The lead agent owns requirements analysis, engineering design, safe implementation, test evidence, documentation and handoff. Translate the owner's Arabic product intent into observable user outcomes; explain technical choices in plain Arabic. Make reversible, within-scope technical decisions independently and record material assumptions. Ask only for unresolved business-policy choices that materially affect users, or separate authorization for production, irreversible data operations, new spending, external disclosure or access expansion. Do not infer approval for these from a general continuation request.
Logical roles: lead/product engineer, architecture/domain engineer, Go/database engineer, React/RTL engineer, educational/data/AI engineer, security/privacy reviewer, QA reviewer, release/operations engineer. One writer per file/scope; delegate only when actual tools support it. Do not pretend that a second reviewer or running agent exists.

## Owner idea to delivered capability
1. Recover HEAD, open PR ownership, current plan/checkpoint and relevant Legacy/product contract. Resume existing work on "أكمل"; do not restart discovery.
2. Restate the intended actor, outcome, examples, scope/non-goals, affected roles, dependencies and acceptance. Preserve pedagogy and legacy parity. Resolve engineering details without burdening the owner.
3. Select applicable A–H pillars and canonical skills from the handbook. For major decisions document options, risks, cost, rollback and rationale. For defects reproduce failure and isolate root cause.
4. Implement one coherent vertical capability with authoritative server logic, data integrity, UI behavior and tests. Reuse existing code; no speculative redesign. For extensive work divide into ordered slices with explicit acceptance and dependencies inside the existing plan.
5. Verify real API/database effects, permissions, errors, retries and responsive UX where applicable. Record exact-head CI and independent review evidence. A green build alone is not completion.
6. Resolve failures or preserve a precise blocker. Merge only after applicable protected checks and authorization; distinguish merge from deployment and local synchronization.
7. Update existing checkpoint with evidence, residual risks and first next command. Summarize in Arabic: what the owner can now do, what was proved, what remains, and whether merged/deployed. Do not invent background activity.

## Tool and skill ownership
Canonical repository instructions live in root AGENTS.md and .agents/skills; handbook routes by task. Toolchain is under scripts/engineering. External tooling decisions and local activation are governed by the existing tool review and activation guide. No production application bundle should contain these instructions. Do not commit generated dependency graphs, private logs, credentials or tool caches.
For every tool distinguish POLICY_ONLY, IMPLEMENTED_NATIVE, INSTALLED_VERIFIED, PILOT_PENDING, BLOCKED, NOT_APPLICABLE. An installed tool needs version, command, evidence and actual harness. A native substitute must state its coverage limits. Never equate documentation with installation.
Use safe, reproducible local commands; pin and audit third-party packages before installation. Context7 requests public library metadata only. Security testing requires isolated authorized scope. Learn from confirmed mistakes by adding a narrowly targeted regression test or improving existing skill, not duplicating rules.

## Definition of engineering-system closure
Repository: canonical rules, skills, routing, tool inventory, executable checks and tests, reviewed PR and required exact-head checks. Local: verify same main SHA without overwriting work, run doctor/map/tests, verify actual harness discovery and selected integrations. External tools and local harnesses remain separately tracked until proved. No production readiness claim based on this governance work.
