# Engineering guardrails for code changes (humans and AI agents)

For backend, database and exam changes, record evidence for the applicable checks in the PR. Record non-applicable checks and known existing gaps explicitly. This checklist complements AGENTS.md and does not waive any existing required gate.

## Exams and concurrency
- [ ] Avoid exclusive locks on shared assessment or assignment rows for learner starts. Preserve publication consistency, serialize allocation for the same learner/target, retain unique constraints, and prove concurrency on PostgreSQL.
- [ ] Prefer a small acknowledgment in new answer/time APIs. Existing response contracts must not change without a separate coordinated migration.
- [ ] Grading and submit stay in one transaction and stay idempotent (submission key). Exam time is decided by the server clock, never by the browser.
- [ ] Bound synchronized bursts with a queue or suitable jitter where it does not change server-enforced deadlines.
- [ ] For materially changed hot-path table queries, verify relevant indexes with `EXPLAIN` on representative data. No N+1 loops: batch with `ANY($1)` or one `INSERT ... SELECT`.
- [ ] New unbounded lists require a bounded pagination contract (normally `limit <= 100`). Prefer keyset pagination over `OFFSET` for big tables.

## Cost, abuse and availability
- [ ] Every endpoint that calls a paid provider (AI, SMS, WhatsApp, payments) has per-user and global limits and a daily cap.
- [ ] Evaluate abuse limits for exposed routes; cache only anonymous, invariant responses where the documented invalidation window is safe.
- [ ] Redis unreachability degrades core API startup/readiness without blocking PostgreSQL-only login and exam journeys. Redis-dependent realtime or cache-backed features can degrade or fail; test and report them separately. Invalid Redis configuration still fails startup.
- [ ] Pool settings `DB_MAX_CONNS` (default 20) and `DB_MIN_CONNS` (default 2, capped by the configured max unless explicitly set) must fit the database budget across all instances. Zero is valid for the minimum.
- [ ] External calls have timeouts. No unbounded `io.ReadAll`, no request body without `MaxBytesReader`.

## Security
- [ ] No real secret, password, token or key in code, fixtures, logs, docs or commit history. Use secure configuration and isolated synthetic accounts.
- [ ] Authenticated browser writes validate session, CSRF and object-level authorization. Intentional anonymous routes and signed webhooks require their own documented abuse/authentication policy.
- [ ] Untrusted rich HTML must be sanitized before insertion; plain React text should stay escaped. New `dangerouslySetInnerHTML` needs a reviewer note.
- [ ] Client errors must not include SQL, stack traces, secrets or private internal metadata; public contract IDs may be returned as designed.

## Quality gates
- [ ] A change that fixes a bug adds a test that fails before the fix.
- [ ] No "quick fix" that disables a check, widens a permission, raises a timeout or limit, or catches and ignores an error to make a symptom disappear. State the root cause in the PR.
- [ ] Migrations are additive and have a down file. Never edit an applied migration.
- [ ] Production data and test data never mix: test fixtures are created and removed by tests only.
- [ ] Before merge: `go vet ./...`, `go test ./...`, `npm run build` in apps/web, and the e2e workflow are green.

## Deployment notes for this batch (no deployment configuration change)
- AI chat: `AI_GUEST_CHAT_DAILY_CAP` defaults to 500 requests per process window, not a provider-spend or fleet-wide guarantee. A restart resets it. The guest short windows use the observed network peer, never caller-supplied forwarding headers; when a proxy is the only observable peer, users behind it share its limits. Verify ingress before any rollout that requires per-visitor separation.
- Sitemap: ordinary builds are offline and include static pages. To include up to 100 public courses, explicitly provide a trusted `SITEMAP_API_URL` at build time; errors fall back to static URLs. `SITE_URL` controls the canonical origin. No private courses or unavailable pagination are assumed.
