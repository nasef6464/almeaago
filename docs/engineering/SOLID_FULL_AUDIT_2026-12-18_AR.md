# ALMEAA — Full SOLID Compliance Audit & Refactoring (2026-12-18)

> **تحديث الإقفال الرسمي — 2026-12-19:** الأقسام التاريخية بالأسفل محفوظة كسجل لجرد 2026-12-18، وأرقامها ليست الحالة النهائية؛ المرجع هو ملخص الإقفال أدناه.
>
> **أساس الإقفال:** `main` بعد دمج #567 ثم #568 = `f41b0f04724802224c58f3800cd5336e8ed14250`؛ فرع الإقفال `chore/frontend-final-closure-header-types-audit`.

## ملخص الإقفال الرسمي (2026-12-19)

### الباك إند
- **0 ملف Go إنتاجي فوق 700 سطر** داخل `internal/` (554 ملفًا)؛ الأكبر `internal/communication/repository/postgres/repository.go` = **680** سطرًا (ثم identity handler 673 وAI handler 653).
- `golangci-lint run ./cmd/... ./internal/...` → **0 issues**؛ `go test ./...` و`go vet ./...` أخضرا عند إغلاق B1 (#566)، ولم يتغير `internal/` بعده.
- **التزامن:** StartLive/StartPlacement يستخدمان `lockStudentStart` قبل فحص `start_key` ثم `FOR SHARE` على الهدف؛ realtime يستخدم `FOR SHARE` في UpsertAnswer/VotePoll/RaiseHand/SaveWhiteboard مع إبقاء `FOR UPDATE` في كل عمليات المعلم المغيّرة للحالة. اختبارات التزامن تثبت نجاح القرّاء تحت القفل المشترك ورفض عمليات المعلم بـ`55P03`، مع تغطية 40 طالبًا.
- **N+1:** تجميع `classroom_questions` و`assessment_assignment_users/classes` عبر `unnest`؛ تجميع أهداف ListAssignments ونطاق المستخدمين وvalidateRefs؛ إغلاق rows مبكرًا وتحويل UUID إلى `::uuid`/`::uuid[]` بدل `column::text`.
- **الفهارس/الـpool:** هجرة `000091_lesson_progress_course_student_index` (فهرس جزئي course_id/student_id)؛ `idle_in_transaction_session_timeout=15000ms`؛ `X-Request-Id`؛ مهلة كتابة 65s لـgenerateAssessment فقط.
- **PublicCatalog:** إزالة N+1 (7 منتجات: 6 استعلامات مقابل 50؛ 13 منتجًا: 6 مقابل 80؛ السكوپ: 5 مقابل 46؛ unfiltered: 5 مقابل 74)، وكاش Redis 90s مع fallback وإبطال generation عند المنتجات/التصنيفات/الدورات.

### الواجهة والحارس
- **fileSizeRatchet:** سقف 500 لواجهة web غير الاختبارية و700 لملفات Go الداخلية؛ `oversizedAllowlist` **36 → 33 (#562) → 30 (B2a) → 29** بعد إزالة `OriginalHeader.tsx`؛ **0 violations / 0 warnings**، و**0** ملف Go داخلي فوق 700.
- **explicit any:** **59 موضعًا في 23 ملفًا بعد #567/#568 → 0**؛ فُعّلت قاعدة `@typescript-eslint/no-explicit-any: "error"` لملفات المصدر غير الاختبارية. `npm run lint` → **0 errors** (65 تحذيرًا قديمًا).
- **OriginalHeader:** 852 → **354** سطرًا؛ فُصلت DesktopNavMenu (254)، MobileMenu (199)، UserMenu (165)، icons (15)، types (14)، مع تطابق SSR/header parity 43/43 وسلوك ResizeObserver. لتفادي تجاوز budget الحزمة فُصل HeaderAuthModal إلى chunk يُحمّل عند فتح نافذة الدخول.
- **B2a:** `useClassroomTeacherSession` 723 → **274**؛ `content-client` 870 → **82**؛ `learning-client` 814 → **78** (export parity 58/58)؛ كاش/dedupe taxonomy 45s وإبطال عبر `almeaa:taxonomy-updated`، timeout افتراضي 15s لـapiFetch مع استثناءات الطلبات الطويلة.
- **WebSocket:** توجيه دقيق حسب event.type على 280ms coalesce + in-flight guard؛ **40 response.updated → 1 aggregate + 1 presentation**؛ backoff أُسّي 1s→15s مع jitter؛ abort عند التفكيك؛ 19/19 اختبار realtime.
- **الحزمة الأولية:** `index.js` من 1,019.23KB/gzip 288.38 قبل batch C إلى 516.49KB/gzip 133.88 بعد #565، ثم **501,416B / gzip 129,938** بعد الإقفال؛ الإجمالي **355,818 gzip** (entry 129,938 / CSS 43,611) مقابل budget 300,000/360,000/45,000 → **PASS**.

### التحقق المحلي النهائي
- `npm run typecheck` PASS؛ `npm run lint` PASS (0 errors)؛ `npm test` **171/171 PASS**؛ `npm run build` PASS مع استعادة `public/sitemap.xml`؛ `bundle-budget` PASS.
- **كامل `scripts/parity/*.test.mjs`: 23/23 ملفًا PASS** (تشمل header-notifications وheader-rendering وheader-search وheader-brand). `node scripts/engineering/architecture-guard.mjs` PASS واختباراته **15/15 PASS**.
- E2E موجّه: `auth-single-dialog.spec.ts` 6/6، `header-breakpoint-parity.spec.ts` 5/5.
- لا تغيير على `internal/` أو `migrations/` في PR الإقفال؛ لا Merge ولا Deploy.

## النطاق والمنهجية
- الأساس: `main` عند `8544553f5ab68df9c133be020cfff442cd634066`؛ PR 14A.2 مفتوح للمراجعة على فرع `refactor/14a2-taxonomy-workspaces-20261218`، وشريحة 13D الحالية على فرع `refactor/13d-rewards-repository-split-20261218`.
- المدى: 494 ملف Go إنتاجي (88,434 سطرًا) + 427 ملف TS/TSX إنتاجي (99,632 سطرًا)، بدون اختبارات وملفات `.d.ts`.
- الفحص: TypeScript AST، Go AST، فحص اتجاه الاعتماد بين الطبقات، فحص `fetch` المباشر، مراجعة يدوية لأكبر الملفات والدوال. **ليس شهادة سلوكية كاملة**: LSP لا يمكن إثباته بمسح ساكن وحده.

## الحكم التنفيذي
- **DIP / حدود الطبقات: جيد.** 0 مخالفة اتجاه: domain لا يعتمد على application/repository/transport؛ application لا يعتمد على repository/transport؛ repository لا يعتمد على transport. 0 `fetch` مباشر خارج `api/` و`services/`.
- **SRP: فجوة رئيسية.** 21 ملف TS/TSX ≥1000 سطر، و9 ملفات Go ≥700 سطر (قبل تقسيم rewards)، و191 دالة Go ≥70 سطرًا، و161 دالة TS/TSX ≥120 سطرًا.
- **ISP: فجوة متوسطة.** 14 واجهة Go تحمل 8+ دوال؛ أكبر مثال `AttemptRepository` (11). يلزم فحص مستهلكي كل واجهة قبل التقسيم.
- **OCP: جزئي.** توجد تجميعات وتكوين جيد (تبويبات، ports، ملفات feature)، لكن التفرعات الشرطية في الصفحات الضخمة ستظل تتطلب تعديل الملف عند إضافة حالة.
- **LSP: لا يوجد دليل مخالفة من الفحص الساكن.** لم يتم إثبات عقد الاستبدال ديناميكيًا؛ يحتاج اختبارات مخصصة لكل بديل.
- **التصنيف العام: PARTIAL — بنية الطبقات سليمة، لكن الحجم والمسؤوليات داخل الملفات/الدوال هي المخالفة الأولى.**

## أكبر ملفات TS/TSX (أساس main قبل 14A.2)
| الملف | الأسطر |
| --- | ---: |
| `features/organizations/pages/SchoolsAdminPage.tsx` | 2497 |
| `features/organizations/pages/PlatformTrainerDashboardPage.tsx` | 2197 |
| `features/organizations/components/SupervisorTestsManager.tsx` | 2055 |
| `features/taxonomy/pages/TaxonomyAdminPage.tsx` | 2010 (→23 في PR #518) |
| `features/assessment/components/AssessmentEditorPanel.tsx` | 1942 |
| `features/organizations/pages/TeacherWorkspacePage.tsx` | 1823 |
| `features/content/pages/ContentAdminPage.tsx` | 1592 |
| `features/content/components/CourseEditorPanel.tsx` | 1509 |
| `features/public/header/OriginalHeader.tsx` | 1430 |
| `features/public/pages/SchoolsPitchPage.tsx` | 1397 |
| `features/learning/pages/LearningSpacePage.tsx` | 1384 |

## أكبر دوال Go (AST، دون تعليقات؛ يوم الفحص)
| الدالة | الملف | الأسطر |
| --- | --- | ---: |
| `createDirectorAssessmentTx` | `organizations/repository/postgres/director_assessments_create.go` | 417 |
| `main` | `cmd/api/main.go` | 360 |
| `SingleShotSubmit` | `assessment/repository/postgres/single_shot.go` | 314 |
| `main` | `cmd/seed/main.go` | 298 |
| `executeCopilotTool` | `ai/application/copilot_tools.go` | 297 |
| `RecordEventGrant` | `rewards/repository/postgres/grants.go` | 294 |
| `buildReportTx` | `realtime/repository/postgres/report.go` | 290 |
| `CreateSelfQuizSnapshot` | `assessment/repository/postgres/self_quiz_snapshot.go` | 263 |
| `ReadLearningEvidence` | `learning/repository/postgres/evidence_report.go` | 259 |
| `GetResultDetail` | `assessment/repository/postgres/result_review_repository.go` | 247 |
| `ApplyAssessmentEvidence` | `learning/repository/postgres/repository.go` | 245 |
| `SyncTx` | `organizations/repository/postgres/admin_scope.go` | 238 |

## واجهات Go العريضة (≥8 دوال)
`AttemptRepository` (11)، `organizations.Repository` (10)، `taxonomy.Repository` (10)، `realtime.Repository` (10)، `realtime.SessionStore` (10)، `commerce.PaymentRequestStore` (9)، `commerce.Repository` (9)، `learning.Repository` (9)، `assessment.SessionRepository` (8)، `operations.Repository` (8)، `content.Repository` (8)، `assessment.Repository` (8)، `rewards.LedgerStore` (8)، `assessment.PlacementRepository` (8).

## الجرد حسب مبدأ SOLID
| المبدأ | الحالة | الدليل / أول إجراء |
| --- | --- | --- |
| SRP | GAP | 21 صفحة/وحدة TS كبيرة و191 دالة Go كبيرة. ابدأ بالصفحات الأربع >1900 سطرًا، ثم الدوال >230 سطرًا. |
| OCP | PARTIAL | مسارات extension موجودة، لكن الصفحات الضخمة لا تزال شروطًا متشابكة. استخدم مكوّنات/تعريفات تبويب كما في 14A.2. |
| LSP | UNPROVEN | لا دليل ساكن؛ يحتاج اختبارات عقد لكل port/تنفيذ بديل. |
| ISP | GAP | 14 واجهة ≥8 دوال. قسّم فقط بعد إثبات أن المستهلكين يستخدمون مجموعات فرعية منفصلة. |
| DIP | GOOD (static) | 0 مخالفة اتجاه بين الطبقات و0 `fetch` مباشر خارج عميل API. |

## ما نُفّذ الآن — 13D: تقسيم rewards repository
- قبل: `internal/rewards/repository/postgres/repository.go` = **1433 سطرًا**.
- بعد: 8 ملفات مسؤولية: `repository.go` 39، `idempotency.go` 123، `accounts.go` 182، `campaigns.go` 154، `grants.go` 308، `redemptions.go` 350، `adjustments.go` 296، `achievements.go` 53 (أكبر ملف 350).
- لا تغيير استعلامات/عقود/سلوك؛ `go test ./internal/rewards/...` PASS، `go test ./...` PASS، `go vet ./internal/rewards/...` PASS.
- الشريحة على الفرع `refactor/13d-rewards-repository-split-20261218`، commit الكود `f18abd13af96065499072f1a18b547d5843b987e`؛ للمراجعة فقط، لم يُدمج.

## ما أُنجز في 14A.2 (للمراجعة في PR #518)
- `TaxonomyAdminPage` 2009→23 سطرًا؛ workspace→path/subject → 12 تبويبًا، `TaxonomyModals`، context داخلي، shared components وlabels.
- typecheck PASS، 74/74 unit، 17/17 parity، build PASS؛ E2E: 57/59 في تشغيل مجمّع متوازٍ + إعادة تشغيل الملفين الفاشلين بالتوقيت PASS 11/11 و24/24. لم يُدمج/ينشر.

## أولويات الـRefactoring التالية
1. **14A.3** — `SchoolsAdminPage` (2497) ثم `PlatformTrainerDashboardPage` (2197) ثم `SupervisorTestsManager` (2055). شريحة واحدة لكل PR، Test-first/التحقق من E2E.
2. **13D.2** — تفكيك `createDirectorAssessmentTx` (417) و`SingleShotSubmit` (314) و`executeCopilotTool` (297) و`RecordEventGrant` (294) إلى خطوات/دوال صغيرة محمية بالاختبارات.
3. **ISP** — مراجعة `AttemptRepository` (11) وغيرها؛ تقسيم حسب استهلاك فعلي مثبت.
4. **الجودة** — 109 رموز `any` في TS (أعلاها `CourseView.tsx` 11)؛ مراجعة تدريجية دون كسر العقود.
5. **14A.2 follow-up** — تقسيم Context إلى شرائح إذا استمرت الحالة في النمو (مؤجل عن قصد).

## ما لم يُنفَّذ / حدود
- لم تُفكك كل الدوال الكبيرة أو كل الواجهات؛ هذا جرد كامل + أول شريحتين تنفيذيتين (14A.2 و13D).
- لا تغيير API أو DB أو صلاحيات أو سلوك. لا Merge ولا Deploy ولا تعديل بيانات إنتاج.
- فحص `any` عدّ نصي تقريبي (يشمل التعليقات والنصوص)؛ ليس حكمًا دقيقًا على أنواع TS.
