# ALMEAA institutional capability standard
2026-12-03. Companion to ENGINEERING_OPERATING_MODEL.md, handbook, A–H pillars and sole active plan03. This is a capability/acceptance reference, NOT an independent backlog, runtime implementation, certification or permission to deploy. Apply only relevant sections.

## Institutional functions and evidence
| Function | Required practice | Evidence |
|---|---|---|
| Product strategy and discovery | owner outcomes, user research, explicit hypotheses, scope, acceptance, roadmap dependencies | approved capability contract, feedback and decision log |
| Educational design | curriculum alignment, learning objectives, prerequisite graph, worked examples, feedback, remediation, cognitive load, age-appropriate design | educator review, sample learning journeys, outcome rubric |
| Assessment and psychometrics | blueprint coverage, item validity, distractor analysis, difficulty/discrimination, reliability, fairness, calibration uncertainty, accommodations | versioned assessment blueprint, reviewed items, simulation and empirical evidence when available |
| Learning science and OR | scoped mastery evidence, deterministic scoring, spaced practice, adaptive policy, optimization constraints and feasibility | mathematical invariants, golden cases, replay tests, no unsupported learning efficacy claim |
| Content operations | stable question identity, copyright/provenance, Arabic/math fidelity, review/approval, version and archive, R2 media dedupe | source trace, content QA, reference integrity |
| Architecture and platform | domain ownership, modular monolith, ADRs, API compatibility, migration and rollback | dependency map verified against code, contract tests |
| Engineering delivery | specification, incremental design, RED/GREEN, review, maintainability, change management | focused diff, exact-head CI, regression evidence |
| Security and supply chain | threat modeling, least privilege, tenant isolation, secure development, dependency provenance, vulnerability triage | negative tests, reviewed dependency changes, audit evidence |
| Data governance | data classification/minimization, access, retention, lineage, restore, deletion policy | scoped data flow and validated recovery; legal review when applicable |
| AI governance | prompt/version registry, evaluation datasets, injection defense, output validation, cost and latency, fallback, human escalation | bounded synthetic evaluations, leakage tests, no scoring authority |
| UX and accessibility | RTL, mobile/tablet/desktop, keyboard, focus, error recovery, WCAG target | paired Legacy runtime evidence, manual and automated accessibility checks |
| Interoperability | consider QTI, CASE, Caliper, LTI, OneRoster when a real integration is approved | versioned mapping, conformance tests, no claim of certification |
| Reliability and incident response | service objectives, monitoring, runbooks, incident severity, containment, recovery and blameless review | measured SLIs, restore drill, regression follow-up |
| FinOps and capacity | unit costs per learner/session/AI call, storage/egress, budget controls, load baseline | measured cost and capacity, explicit approval for spend |
| Commercial operations | server pricing, entitlement, payment reconciliation, refunds, school contracts and support | transactional and idempotency tests, audit ledger |
| Customer success and support | role-specific onboarding, reproducible bug reports, escalation, knowledge base | verified user outcome, sanitized support evidence |
| Engineering knowledge and agent operations | skill routing, context recovery, tool audit, exact SHA, independent review, handoff | reproducible commands, skill evals, verified tool status |
| Business continuity | ownership, succession, backup, disaster recovery, vendor exit strategy | documented and tested recovery, portable data/contracts |

## Management cadence and decision boundaries
Owner supplies product and educational intent. Lead agent selects proportionate engineering roles, makes reversible decisions and records rationale. Major product policy, spending, external data sharing, irreversible migrations, production access and legal interpretation require appropriate authorization. Do not pretend to employ humans or run autonomous agents. Use existing plan/checkpoint/PR records as single work queue; no duplicate plans. At each slice define accountable writer, acceptance and reviewer; independent review is required where existing governance demands it. Track delivery lead time, failed changes, recovery time, escaped defects, reliability and educational outcomes only with measured definitions and denominators. Never optimize commit count or skill count as success. No fabricated KPI values.

## Engineering lifecycle coverage
Idea refinement and spec → constraints and architecture → task decomposition → incremental implementation → TDD and debugging → browser/runtime verification → security and accessibility review → code simplification with evidence → CI/release → documentation and incident learning. Route through existing engineering-method, performance-reliability, accessibility-privacy, API, parity, DB, learning, AI, RBAC, CI and release skills. Use institutional-education and institutional-operations skills for the additional concerns; system-design, test-debug-refactor, security-threat-model and agent-context-evaluation provide deeper task-specific procedures. External tools remain governed by the ten-candidate register and local activation guide.

## Public references reviewed
- https://www.microsoft.com/en-us/securityengineering/sdl/practices
- https://learn.microsoft.com/en-us/devops/devsecops/capability-model
- https://learn.microsoft.com/en-us/azure/well-architected/what-is-well-architected-framework
- https://www.nist.gov/itl/ai-risk-management-framework
- https://www.1edtech.org/workstream/assessment
- https://standards.1edtech.org/
- https://github.com/addyosmani/agent-skills
These are references, not evidence of ALMEAA conformance or replication of another company's scale.
