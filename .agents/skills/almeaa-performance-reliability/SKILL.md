---
name: almeaa-performance-reliability
description: Measure and improve ALMEAA Go, PostgreSQL, Redis, R2, React, jobs and realtime performance or reliability without changing product contracts.
---

# almeaa-performance-reliability

Read applicable A/C/G/H pillars and handbook guardrails. Establish workload, environment, SHA and baseline latency p50/p95/p99, errors, resource and query counts; no invented measurements. Inspect query plans in isolated DB, bounded pagination, N+1, indexes and write cost. Validate scoped cache keys, invalidation, revocation and failure behavior; Redis not durable authority. Inspect Go timeouts, cancellation, worker retries/idempotency, WebSocket reconnect, media direct delivery and UI bundle/initial viewport. Test affected load and recovery with synthetic fixtures only; compare before/after and document tradeoffs. Use existing tools first (Go tests/benchmarks, PostgreSQL EXPLAIN, Playwright, approved k6). No production load tests or deploy without separate authorization.
