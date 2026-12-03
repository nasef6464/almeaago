# Local activation and acceptance — ALMEAA engineering
This is the operating companion to AGENT_ENGINEERING_HANDBOOK.md. Existing plan and checkpoint remain authoritative. No production access or automatic third-party installation.

## Synchronize
Inspect git status, branch, remote and open PR ownership. Fetch origin; do not reset, stash or overwrite another writer. For review use a separate worktree on governance/agent-engineering-tool-review-2026-12-03 (or main after approved merge). Verify exact SHA. From repository root:
- node scripts/engineering/agent-toolchain.mjs doctor
- node scripts/engineering/agent-toolchain.mjs resume
- node scripts/engineering/skill-router.mjs --check
- node scripts/engineering/skill-router.mjs questions graphics
- node --test scripts/engineering/agent-toolchain.test.mjs scripts/engineering/skill-router.test.mjs

Use the router's primary paths only for the current task and defer followup paths until needed. It is deterministic, reads no skill bodies, and requires no model or external service. For an actual reviewed base commit, use `node scripts/engineering/agent-toolchain.mjs impact <base-sha>`; inspect untracked work separately. Measure context/token usage with the actual harness if supported; do not claim a saving from skill counts alone.
- node scripts/engineering/agent-toolchain.mjs map > ../almeaa-dependency-hints.json
The map is a local fallback, not Graphify: relative JS/TS imports and Go package string hints, no semantic claims, dynamic routes or full data relationships. Keep output outside source and never upload to external services. Verify edges against actual code. Dirty worktree output is not exact-HEAD proof.

## Tool acceptance matrix
- Graphify: inspect official upstream pinned release, package identity and install scripts; local isolated Python environment; inspect supported harness adapter and data flow; compare graph to source and fallback map. No external LLM/index upload without authorization. If incompatible use native map plus targeted git/rg and existing architecture references.
- Addy Osmani skills: inspect individual pinned SKILL.md and executable dependencies; merge only missing specification, debugging, design, test and review practices into canonical skills. Native engineering-method is baseline, not an assertion of upstream installation.
- Context7: use installed connector/MCP if available; query library + pinned version only, compare official docs. No secrets in tracked config.
- Desloppify: isolated read-only scan with pinned package and verified Go/TS support; classify findings by evidence and never auto-delete. Fallback existing Go/TS tests, lint, dependency scans and manual review; do not treat a score as acceptance.
- Find Skills / Awesome Agent Skills: search official catalogs on demand; inspect license, provenance, SKILL.md/scripts and permissions before adding. No bulk or automatic install.
- Claude Code Setup: optional only in Claude Code. Native doctor and existing rule routing are cross-harness substitutes for inventory, not feature-equivalent.
- Claude-mem: optional only if actual harness supports it, local retention and redaction verified; existing Git checkpoint remains authority. No external memory of student data.
- Strix: separate approved isolated security scope, synthetic data, cost and network limits; no live target scan by default. Existing RBAC negative tests and OWASP review are baseline, not a penetration test.
- 21st MCP: optional for explicitly approved new UI only, no redesign of legacy parity; review licensing, accessibility, dependencies and RTL.

## Cross-harness smoke tests
For Codex, Antigravity and actual DeepSeek harness independently record version, repo SHA, discovered skills, a positive and negative trigger, selected skills, real evidence, and limitations. If no native discovery, explicitly load canonical AGENTS.md and relevant SKILL.md; do not copy divergent skill bodies. Verify any external integration before saying installed. Record PASS/FAIL/BLOCKED/NOT_APPLICABLE with exact commands. Run applicable gates, review diff and open/refresh PR; only merge with required checks and authorization. Do not alter production, cloud settings, secrets or product code for this governance batch.
