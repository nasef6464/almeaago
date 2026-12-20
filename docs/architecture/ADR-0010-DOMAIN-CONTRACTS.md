# ADR 0010 — One-way contracts inside the modular monolith

**Decision, 20 December 2026**

The admin account transaction needs an organization scope update. Identity
defines its requested change, read projection and missing-scope signal.
Organizations implements the gateway, owns relationship validation and writes
membership, classes and links through the caller's transaction. A missing
gateway still fails closed. Preserve nil versus empty lists, role changes and
the existing not-found mapping. Do not detach those writes into a background job.

Assessment owns the submitted question and skill snapshot. Learning consumes it,
owns progress and mastery, and resolves study-plan resources from Assessment.
The existing aliases retain type identity for callers and test doubles.
The delivery path and failure semantics of submission are unchanged.

A shared domain package would obscure ownership. A separate process would
introduce consistency and retry work without a measured scaling requirement.
Use the existing injected gateways and one database. The composition root
constructs the router independently of listener and rewards worker startup.
The worker retains its bounded batch and cancellation path.

Reject new domain cycles in the existing guard. Review the combined graph
when introducing build-specific implementations. Complexity, interface width
and matching bodies guide review only. Similar functions with different
authorization or error contracts may need to remain separate.

No schema or data migration. Roll back the type moves with their aliases and
call sites as one change. Reverting only one side can break compilation.
