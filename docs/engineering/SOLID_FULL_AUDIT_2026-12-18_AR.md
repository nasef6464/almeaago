# ALMEAA — Full SOLID Compliance Audit & Refactoring (2026-12-18)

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
