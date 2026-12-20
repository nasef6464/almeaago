# Development Protocol

## Before work
1. Read `AGENTS.md`, active `docs/migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md`, and `docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md` (via `node scripts/engineering/agent-toolchain.mjs resume`).
2. Run `node scripts/engineering/skill-router.mjs <task>` and inspect relevant blueprint/domain docs.
3. Identify exact domain owner and open PR overlap before editing.
4. Define tests and parity evidence before implementation.

## During work
- Keep business logic out of HTTP handlers.
- No cross-domain arbitrary SQL.
- No new dependency without a reason.
- No hidden schema changes; migrations only.
- No new external service just to simplify local development.
- No Vercel/Render deploy for routine code edits.
- Prefer one coherent commit/PR over noisy micro-pushes.

## After work
- Run targeted tests first.
- Run required CI gate once.
- Update `CHECKPOINT_AR.md`, `gap-register.json`, and `verification.json` (`CURRENT_STATE.md` is historical summary only).
- Record the next exact action.
- Do not call a feature complete without evidence.

## Debugging rule
Every production bug should map to:
Domain -> application/service -> repository/infrastructure -> transport/UI.
If ownership is unclear, fix the architecture boundary rather than adding a random workaround.
