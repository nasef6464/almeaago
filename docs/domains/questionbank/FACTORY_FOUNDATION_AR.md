# Question Factory — أساس التصميم التنفيذي
Status: SPECIFICATION / UNVERIFIED. Base: 8c7c7ee54712183e52d5bfc3ab01234fd59bdc3f.
Authority: [single execution plan](../../migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md). This is a subordinate design, not a second execution plan.

## Boundaries
Questionbank owns question identity, versions, authoring, import and review. Assessment owns attempts/scoring; Learning owns mastery/review; Taxonomy owns classification; Media owns bytes; AI consumes authorized projections. Commerce and organizations retain entitlement and school scope. Never copy canonical questions into new banks. Preserve historical version references.

## Workspace
Existing QuestionBankAdminPage hosts factory navigation; preserve current header, filters, collections and role guard. Reuse QuestionAuthoringPanel, QuestionImportPanel, WrittenQuestionUpdatePanel and QuestionReviewDetailModal. Admin-only import/export scope initially; teacher access must follow existing server policy. Lazy-load heavy PDF/figure editors; no extra requests on opening bank. Future books/slides/MCP are documented extensions, not empty production routes.

## Connections
```mermaid
flowchart TD
  A[Question Center] --> B[Factory workspace]
  B --> C[Existing authoring/import/update panels]
  C --> D[questionbank-client]
  D --> E[HTTP transport]
  E --> F[Questionbank application]
  F --> G[Repository contract]
  G --> H[(PostgreSQL)]
  F --> I[Media contract]
  I --> J[R2]
  H --> K[Authorized version projections]
  K --> L[Assessment / Learning / AI]
```
Renderer: shared QuestionRichContent remains content boundary; assessment interactions and scoring remain separate. Verify PR #582 ownership before edits.

## Work packages (dependency order, not new program)
| Slice | Files to inspect/reuse | Acceptance |
|---|---|---|
| A | QuestionBankAdminPage.tsx, QuestionBankChrome.tsx | existing actions preserved, admin/teacher isolation, RTL mobile |
| B | QuestionRichContent.tsx, questionPresentationDefaults.ts, QuestionPresentationEditor.tsx | Arabic/Latin digits and direction independent; golden fixtures; no answer leakage |
| C | taxonomy client, questionbank-client.ts | export real scoped IDs/codes, versioned schema, no invented skills |
| D | domain/import.go, application/import_service.go, transport/http/import_handler.go, repository/postgres/import.go, OpenAPI | text-only and mixed import, exact preflight, duplicate protection, existing image compatibility |
| E | utils/figureTemplates, Media | bounded safe SVG generation, shared assets, labels anchored, no arbitrary scripts |
| F | assessment, learning, AI projections | historical attempts unchanged; entitlement and school isolation |
| G | future books/slides/MCP | separate approval after core gates |

## Data and API
No migration authorized by this design alone. Inspect current schema and DTOs first. External JSON is an adapter, never a second persistence model. ImportCommand contains CreateCommand and ImportProvenance (document, source item, image hash, page/question coordinates); preserve current semantics. Latest main commit advertises pending_review imports; verify implementation and legal workflow transitions, do not revert to draft by assumption. Existing preflight token/hash, transaction, idempotency and rollback constraints remain. Keep batch cap 100 until measured. Do not invent endpoint paths; reconcile OpenAPI and mounted router. Learner DTO must exclude answer key and private AI metadata before submission.

## Gates
Run agent-toolchain resume/maturity, inspect open PR ownership and checkpoint before production edits. Baseline network count, bundle size, latency and query plans; no unmeasured performance claims. Test unit, PostgreSQL integration, mounted OpenAPI, role-negative tests, Playwright RTL 390/820/1440, historical attempts, duplicate retry, expired/changed preflight, image-only compatibility, text-only import, malformed content and XSS. Run make arch-check and repository CI; no direct fetch, no cycles, TS 500/Go 700 limits. No deploy. Record exact-head evidence in canonical checkpoint/gap-register/verification after coordination.
