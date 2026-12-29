# operations

Audit, health, backups, integrations, privacy and telemetry.

Business logic belongs in this domain. Cross-domain access must use explicit contracts, not arbitrary table access.

### Runtime error triage scope

The existing administrator-only observability snapshot includes an additive
`http.errorTriage` summary of at most 512 recent completed requests in the
current Go process, using the latency sample's fixed capacity. It counts 4xx
excluding 429, 429 and 5xx separately; it returns up to five groups per
category, ordered by recurrence and latest completion. Groups use only
registered route templates (or an unmatched marker), a fixed method vocabulary
and response status. The oldest/newest timestamps describe the observed sample;
the counters do not identify why a request received its status. No request data,
database events or background polling are added. Restart loses the sample;
history across instances, durable alert delivery, retention and externally
verified incident detection remain separate operational decisions.

Runtime telemetry stays visible when audit or readiness reads fail. If the
authenticated observability request cannot read database counters, it marks
`countsAvailable: false` and omits `counts`; the response never substitutes
zero for an unmeasured value. This is not an authentication bypass: if the
existing administrator authentication cannot complete during a full outage, the
telemetry endpoint remains inaccessible.
