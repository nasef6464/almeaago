# ALMEAA V2 — almeaago

Clean rebuild of the ALMEAA education platform from a verified product blueprint.

## Approved stack
React + TypeScript + Tailwind CSS + Vite + KaTeX · Go + sqlc · PostgreSQL · Redis · Cloudflare R2 · OpenAPI · WebSocket · Playwright · Modular Monolith.

## Repositories
- New implementation: `nasef6464/almeaago`
- Legacy behavioral/visual reference only: `nasef6464/almeaacodax`

## Non-negotiable rules
- Preserve functional, role, data and visual parity unless a change is explicitly approved.
- One stable question identity; assessments, review and remediation reference it instead of cloning it.
- School membership is separate from learning entitlement.
- Durable relationships use relational tables, not unbounded arrays on users.
- Large media lives in R2; PostgreSQL keeps metadata and references.
- Growing collections are paginated/bounded from the first endpoint.
- Sensitive commands are idempotent and audited.
- Server-side authorization is mandatory.
- AI is never the source of truth for scoring or deterministic mastery.
- CI/Vercel/Render/DB/bandwidth/AI consumption is budgeted.
- A feature is complete only at `PARITY_PROVEN`.

## Local development (one command)

```bash
make dev-up     # postgres+redis, migrate, rich demo seed (2 schools), api, worker, web
make dev-check  # preflight only
make dev-seed   # infra + migrate + seed only
```

Local only: loopback database enforced, filesystem media provider and
labelled dev-login substitutes (`POST /api/v1/auth/dev-login`) are refused
outside development/test/local. Demo accounts are printed at startup.

## Start here (canonical authority order)
1. `AGENTS.md` (binding multi-agent rules, Real-Stack acceptance, Local First / Cloud Last)
2. `docs/migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md` (sole execution plan)
3. `docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md` (active operational handoff)
4. `docs/engineering/AGENT_ENGINEERING_HANDBOOK.md` (pillar-to-skill routing for the 28 canonical skills)
5. `docs/ALMEAA_ENGINEERING_PILLARS_MASTER.md` (Pillars A–H)
6. `docs/architecture/PROJECT_MAP.md` (codebase map & guardrails)
7. `docs/blueprint/00_MASTER_INDEX_AR.md` (product blueprints)

> Note: `docs/CURRENT_STATE.md` and `docs/PROJECT_EXECUTION_PLAN_AR.md` are preserved as historical summaries, not active queues or competing plans.
