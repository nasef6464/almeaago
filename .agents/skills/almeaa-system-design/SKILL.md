---
name: almeaa-system-design
description: Design or change cross-domain architecture, interfaces, storage, concurrency or integrations.
---

# almeaa-system-design

Read AGENTS.md, plan03, checkpoint, handbook and approved product contract. Inventory existing owners, callers, data flows and failure boundaries before choosing a design. Specify actors, invariants, non-goals, API compatibility, transaction boundaries, idempotency, concurrency, authorization and consistency. Compare at least two credible options for material decisions; prefer the existing modular monolith unless measured constraints justify change. Include capacity, observability, migration, rollback and cost. Record an ADR only for durable consequential decisions. Test architecture assumptions with a thin vertical slice and negative scenarios; do not introduce speculative services or infrastructure.
