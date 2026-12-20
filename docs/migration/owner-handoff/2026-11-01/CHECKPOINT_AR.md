# نقطة استئناف — ALMEAA Go (النشطة)

> السجل التاريخي الكامل من 1 نوفمبر حتى 5 ديسمبر 2026 (312,230 بايت) محفوظ حرفيًا في [`docs/archive/checkpoints/CHECKPOINT_2026-11-01_TO_2026-12-05_AR.md`](../../../archive/checkpoints/CHECKPOINT_2026-11-01_TO_2026-12-05_AR.md). يُحدَّث هذا الملف بترتيب زمني عكسي (الأحدث أولًا في الأعلى) حتى يعرض `node scripts/engineering/agent-toolchain.mjs resume` آخر حالة فعلية دائمًا.

## 20 ديسمبر 2026 — إغلاق حوكمة التوثيق والتخطيط والقياس (أساس `main`: `be2a1600`)

- **المرجع الفعلي المفحوص (`origin/main`):** `be2a1600749a4f4920db54054f5be097019f9434` (بعد دمج `#576` `a7f7fb3f` و`#577` `567ad8d5` و`#578` `73190403` و`#579` `049f0da9` و`#580` `ec0b9c23` و`#581` `4e917f51` و`#583` `04ffefe8` و`#584` `1b281467` و`#585` `4473743f` و`#586` `24c41d4c` و`#587` `be2a1600`؛ وإغلاق `#571` غير مدمج لأن `#579` حلّ محله).
- **الأرقام المشتقة فعليًا من المستودع عند `be2a1600`:**
  - **الترحيلات (`migrations/`):** **88 زوجًا** (`176` ملفًا؛ أعلى رقم: `000091_lesson_progress_course_student_index`؛ أرقام غير مستخدمة: `000069`, `000071`, `000074`).
  - **عقد API (`api/openapi/openapi.yaml`):** **270 مسارًا** و**325 عملية HTTP** موثقة (تُتحقق من الفجوات مقابل الموجه عبر `api/openapi/coverage-gaps.txt`).
  - **حارس المعمارية (`architecture-baseline.json`):** `directFetchAllowlist: 0` و`oversizedAllowlist: 0` (أُغلقت كافة الاستثناءات الـ 28 في `#587`).
  - **الحوكمة وCI:** **24** workflow في `.github/workflows/`، و**28/28** مهارة معيارية في `.agents/skills/almeaa-*`، وقاعدة الحماية على `main` تشترط `engineering-contracts` و`overlap`.
- **الـ PRs المفتوحة المتوازية (لم تُلمس؛ ملكية معزولة):**
  - `#582` (`feat/pr1-unified-question-display-and-ai-context` — `PR-1` عرض الأسئلة الموحّد و`aiContext`).
  - 10 PRs Dependabot (`#494`–`#506`).
- **حالة الحوكمة مقابل المنتج (لا خلط بين المستويين):**
  - **إغلاق الحوكمة (`docs/governance-institutional-closure`):** إعادة ترتيب `CHECKPOINT_AR.md` وأرشفة السجل الأقدم (`312,230` بايت، `0` روابط مكسورة)، تحديث `Plan03` و`gap-register.json` و`verification.json`، إصلاح التناقضات (`README.md`, `TEST_INFRA.md`, `TEST_READY.md`, `AGENT_ENGINEERING_HANDBOOK.md`, `ANTIGRAVITY_EXECUTION_STANDARD_AR.md`, `ALMEAA_ENGINEERING_PILLARS_MASTER.md`, `PROJECT_MAP.md`, `ARCHITECTURE_GUARDRAILS.md`, 6 مهارات في `.agents/skills/` بما فيها تصحيح `topic_skill_links` و`Local Preferred / Isolated CI Fallback`)، إصلاح روابط `file:///` والروابط النسبية المكسورة، توسيع `pr-overlap-audit.mjs` لتغطية الملكية، وإضافة `docs-check` و`ledgers` و`budget` و`maturity` في `scripts/engineering/docs-governance.mjs` و`agent-toolchain.mjs` وتشغيلها داخل `.github/workflows/docs-engineering-ci.yml`.
  - **المنتج والإطلاق (`PARTIAL` / `UNVERIFIED`):** لم يتم النشر الإنتاجي أو بروفة استعادة/مصالحة MongoDB أو التكافؤ البصري الكامل لجميع الأدوار أو إغلاق فجوات OpenAPI المتبقية أو `PR-1..PR-6` لمنظومة الأسئلة المكتوبة.
