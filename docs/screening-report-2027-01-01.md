# Screening report — Instinct instructions, taken correctly (2027-01-01)

One acceptance gate for everything below: local proof on the exact
candidate, independent review, no merge/publish/cost/irreversible
deletion/secrets/science content in this batch.

## Done in this batch

- Official local stack: `make dev-up` / `make dev-check` / `make dev-seed`
  (`scripts/dev-up.sh`): loopback-only ports, refuses non-loopback DB,
  migrate + rich seed + api/worker/formula-worker + web, health wait.
- Rich deterministic seed, idempotent on re-run: 2 schools, 53 users,
  3 classes (30-student class), 2 courses, 6 lessons, 12 synthetic
  questions, 5 entitlements, parent with two children.
- Dev-only login alternatives (google/whatsapp/email), labelled
  `development-only:<provider>`, loopback-only, demo accounts only,
  rejected outside development/test/local config.
- Local media provider behind the same quarantined-upload contract:
  signed quarantine PUT only, magic-byte/size/hash completion gate,
  staged promotion, public final GET only, secret required.
- Exam-readiness checklist card from displayed evidence only (measured /
  support / fresh gates + timed mock link), explicitly not a score
  prediction; unit-tested.
- Global benchmark and panel-additions policy docs with sources.

## Screened, not deleted

Dead pages/links, query performance, messaging/payment/gateways/
packages/memberships/rewards/AI assistants/operations-research/test
readiness were audited by specialists. Deletion rule stays: prove no
consumer (route, link, API mount, test, legacy contract) before any
removal; candidates without that proof stay. Known open risks carried
forward, not hidden: payment not live-configured, mail recovery needs
a verified provider/domain, worker/backup/monitoring unproven hosted,
mastery weights uncalibrated, classroom/guest policy undecided,
no deputy-director role, no RLS, silent truncation lists documented in
the master plan.

## Journey proof (local real stack)

8/8: dev-login google/whatsapp/email labelled + me 200, non-demo
rejected 401, local-media quarantine round-trip byte-identical,
seeded course in catalog + student page renders 390px, parent
children=2, second-school director role school_admin.
pageErrors=0, http5xx=0.

## Specialist findings folded in after review

- Dead-link audit: live broken links fixed (admin skills tab, checkout
  paths, foundation topics API, media asset thumbnails). Legacy aliases
  and `/b/:slug` kept pending usage proof; 12 dead frontend files
  (~2,300 lines) are deletion candidates in a small reviewed batch, not
  deleted blind. Supervisor interventions page has no nav entry.
- Query audit (static, needs measured proof): evidence report paginates
  in memory, evidence write N+1 + full-history mastery recompute,
  `uuid::text = ANY` defeats indexes in hot paths, notification body
  copied per delivery, AI credential queries per call, membership
  catalog N+1, rewards read-writes. Fix order and measurement targets
  recorded by the audit; index additions only after EXPLAIN proof.
- Readiness matrix: packages/rewards strong; messaging/payment/AI code
  real but hosted configuration unproven (no worker in render.yaml,
  Tap keys undeclared, no webhook reconciliation, WhatsApp templates
  missing); operations research partial (knapsack/ATA, no solver).
  Acceptance: closed trial without real money until P0 gate passes.
- Reviewer blockers fixed: dev API loopback bind, local media secret
  fail-closed with no default, draft-figure support in local provider,
  seed entitlements moved to commerce_entitlements with renewal,
  readiness card renamed to evidence completeness with merged gates,
  hasMore disclosure and state-conditional CTA.
