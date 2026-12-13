# ALMEAA Go — Agent execution rules

**Shared work and handoff • all agents** — Before coordinating or taking over a task, read the [live team record](https://github.com/nasef6464/almeaago/blob/docs/plan03-dec12/TEAM_STATUS.md), follow [almeaa-team-workshop](.agents/skills/almeaa-team-workshop/SKILL.md) and use the [handoff card](HANDOVER.md). Run `node scripts/engineering/skill-router.mjs workshop` to locate the skill. Confirm one joint decision, one implementer and a separate reviewer. Never infer consent from silence or claim an absent agent participated. Respect read-only scope.

## Start here — shared execution, not a new plan

For functional reviews, use the [shared user journey and verdict definitions](docs/migration/OWNER_BATCH_DELIVERY_CONTRACT_AR.md#functional-review). Before acting, read [CONTRIBUTING.md](CONTRIBUTING.md) for owner requests, onboarding and independent review. Run `node scripts/engineering/agent-toolchain.mjs resume` from the repository root and verify the live target. A review-only request is read-only. Report findings and evidence gaps separately. Never claim independent acceptance of your own changes.

### Real-Stack User Journey Acceptance — binding owner direction (2026-12-05)

This is a mandatory completion gate for **all agents (Codex, Antigravity/Gemini, reviewers and other harnesses)**, alongside Local First / Cloud Last, not a new roadmap, separate skill catalog or demand to rerun the entire product per edit. The lead agent owns proof of usable delivery; the owner is not the QA operator. Preserve the existing engineering company model, A–H, 29 canonical skills, and plan03. A green build, isolated service test, mocked Playwright test, a visible button, HTTP 200, or merged PR is not sufficient functional acceptance.

- **Before implementation:** recover the current plan, ownership, baseline and affected actor journeys. Define observable acceptance from the normal entry state (login, navigation, default filters, empty/loaded/error states), required permissions and downstream consumer outcomes. For existing failures reproduce the user's exact sequence before fixing. Inventory user-visible actions (buttons, links, forms, dialogs, filters, pagination, bulk operations, uploads, publish/archive, retry) against product/Legacy contracts, React handlers, OpenAPI and Go routes; include adjacent affected journeys. Do not invent requirements or assume all untested actions fail.
- **Use existing skills and tools, not a new parallel system:** for UI work run `node scripts/engineering/skill-router.mjs ui api bug`; add relevant database, security, school, learning, questions, payment, accessibility or release route at the corresponding subtask. Load `almeaa-rtl-browser-verifier`, `almeaa-parity-checker`, `almeaa-api-contract-validator`, `almeaa-test-debug-refactor`, and applicable `almeaa-rbac-audit`, `almeaa-db-migrator`, `almeaa-learning-workflow-validator`, content/education and release skills selectively. Use the installed Playwright/Chromium and existing real-browser/Go integration harnesses first; inspect their fixtures and routing, do not equate the default mocked E2E suite with real-stack. Use actual local browser control (Gemini/Antigravity or Codex browser/computer tools if supported and authorized), DevTools/Network/Console/DOM, Playwright traces/screenshots and repeatable assertions, Go tests, psql and Redis inspection as applicable. Verify available tools with AGENT_LOCAL_ACTIVATION and LOCAL_TOOLCHAIN; browser MCP or other extensions are optional, require verified installation/source/permissions, and are not a substitute for assertions. Never claim a browser tool is installed or was used without evidence. Context7 for public versioned library docs only; no secrets or student data in external tools.
- **Local real-stack proof before delivery push:** run the matching React build/dev server, Go API, isolated PostgreSQL with current migrations, Redis and required workers/media test storage; confirm frontend/API base URLs, process versions and DB isolation, fail closed on production targets. Use synthetic scoped accounts and realistic fixtures. Start a fresh browser context, navigate from the actual login page and perform real authentication (for affected authenticated journeys), then use the same menu/button path as the intended role. No mock auth, intercepted product API, prefilled state bypass or direct endpoint-only shortcut counts as this acceptance. Controlled external-provider substitutes may be used at genuine third-party boundaries; record them and any hosted verification still needed. Noninteractive back-end changes require proportionate real API/storage and affected consumer regression rather than irrelevant browser work.
- **Verify every effect:** capture sanitized actual request/method/payload, response and status, server-side authorization/CSRF and validation, observable UI feedback, actual persisted state via independent read/DB query and reload/relogin; then verify the affected student/teacher/parent/school/admin consumer in a separate role session when applicable. Include meaningful negative/boundary/retry/isolation cases; test default and incomplete prerequisites, keyboard/focus, RTL 390/820/1440 and actual actions, not just overflow. No unexpected console errors, failed requests or success messages without the claimed effect. Record justified expected failures. For content/assessment preserve provenance, correct keys, scopes, versions and scoring. Never operate production data or make live purchases/AI calls as a test.
- **Evidence and disposition:** reuse existing gap-register.json, verification.json and CHECKPOINT_AR.md. Record stable journey/action ID, actor, entry/preconditions, expected vs observed, exact SHA/dirty-state, fixture and target environment, tool/command, local browser trace/screenshots and network/persistence evidence, negative outcomes, impacted consumers, CI and reviewer. Classify VERIFIED (within explicitly tested scope), PARTIAL, FAILED, MISSING, UNVERIFIED or BLOCKED; separate MOCKED, REAL LOCAL, CI and authorized HOSTED/PRODUCTION evidence. A reviewer checks the actual test and evidence, not a summary. Missing required journey proof blocks acceptance/ready-for-merge; if local tool/environment unavailable, report precise blocker, continue independent work and do not mark verified. Retain sanitized artifacts locally, share only necessary safe evidence.
- **Progressive audit of existing product:** use existing plan03/gap register, start with owner-reported question-bank management default-entry journey (#352) and other proven high-impact failures. Verify admin centers then affected learner, teacher/trainer, school director/supervisor and parent journeys by dependency and risk. For bank management, start without a selected subject, make scope selection discoverable, preserve backend scope/RBAC, test create/edit/rules/membership/reload and learner visibility/entitlement; distinguish editorial “most frequent” from measured recurrence. Do not modify the live bank. Reuse verified tests and prior evidence where applicable, add regression for each confirmed defect, run relevant journeys after changes, broaden to affected roles and required gates at release. Do not restart the full audit every slice or block independent Codex work.
- **Delivery:** locally prove the complete slice, batch related corrections into a focused push, run applicable exact-head CI and independent review, then merge/release only per existing authorization. Distinguish tested local, merged and deployed; bounded authorized post-release smoke check on compatible frontend/backend/schema versions is a separate requirement. The owner need not discover basic functional bugs or repeat this instruction. Never promise zero defects; document residual gaps/risks and the next safe action.

### Focused delivery evidence
- Use the [existing PR template](.github/pull_request_template.md) to record evidence for eight checks: edge cases, server validation, user-facing errors, important tests, secrets, performance, safe logging, and regression. Record PASS with evidence, FAIL/UNVERIFIED with the blocker, or N/A with a reviewer-checkable reason. Missing evidence for an applicable requirement prevents acceptance; the checklist does not replace existing real-stack, CI or release gates.
- Keep proof proportional: small fix = exact repro and affected regression; feature = affected role journey through persisted outcome and downstream consumer; release = applicable checks on the exact candidate plus version compatibility, recovery evidence and separate authorization. When a decision rule changes, explain to the owner in plain Arabic: input → why the rule selected this outcome → output, with one ordinary and one boundary case.
- For recommendations in G0–G7, use the existing learning-workflow skill to verify why the next step was selected. For agent skill selection, use the existing agent-context skill. Neither addition changes the execution plan, scope or ownership.

### Local First / Cloud Last — binding owner direction (2026-12-04)

Applies to Codex, Antigravity, ChatGPT and every implementation/review agent on both programs, including documentation-only work. Use the existing [operating model](docs/engineering/ENGINEERING_OPERATING_MODEL.md), [execution protocol §10](docs/engineering/ANTIGRAVITY_EXECUTION_STANDARD_AR.md), [local activation](docs/engineering/AGENT_LOCAL_ACTIVATION.md) and [local toolchain](docs/migration/owner-handoff/2026-11-01/LOCAL_TOOLCHAIN_AR.md). This is a delivery policy, not a new roadmap or authority to change hosting.

- **Local by default:** inspect and implement in an isolated owned worktree; reproduce RED, fix, run focused checks, then applicable complete Go/React/TypeScript/Playwright/RTL/security/performance/migration and real HTTP/PostgreSQL/Redis tests locally. Use local synthetic or explicitly authorized sanitized fixtures, local storage/S3-compatible test services or controlled media substitutes, deterministic provider stubs when appropriate, and local workers/queues. Never point development or CI at live Neon/Redis/R2/Render/payment/AI credentials or real learner records. Validate targets before starting or migrating; fail closed if isolation cannot be established. Mocks are not real-stack proof; record external integration tests separately.
- **One coherent remote batch:** keep intermediate commits, troubleshooting, evidence and checkpoint edits local; consolidate related verified changes and documentation into a focused, reviewable batch, then push once at a natural review boundary. Preserve independent slices, other writers' history and ownership; do not force-push or hide unresolved failures. If a remote fix is necessary, reproduce and retest locally first, then push the complete correction. No repeated push just to discover compilation/test failures, polling loops, unnecessary artifacts, or rerun of successful unchanged jobs. Remote collaboration and required reviews remain allowed.
- **CI is an independent gate, not the development environment:** run all applicable required checks on the exact candidate SHA and integration state before authorized merge; never suppress a required security, persistence, scoring, RBAC, migration, contract or E2E check, fake success, or rely on an old green SHA. Cache pinned dependencies safely; cancel superseded runs where appropriate without canceling another agent's work. Use [batch delivery contract](docs/migration/OWNER_BATCH_DELIVERY_CONTRACT_AR.md) for evidence. Report local vs CI vs hosted evidence separately.
- **Cloud only for a demonstrated need:** no preview or production deployment for intermediate commits, unrelated documentation, agent instructions, or checkpoint-only changes. Prefer local preview/build for visual checks; request hosted verification only when an actual hosting-specific behavior cannot be proven locally. Coordinate frontend/backend/schema compatibility, collect accepted slices into planned release candidates, verify applicable gates, backup/restore/rollback as needed, then publish via the authorized GitHub → Vercel/Render release process. "Direct upload" means the approved release path after review, not direct main writes, unreviewed CLI production deployments, bypassing CI, or copying local databases into production. After release use bounded read-only smoke checks and authorized functional verification; stop on mismatch.
- **Resource-governance work order:** Antigravity coordinates with Codex to inspect actual GitHub Actions path triggers/required checks and Vercel/Render auto-deploy settings. Propose and test narrow runtime vs docs-only classification, a lightweight documentation/contract check and an always-reporting required-gate strategy where needed, safe cancellation/cache, and release/preview controls. Do not treat OpenAPI, migrations, executable docs/contracts, build inputs or agent-toolchain changes as harmless Markdown automatically; conservative full checks for unknown impact. Verify a docs-only change does not initiate a costly runtime build, a runtime change does run all required gates, a mixed change is not skipped, and a skipped optional build cannot masquerade as PASS or strand branch protection. No weakening checks or blanket skip-ci flags. Account settings, CI policy changes, preview/production deployment changes, new paid services and increased limits need scoped approval under repository policy; document measured before/after usage and rollback.
- **Resource evidence:** for each delivery record local commands/results, remote push/CI run count and reason, hosted deployment count/reason, exact SHAs, blocked external verification and next action. Prefer actual quota/billing dashboards when authorized; deployment counts are not billable minutes/cost. Do not claim local execution or quota savings without evidence. Reuse approved local tools/skills, avoid always-on agents and unnecessary external calls. This rule augments the existing ALMEAA_CODEX_CONTINUATION local-first clause and does not stop G0–G7 or other owned slices.


- **Unified product continuation (mandatory on resume):** [plan03 central entry](docs/migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md) routes both [Learning Intelligence / OR G0–G7](docs/learning-intelligence/README_AR.md) and [comprehensive product development](docs/blueprint/21_UNIFIED_PRODUCT_DEVELOPMENT_AR.md), including T/Q and [Rewards RW](docs/blueprint/22_REWARDS_EXCELLENCE_REFERRALS_AR.md). On «أكمل» or «إيه اللي باقي؟», inspect the current [shared checkpoint](docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md), live PR/CI and local ownership; report both programs, distinguish merged/tested/deployed/planned/blocked, then resume the first safe owned slice under plan03. Never restart verified legacy work or duplicate engines; use selective skill loading and preserve ongoing work. Escalate genuine blockers, not routine technical sequencing.

- **Selective skill loading:** run `node scripts/engineering/skill-router.mjs --list` only if the route is unknown, then `node scripts/engineering/skill-router.mjs <task> [additional-route ...]` (for example `ui`, `bug`, or `questions graphics`). Read only applicable primary skill bodies; defer followup skills until their subtask. Never load all skill bodies or all historical logs by default. If the tool is unavailable, choose from the handbook manually. Existing mandatory rules, risk checks and actual dependency inspection still apply; no token saving justifies skipping them.

- For new or modified source use `almeaa-code-craft`: English technical identifiers/comments/test descriptions, preserve Arabic/English learner content and external contracts; no mass translation or unrelated cleanup. Begin local continuation with `node scripts/engineering/agent-toolchain.mjs resume [base-sha]` (optional SHA), then verify the relevant current plan/checkpoint and live PR ownership. Use `impact <base-sha>` before review; inspect committed and uncommitted changes and untracked work separately. These are read-only hints, not proof of scope or correctness.
- For content production read [educational content production standard](docs/engineering/CONTENT_PRODUCTION_STANDARD.md) and applicable `almeaa-bilingual-item-authoring`, `almeaa-educational-content-review`, `almeaa-educational-visual-design`, `almeaa-instructional-content-production`. Preserve bank identity, reviewed versions, pedagogy, Arabic/English rendering and existing workflow. Never publish unreviewed content or expose active answer keys.

- Load `almeaa-system-design` for material architecture/interface changes, `almeaa-test-debug-refactor` for defects/TDD/refactoring, `almeaa-security-threat-model` for new trust boundaries or dependency risks, and `almeaa-agent-context-evaluation` for agent/tool/model evaluations and context orchestration. Use the handbook routing; do not load every skill indiscriminately.

- Consult [Institutional Capability Standard](docs/engineering/INSTITUTIONAL_CAPABILITY_STANDARD.md) for educational and enterprise responsibilities beyond the engineering pillars. Route educational/assessment/psychometrics tasks to `almeaa-institutional-education` and service/cost/incident/governance tasks to `almeaa-institutional-operations` where applicable. This is a capability reference, not a second roadmap or permission to implement new product policy.

- Apply the [Engineering Operating Model](docs/engineering/ENGINEERING_OPERATING_MODEL.md): the owner supplies educational/product intent; the lead agent owns engineering analysis, implementation, verification and handoff. Make safe reversible technical decisions independently; escalate material business ambiguity, irreversible operations, new cost or external access. Resume existing plan on «أكمل». Use [local activation](docs/engineering/AGENT_LOCAL_ACTIVATION.md) for toolchain verification; never claim installation from documentation.

- For every engineering task, consult the [shared engineering handbook](docs/engineering/AGENT_ENGINEERING_HANDBOOK.md) for pillar-to-skill routing and load applicable `.agents/skills/*/SKILL.md` only. Use `almeaa-engineering-method` for design/debugging/review, `almeaa-performance-reliability` for measured performance/operations, and `almeaa-accessibility-privacy` for accessibility and protected data. Apply proportionate checks; the handbook is a supplement, not a competing plan. Verify harness discovery rather than assuming tools are installed.

- Read this file, current priority of [plan03](docs/migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md), and latest relevant [checkpoint](docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md). Inspect git status/HEAD/PRs and file ownership before edits. [Product blueprint index](docs/blueprint/00_MASTER_INDEX_AR.md) routes product work; [learning index](docs/learning-intelligence/README_AR.md) routes intelligence/OR work.
- Progressive disclosure: read indexes and applicable sections only; never routinely load full history, all skills, all pillars or every source file. Mandatory constraints still apply. Default one writer; four logical roles (Main, Backend/DB, Frontend/RTL, Reviewer/QA), delegated only when useful. FAST/STANDARD/DEEP by risk; lowest sufficient supported reasoning/model, no unsupported auto-switch claims.
- Targeted searches/tests and concise successful log summaries; retain sanitized evidence. Run required full gates before merge; no skipping security, authorization, persistence or scoring checks. Compact or start a fresh session at a natural boundary. No competing plans or skills; [execution protocol](docs/engineering/ANTIGRAVITY_EXECUTION_STANDARD_AR.md) details the procedure.
- One student account, B2C/B2B scope, independent Skills Center, existing dashboards and Legacy contract remain intact. New capabilities additive under approved priorities; see blueprint and learning index. Design does not prove implementation.
- No direct main writes, secrets in chat/repo/logs, cloud/production changes or unapproved merge. Verify real branch protection, not just instructions. Stop at real risk/ownership/authorization blockers; report precise checkpoint. No unattended work claims.

## Learning Intelligence — permanent reference for agents

When working on mastery, evidence, goal readiness, adaptive learning, study planning, learning analytics, interventions, test assembly or Operations Research, **read [the Learning Intelligence reference index](docs/learning-intelligence/README_AR.md)** and only the applicable specification sections before writing code. The index contains the owner's cross-role product/UX map, mathematical models, agent start prompt and G0/G1 work order. These documents are **subordinate to the single migration execution plan** and the latest checkpoint; they neither create a parallel roadmap nor prove implementation. Check live GitHub state and other agents' file ownership first.

> [!IMPORTANT]
> **بروتوكول التنفيذ الدائم متعدد الوكلاء (إلزامي لجميع الوكلاء)**:
> يجب على كل وكيل (Antigravity، Codex، DeepSeek، أو أي وكيل آخر) تطبيق القواعد الأساسية أدناه وقراءة أقسام المهمة من وثيقة: `docs/engineering/ANTIGRAVITY_EXECUTION_STANDARD_AR.md` قبل البدء في أي مهمة برمجية أو حوكمية.
> لا يُعتبر أي عمل منجزاً إلا بسلسلة أدلة متصلة: العقد الأصلي → الشاشة والـ UI → حمولة الـ HTTP الدقيقة → محلل Go وتطبيقه والصلاحيات → PostgreSQL/قاعدة البيانات → الأثر الدائم بعد التحديث → السيناريوهات السلبية → لقطات الشاشة عبر 390/820/1440 RTL → فحص CI على الـ SHA الدقيق.
> كما يجب الالتزام بـ `docs/ALMEAA_ENGINEERING_PILLARS_MASTER.md` لكافة متطلبات الأداء والأمان والمحاور الهندسية الشاملة (الأداء، الأمان، المراقبة، تجربة المستخدم، البيداغوجيا، الامتثال، قابلية الصيانة، وجودة الإثبات والتسليم).

## عندما يطلب المالك مراعاة الخطة والمحاور والمهارات

عبارة «نفّذ المطلوب مع مراعاة الخطة والمحاور الهندسية واستخدم المهارات» تعني تطبيق الخطوات التالية على المهمة الحالية. يظل المطلوب من المالك هو الذي يحدد نطاق العمل. تعليمات المستودع نفسها تسري على كل مهمة تدخل في نطاقها حتى لو اختصر المالك عبارته.

1. **الخطة والحالة.** اقرأ آخر مدخل مؤرخ في [خطة التنفيذ الوحيدة](docs/migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md)، ثم [نقطة الاستئناف](docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md) وسجل الفجوات والأدلة المرتبطين بها. طابق الحالة مع الفرع المحلي وGitHub وحدد الإجراء المطلوب ومعيار قبوله وملكية الملفات.
2. **المحاور.** راجع [المحاور A–H](docs/ALMEAA_ENGINEERING_PILLARS_MASTER.md) وحدد ما يمسه التغيير من أداء، أمان، تشغيل ومراقبة، تجربة مستخدم، تعلم، امتثال، صيانة وعقود API، وجودة إثبات وتسليم. حوّل كل محور مؤثر إلى تحقق محدد داخل الدفعة.
3. **المهارات.** استخدم [خريطة المهارات في بروتوكول التنفيذ](docs/engineering/ANTIGRAVITY_EXECUTION_STANDARD_AR.md#3-تقسيم-الوكلاء-المختصين--منسق-واحد-وكاتب-واحد-لكل-نطاق). افتح `.agents/skills/<skill>/SKILL.md` لكل مهارة تنطبق، وطبّق خطواتها. مثال تعديل زر حفظ بالعربية: طابق الأصل وRTL في الواجهة، راجع عقد API والصلاحيات، ثم أثبت الحفظ بعد إعادة القراءة. أضف مهارة قواعد البيانات عند تغيير التخزين أو اختبار سلامته.
4. **دليل التسليم.** عند الإنهاء اذكر المحاور المؤثرة، المهارات التي طُبّقت وأثرها، نتيجة الفحوص ورابط الدليل أو SHA، وما بقي والخطوة التالية. راجع [عقد تسليم الدفعات](docs/migration/OWNER_BATCH_DELIVERY_CONTRACT_AR.md) لمعيار الإغلاق.

Apply `docs/migration/OWNER_BATCH_DELIVERY_CONTRACT_AR.md` on every direct or scheduled run; load applicable acceptance sections, not historical logs. A scheduler status/trigger is not a delivered batch or proof of worker liveness. Complete the declared functional slice with evidence, or preserve a precise blocked checkpoint without claiming completion. Full header parity remains PARTIAL/NOT PROVEN until original navigation, role/scope, routes, interactions and paired screenshots pass; identity/hero evidence alone cannot close it.

Read the current-priority section in plan03 and latest relevant checkpoint. For pedagogical policies consult the applicable sections of `docs/superpowers/specs/2026-10-28-platform-pedagogical-policy-design.md` and `docs/migration/17_PLATFORM_POLICY_EXECUTION_CHECKPOINT_AR.md`. For parity inspect the latest relevant Legacy contract/code in `nasef6464/almeaacodax/main`, including applicable source rules; never assume historical snapshots are current.

Treat `nasef6464/almeaago` as the only implementation repository. Preserve existing Go/PostgreSQL modules and React/Vite UI. Work in focused branches and PRs, with tests first and exact-head GitHub CI before merging. Never bypass main protection, silently change auth/RBAC/scoring/payments, write legacy or production data, or cut over MongoDB without a separate verified backup/reconciliation/restore plan.

Deliver actor → screen/action → HTTP → Go domain/application → PostgreSQL/other services trace and label every comparison VERIFIED, PARTIAL, UNKNOWN, or BLOCKED. A route-name match or green unit test is not functional/visual parity. Keep B2C and B2B, subject/path-scoped mastery, school membership vs teaching assignment vs assessment audience vs entitlement, and the unified assessment lifecycle. Validate desktop/tablet/mobile RTL with actual browser evidence; no visual certification without screenshots. Read `docs/migration/19_API_MOUNTS_AND_ASSESSMENT_OWNERSHIP_AR.md` for school assessment ownership work.

At the end of each safe slice: record exact source/target SHAs, tests, CI links, limitations and next action. Do not claim production readiness from isolated tests.

## Binding owner correction — whole-platform UI restoration (2026-10-28)

ALMEAA V2 = original ALMEAA UI/UX/workflows + new backend. Latest approved
`almeaacodax/main` is the binding visual, interaction and functional contract
for EVERY role and page. No silent redesign, new grouping, moved actions,
omitted tabs, generic replacement tables or changed learning workflow.
Reuse source presentation components where possible; adapt APIs to them.
Never write the source repository or production data.

Execution order: comprehensive screen/action/state/role/relation inventory;
paired same-role/data/viewport screenshots; focused complete correction slices.
P0: public site → original admin path/subject workspace with learner visibility →
student/learning/course/player/assessment/results/review → remaining admin. P1: all remaining roles, school, commerce,
settings and operations. Priority is not permission to omit original functions.
Record PARTIAL/MISSING/BLOCKED/UNKNOWN until evidence proves each contract.
Route counts, a build, mocked E2E or green CI alone cannot establish parity.
Acceptance includes all controls, back navigation, retained scope, persistence
on reload, relationships, RBAC, real Go/PostgreSQL integration, responsive RTL
and loading/empty/error/dialog states. Target 100%; never claim it without
paired runtime evidence. Keep completed backend work; no wholesale rebuild.

## Plan reconciliation and path/subject priority (owner report, 2026-10-28)
`docs/migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md` is the only active Go execution plan. Read its reconciliation section and the matrix in26 before new work. Slice specs/plans are subordinate. Preserve public fixes#150/#151 and the current font slice before starting another branch. Complete public dynamic settings/header gaps, then restore original path-card→path-workspace→subject-card→subject-workspace as one usable flow with real learner visibility. Reuse current Go domains. Do not import Legacy0–9 closure statuses, merge stale PRs wholesale, or allow two implementation writers on one branch. Explicit Topic/skill links and no-autostart video/training policy remain binding.

## Independent engineering handoff accepted — 2026-10-28
Read `docs/migration/reviews/ALMEAA_GO_INDEPENDENT_ENGINEERING_HANDOFF_AR_2026-10-28.md`
as an independent review subordinate to plan03, not a second roadmap. Its PR/head
snapshot is historical: #152 is merged at98d5cd519455e0775cf6b868f7c6e388ef4ef739.
Before implementation recover current HEAD/PR/local changes; retain verified work.
Use a Modular Monolith with explicit domain ownership and Vertical Capability
Slices across every consuming role. Do not duplicate assessment/scoring/mastery
or permission decisions in adapters, UI or another module. Infrastructure in
`internal/platform` remains cross-cutting; content presentation stays in content.
Track each screen/control/state through HTTP→service→storage→consumer with
source/head/evidence and UNKNOWN/PARTIAL/BLOCKED until actually proved. See the
current-action register and acceptance checklist in26. MERGED/TESTED is scoped
evidence, never a whole-platform parity certificate. Keep report findings from
code distinct from browser reproductions; preserve source failure/false/empty
semantics and explicit Topic scope. No production writes, deployment or cutover.

## Evidence and handoff

Start with the latest dated resume entry in the active plan and checkpoint. Establish actual branch ownership from the checkout and GitHub before editing. For changed journeys, compare the UI request, OpenAPI, Go routing and DTOs, and storage; distinguish mocked, local real-stack, and exact-head CI evidence. Use the affected ALMEAA skills under `.agents/skills`. Preserve the last reproducible checkpoint across sessions.

## ALMEAA_CODEX_CONTINUATION

Codex owns local engineering execution for the approved Legacy-to-Go migration.
The owner's "أكمل" means resume the current evidenced slice, not restart discovery.
Keep all existing rules above. Start with
`docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md`, then the active item in
`gap-register.json` and its `verification.json` evidence. Check Git status, branch,
exact local/remote heads and current PRs before writing; preserve other writers'
changes. `docs/migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md` remains the sole plan.
Read `PRODUCT_LOGIC_CONTRACT_AR.md` and `CAPABILITY_CONTRACT_TEMPLATE_AR.md` in the
same handoff directory for the affected capability only; read `LOCAL_TOOLCHAIN_AR.md`
for reproducible local checks and available tools. One writer per owned file;
use independent reviewers only when useful, not an always-running agent team.
Test locally first, batch related verified changes before push, and inspect
automatic CI/preview triggers without disabling protection. No production data,
cloud settings or deployment actions are authorized by this continuation rule.
Before stopping, update the existing checkpoint with exact code SHA/PR, changed
files, PASS/FAIL/SKIPPED, visual evidence limits, blockers, merge state, the next
action and its first local command. Do not claim unattended continuation unless
a separately authorized scheduler actually exists.

## توثيق المكتبات وأدوات الوكلاء

- حدّد إصدار المكتبة المستخدم من `go.mod` أو `apps/web/package.json` وملف القفل قبل الرجوع للتوثيق أو تغيير الاستدعاءات. استخدم Context7 المتاح لاستعلام توثيق المكتبات العامة بالإصدار المطلوب. إذا غاب الموصل أو الإصدار، ارجع إلى توثيق الناشر أو وسم الإصدار الرسمي، وأثبت السلوك بفحص العمل الحالي.
- استعلم باسم المكتبة وإصدارها والسؤال التقني فقط. أبقِ بيانات الطلاب والأسرار ومحتوى المشروع الداخلي خارج طلبات الخدمات الخارجية وسجلات التسليم. تبقى إعدادات الأدوات ومصادقتها ضمن حساب المستخدم. راجع [تثبيت Context7](https://context7.com/docs/installation) و[قواعد Antigravity](https://antigravity.google/docs/rules/).

## Project memory — ذاكرة المشروع

- **قرارات ثابتة.** `almeaago` هو مستودع التنفيذ، و`almeaacodax/main` مرجع السلوك. المعمارية Go وPostgreSQL بوحدات نطاق واضحة، وReact/Vite للواجهة. ذكاء التعلم وبحوث العمليات يتبعان خطة التنفيذ ونقطة الاستئناف.
- **حالة التنفيذ:** [CHECKPOINT_AR.md](docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md) is the operational handoff; gap-register.json and verification.json carry granular evidence. Live GitHub/checkout determines PR/CI state. CURRENT_STATE is historical/summary, not a competing queue.
- **تشغيل محلي.** اضبط في بيئة الطرفية `DATABASE_URL` لقاعدة PostgreSQL محلية معزولة، و`REDIS_URL` لخدمة Redis محلية، و`CLASSROOM_PIN_SECRET` بقيمة اختبار خاصة بجهازك. راجع أسماء المتغيرات في [قالب البيئة](.env.example). من الجذر شغّل `go run ./cmd/migrate up` ثم `go run ./cmd/api`. من `apps/web` شغّل `npm ci` عند غياب التبعيات ثم `npm run dev`. إعداد البيئة المحلية في [دليل الأدوات](docs/migration/owner-handoff/2026-11-01/LOCAL_TOOLCHAIN_AR.md).
- **الفحوص.** من الجذر `go test ./...`، وللفحص المحلي المجمع `make check` إذا كان Make متاحًا. لجرد المطابقة شغّل `node scripts/parity/run-ci-checks.mjs` من الجذر عند انطباقه وأثبت رحلة المتصفح بصورة مستقلة. من `apps/web` استخدم `npm run typecheck` و`npm run build` و`npm run e2e -- <test-file>` لاختبار الشاشة المتأثرة. اتبع دليل الأدوات ونقطة الاستئناف لتجهيز اختبارات Go/PostgreSQL الحية.

- **ضوابط الهندسة.** اقرأ [ENGINEERING_GUARDRAILS.md](docs/ENGINEERING_GUARDRAILS.md) قبل أي تغيير في الباك إند أو قاعدة البيانات أو مسارات الاختبارات. قائمتها إلزامية لكل Pull Request.