- **الفحوص الأساسية للحوكمة:**
  - `node --test scripts/engineering/*.test.mjs scripts/parity/pr-overlap-audit.test.mjs scripts/parity/pr-gate-readiness.test.mjs`
  - `node scripts/engineering/agent-toolchain.mjs doctor | resume | docs-check | ledgers | budget | maturity`
  - `node scripts/engineering/skill-router.mjs --check --budget`
  - `node scripts/engineering/architecture-guard.mjs --metrics`
- **الخطوة التالية:** مراجعة ودمج `#582` بعد تسوية تعارض `architecture-baseline.json` (إبقاؤه فارغًا كما في `#587`), ثم متابعة `PR-2..PR-6` لمنظومة الأسئلة المكتوبة والنشر المجمّع المصرّح به فقط. أول أمر متابعة: `node scripts/engineering/agent-toolchain.mjs maturity`.

## 20 ديسمبر 2026 — Architecture & System Design (PR #587 — مدمج `be2a1600`)

- بعد المراجعة المحلية أصبح [سجل فجوات OpenAPI](../../../../api/openapi/coverage-gaps.txt) يحفظ الطريقة والمسار لكل عملية غير موثقة. يفشل اختبار الربط لأي فجوة جديدة أو سطر لم يعد مطلوبًا، ويمنع Backend CI توسيع السجل مقابل فرع الأساس.
- دُمج [PR #587](https://github.com/nasef6464/almeaago/pull/587) على `main` (`be2a1600`) بعد `#583`–`#586`.
- **A/C/G/H:** 18 وحدة، `58 → 56` علاقة، مجموعتان دائريتان أصبحتا صفرًا. استثناءات الحجم `28 → 0` بعد فصل مسؤوليات الواجهة. `2751` دالة و`298` واجهة، `221` دالة معقدة و`72` طويلة و`11` واجهة كبيرة، و`8` مجموعات تشابه للتقييم أثناء التطوير.
- **B/F:** توحيد سياسة كلمة المرور واستخراج ترويسة CSRF، واستبدال توثيق قرار ولي الأمر غير المركّب بعقدَي الموافقة والرفض. العمليات المتبقية تُستخرج بالأمر `go test ./cmd/api -run '^TestMountedOpenAPI$' -count=1 -v`.
- **التداخل المفتوح:** تنسيق دمج `#582` في `ReviewLibraryPage` و`QuestionAuthoringPanel` و`learning/domain/learning.go` مع إبقاء `architecture-baseline.json` فارغًا.

## 19 ديسمبر 2026 — إقفال المحور الهندسي (PR #564–#570؛ ليس إقفال المنتج)

- **الأساس وقتها:** `main` = `1649af858a240ab12e227391e5e12eb3b52acc52` بعد دمج `#567` و`#568` (`f41b0f04`) ثم `#569` ثم `#564` (المتضمن منطق سنة `#490`). المرجع التفصيلي: [`SOLID_FULL_AUDIT_2026-12-18_AR.md`](../../../engineering/SOLID_FULL_AUDIT_2026-12-18_AR.md).
- **ما أُغلق هندسيًا:** 554 ملف Go إنتاجي داخل `internal/` و`0` فوق 700 سطر، `golangci-lint` = 0 issues، إزالة `59` استخدامًا لـ `any` في الواجهة وتفعيل قاعدة ESLint `error`، تفكيك `OriginalHeader` (`852 -> 354`), `allowlist 36 -> 33 -> 30 -> 29` (ثم `28` ثم `0` في `#587`), `entry gzip 129,936 / total 355,816 / CSS 43,611` قبل `#574` و`#575`, `175/175` وحدة بعد `#564`, `23/23` ملف parity (`115` اختبارًا), `guard 15/15`, و`32/32` E2E لبنك الأسئلة (`65` تحذير ESLint قائمًا).
- **هجرة `000091`:** `PASS` محليًا على قاعدة اختبار مؤقتة (`127.0.0.1:55498`: up → down → up، `88` migration) مع إثبات وجود وحذف وإعادة الفهرس `lesson_progress_course_student_idx`.

## 17 ديسمبر 2026 — أداة تحديث الأسئلة المكتوبة (PR #485)

- دُمج `#485` (`56b63ec6`) على `main` وأتاح للمسؤول فقط إضافة إصدار جديد لسؤال معتمد (`approved -> pending_review` ذريًا مع `audit`) ولوحة JSON/صور حتى 100 سؤال مع فحص dry-run بلا كتابة وتخطي المحدث أصلًا ببصمتي ملف الرسم والأصل (`already=2`) وتنفيذ تسلسلي يقف عند أول فشل.
- تحقق محلي وقتها: `go vet ./...`, `go test ./...`, وحدة واجهة `65/65`, `typecheck/build`, `question-bank-admin.spec.ts` (`30/30` ثم المستهدف `4/4`), تكامل PostgreSQL ورحلة حقيقية محلية عند `390/820/1440`.
