# 34 — المخططات الإنشائية للشبكات والبيانات والأمان وأوامر التنفيذ

**مخطط تطوير مبنى قائم — 5 ديسمبر 2026، INTENDED/TARGET.** تابع [Plan03](../migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md) و[21](21_UNIFIED_PRODUCT_DEVELOPMENT_AR.md)، ولا يمثل خطة موازية أو إذن تفعيل. مكمل [32](32_ADMIN_RETROFIT_SCREEN_ACTION_DRAWINGS_AR.md) و[33](33_ROLE_JOURNEY_AND_SCREEN_DRAWINGS_AR.md)، ومواصفات [03](03_QUESTION_BANK_SKILLS_AR.md) و[04](04_ASSESSMENT_ATTEMPTS_RESULTS_AR.md) و[08](08_AI_NOTIFICATIONS_MEDIA_AR.md) و[29](29_OPERATIONS_QUALITY_RELEASE_EXECUTION_AR.md).
**مصدر المسح:** `apps/web/src/app/App.tsx` و`apps/web/src/features/content/components/AdminDashboardShell.tsx` وعقود `api/openapi/openapi.yaml` عند `2b8db181e90868728f210b8ac7d092d2a7a969eb`؛ وفحص مباشر للمكونات QuestionBankAdminPage/QuestionCollections/ContentAdminPage/AssessmentAdminPage وعميل questionbank وخدمة import. هذه لقطة معمارية حقيقية وليست إثبات كل شاشة أو DTO أو رحلة إنتاجية. باقي المكونات مداخل مثبتة في App.tsx؛ تفاصيلها الداخلية تُجرد قبل تعديلها. **E** = موجود في المصدر، **T** = تعديل/تصور تنفيذي داخل النطاق، **D** = قرار جوهري غير محسوم. لا يُحوّل T إلى ادعاء قرار مالك حرفي. لا استرجاع كامل للمحادثات السابقة؛ حافظ على قرارات المالك التي أمكن توثيقها في 03–31. استخدم هذه الخرائط مع البطاقة المعنية فقط. لا إعادة بناء أو نقل صفحات أو إنشاء جداول/API جديدة إلا بعد إثبات فجوة واعتماد العقد. تحقق من أحدث HEAD والملكية والمهارات، واعتمد الرحلة الحقيقية محليًا قبل الرفع.


## 1. الهيكل الذي لا نهدمه

```text
 React/Vite (App.tsx + role shells) → feature API client → Go HTTP/RBAC
                  ↑                           ↓
             scoped read ← application service/domain → PostgreSQL
                                      │
                       Redis (cache/session/jobs حيث العقد)
                                      │
            Media intent → private R2/CDN + authorized derivative
                                      │
                     job/outbox/retry/notification/audit
```
وجود المسارات والموديولات مثبت من الكود/العقود السابقة؛ لا ادعاء أن كل worker أو outbox مقترح قائم. لا service mesh أو قاعدة ثانية أو LMS خارجي. Go مصدر تنفيذ/حساب/تفويض؛ React عرض وإدخال؛ AI اقتراح/تفسير لا سلطة. PG حقيقة دائمة؛ Redis لا بديل ledger أو attempt. R2 للوسائط، الأصل الخاص/مرجع أرشيف مرخص، لا BLOB ضخمة في PG. التخزين البديل المحلي للاختبار فقط.

| المجال | مالك الحقيقة الواجب الحفاظ عليه | ماذا يستهلك الآخرون | ممنوع |
|---|---|---|---|
| الهوية وRBAC | identity + organizations scopes | actor/role/school/subject/delegation من server | frontend role flags كسلطة |
| المسارات والمهارات | taxonomy | IDs وعلاقات صحيحة ومقام هدف G | شجرة مهارات ثانية |
| السؤال والإصدار/العضوية | questionbank | eligible version refs، source/family/collection مستقل | نسخ سؤال عند bank أو course |
| التقييم والمحاولة والنتيجة | assessment | snapshot/score/placements/session | إعادة حساب محاولة قديمة أو مفتاح للمتعلم النشط |
| القياس والخطة | learning/G | evidence/coverage/mastery/readiness/actions | محرك AI/XP بديل للقياس |
| الدرس/التأسيس/الدورة | content + learning progress | content ref/version, placement, completion | مشاهدة=إتقان، نسخ درس |
| مدرسة/فصل/تكليف | organizations + classroom | memberships/contracts/delegation/session reports | خلط العقد والصلاحية أو cross-school |
| التجارة والإتاحة | commerce | grants/products/payment state | نجاح frontend يمنح وصول |
| مكافآت RW | ledger/rules عند اعتمادهما، يستهلك G/commerce | XP/AP/سبب/ميزانية | حساب رصيد من UI أو نقدي أو درجات |
| AI/العمليات | ai/operations | tool policy/typed results/audit/limits | raw SQL/shell/secret أو agent حر |
| التقارير والإشعارات | reporting/notifications | قراءة facts + event scoped، لا سلطة بديلة | اختلاق رقم أو إشعار ينشئ استحقاق |

الأسماء من الموديولات المعروفة لا إلزام أسماء جدول أو service جديد. افحص repository/schema والحدود قبل أي migration. احتفظ بإصدارات العقود والبيانات التاريخية.

## 2. خريطة مواسير API الفعلية (OpenAPI عند اللقطة)

كل path أدناه موثق في OpenAPI عند SHA الأساس. لا يعتبر ذلك إثبات implementation ولا هو قائمة شاملة لكل route؛ طابق Go routes والـclient وDTO على HEAD قبل الرفع. Prefix `/api/v1` في الجدول إلا health. الأفعال الموثقة المحددة حيث تم التحقق منها؛ باقي path يُقرأ method من العقد ولا يُخمن.

| Journey / مصدر العرض | المسار المثبت | التوصيل والاختبار |
|---|---|---|
| login / actor / logout | POST auth/login، GET auth/me، GET auth/csrf، POST auth/logout | auth الحقيقي، cookie/CSRF حسب العقد، revoke وrole route |
| scope selector / taxonomy | taxonomy/bootstrap، taxonomy/admin/bootstrap وadmin/paths/subjects/skills/levels | انتقاء IDs لا names، فحص scope server-side |
| QB-02/03/04 | GET,POST questions/collections؛ PUT questions/collections/{collectionId} | list scoped، save وقراءة ID، rename لا يغير عضوية |
| QB-07 | GET,PUT questions/{id}/collections | manual refs؛ reject cross-subject |
| QB-08 | POST questions/collections/{collectionId}/members؛ GET,POST .../members/filter | preview/count/confirmation/batch bounds، read-back |
| QB-09 | GET questions/collection-catalog؛ assessments/{id}/placements؛ GET assessment-placements/available | context showPractice/Skills/Exams/Mocks + entitlement، تصنيف assessment مستقل |
| PF-01–10 | POST media/uploads/presign → PUT signed URL وفق intent → POST media/uploads/{id}/complete؛ media/assets/{id} | checksum/asset validation، لا link موقّع مفتوح، local storage |
| PF-09/10/11 | POST questions/import-batches؛ GET questions/import-batches/{batchId}؛ POST .../rollback | dryRun ثم commit مدقق؛ report، rollback حسب السياسة |
| question workflow | questions/{id}/versions؛ questions/{id}/workflow؛ questions/coverage | version/main skill/approval/source، no leaked key |
| assessment placement | GET,POST assessments/{id}/placements؛ PATCH assessment-placements/{id}؛ GET .../available؛ POST .../{id}/start | published + scope + entitlement + snapshot |
| attempt/نتيجة | GET assessment-attempts/{id}؛ GET assessment-attempts/{id}/review؛ GET assessment-attempts/results | verify own attempt، scoring authority؛ save/submit methods من routes الفعلية عند الشريحة |
| barcode/live | public-assessments/{code}/start و.../submit؛ assessment-sessions/... | code expiry/policy، retry، no sensitive result leakage |
| تعلم/تأسيس/درس | GET learning-spaces/{pathId}/subjects/{subjectId}؛ GET learning-spaces/foundation/{id}؛ GET learning-spaces/courses/{id}؛ learning-progress/lessons/{lessonId}/video و.../complete | resolve access، حفظ تقدم، لا mastery من مشاهدة |
| content administration | courses/{id}/workflow و.../modules؛ lessons/{id}/workflow؛ foundation/topics/{id}/placements و.../lessons/{lessonId} و.../library/{itemId} | workflow/link موجود، لا نسخ الدروس؛ review tab الحقيقي |
| review / plan | review/library، review/practice، review/cards/{id}/answer، review/questions/{id}/saved؛ study-plans/ وstudy-plans/{id} | unique reason، spacing/plan source؛ تابع G |
| school/trainer/parent | GET/PUT content/trainer-scopes/{userId}؛ schools/.../assignments و.../memberships؛ schools/teacher-workspace؛ parents/authority؛ parents/weekly-report | scoped role context، delegated permissions، revoke |
| classroom | classroom/sessions/{sessionId}/state و.../stream و.../report و.../answers/{ordinal} و.../whiteboard و.../polls و.../hand-raise | real multi-browser session، role/visible stage |
| commerce | commerce/products؛ commerce/discounts/preview؛ commerce/checkout/requests؛ commerce/admin/payment-requests و.../review و.../reversal؛ commerce/entitlements و.../revoke؛ commerce/webhooks/{provider} | server verified payment/grant/reversal، sandbox؛ no duplicate |
| reports | GET reports/overview؛ GET reports/results؛ GET reports/results.csv | scope/date/denominator، export matches source؛ T1 PDF/Excel إن لم يوجد يحدد العقد |
| notifications | notifications/admin/templates، .../send، .../deliveries؛ notifications/me و.../read-all | audience/cost/queue/retry، read-back |
| AI tools | GET ai/admin/copilot/tools؛ POST ai/admin/copilot؛ ai/admin/providers، .../usage، .../school-quotas | strict typed input + audit + Go deterministic، لا ادعاء write tools |
| operations | GET operations/audit، readiness، observability؛ GET/PATCH operations/integrations؛ GET operations/backups؛ POST .../export و.../validate | health/unknown/time، change auth، restore local |
| public settings | GET/PATCH content/homepage-settings وcontent/platform-font-settings | preview published config، scope، no redesign |

**عقود مستقبلية لا تثبتها هذه اللقطة:** RW ledger/store/referral، T6 add-ons، task production workflow/approval engine، source archive/true lossless pipeline، PDF/Excel templates، secure MCP/execute. يكتب المنفذ أولًا DTO/state/capability/schema/authorization في الموديول الموجود مع OpenAPI ومراجعة، لا يستعمل endpoint مكتوبًا هنا كأنه عامل. لا إنشاء auth أو payment أو question API موازية. أي تغيير breaking يحتاج compatibility/rollout، لا تخريب المستهلك الحالي.

## 3. رسومات العلاقات (عقود منطقية لا أسماء جداول جديدة)

```text
Taxonomy(path, optional level, subject, skill)
       ├─ Question identity → versions → media/source refs
       │       ├─ collection memberships/rule/exceptions (M:N)
       │       └─ semantic family/provenance occurrence (distinct)
       ├─ Foundation topic → lesson/library/assessment refs
       └─ published goal → eligible evidence → G metrics/plan
Assessment definition → immutable selected versions/placement → attempt → score/evidence
Course → modules → lesson refs → progress/assessment → certificate if eligible
Organization → membership/class/assignment/delegation → scoped delivery
Product/payment/contract → entitlement grant/revoke → access check at resource
Verified event → RW rule version/ledger (future) → Commerce fulfillment → audit
Actor → tool permission → preview/draft → approval → bounded service action → verified outcome
```
- لا نسخ source أو question عند عضوية. source original SHA ≠ page SHA ≠ crop SHA، حفظ rect/dims وربط أصل retrievable. لا اعتماد hash metadata بديلًا عن byte verification. المحافظة على snapshot للمحاولات.
- فصل علاقة حساب/عضوية/فصل/تدريس/عقد/إتاحة. المالك الحقيقي يقرر والآخرون يستهلكون IDs وfacts. لا arrays غير محدودة أو استعلام شامل لكل بطاقة.
- لكل state machine جديدة: اكتب قائمة transition allowed/actor/preconditions/idempotency/expected revision/side effects/rollback أو compensating action. لا حذف تاريخ مالي/تعليمي. الترحيل additive، verify before/after وbackup/restore. 000074 حجز G، 000075+ تحقق سجل applied؛ لا renumber.
- **نقاط فحص التوصيل:** إنشاء بنك ثم رؤية الطالب؛ ربط درس ثم فتحه؛ إسناد مهمة ثم مراجعة؛ نشر تقييم ثم snapshot؛ حفظ محاولة ثم تقرير؛ دفع مستقر ثم grant؛ event مؤهل ثم RW؛ toggle قدرة ثم رفض Go عند تعطيلها؛ job فشل ثم retry واحد؛ تغيير هوية ثم زيارة عامة. كل واحدة تأخذ action ID من 32/33 وسجل evidence.

## 4. مخطط الأمان والصلاحيات

الجدول سياسة هدف في نطاق المواصفات، ليس منحًا لصلاحيات جديدة. ابدأ من role + school/subject/path/relationship/delegation/entitlement الفعلي. لا توسع عند ظهور زر.

| العمل | الفاعل المقبول بحسب العقد | رفض صريح |
|---|---|---|
| إدارة بنك/عضوية/نشر سؤال | admin أو staff scoped فقط إذا سمح العقد؛ manager UI الحالي isAdmin | learner، staff خارج المادة، unpublished answer |
| تأليف/مراجعة | مؤلف مكلف، مراجع مخول، فصل الواجبات حيث السياسة | approve self غير مسموح، revoked scope |
| تكوين/نشر تقييم | صاحب صلاحية assessment/placement والجمهور | تعيين cross-school، كشف مفاتيح active attempt |
| حل/مراجعة | الطالب صاحب المحاولة واستحقاق صالح وقت القراءة | IDOR/روابط public غير مخولة |
| إدارة مدرسة/فصل | admin/مدير delegated/معلم ضمن سياقه | عقد لا يمنح admin عالمي، self-escalation |
| بيانات الطفل | parent authority linked child | طفل غير مرتبط أو إظهار الإجابات المحمية |
| مالية/مكافآت/صرف | commerce actor + review/approval بحسب السياسة | double-spend/referral fraud، AI قرار مالي |
| أدوات العمليات | admin scope/typed allowlist وapproval عند الكتابة | shell/SQL حر، secret، replay غير مصرح |
| وسائط | مالك المورد/entitlement/asset scope | presigned URL خارج scope/expiry، رفع arbitrary executable |
| تصدير/إشعار | نفس سلطة facts والجمهور، أقل بيانات | cross-school export، send-all دون تفويض |

**شبكة الأمان:** validate DTO strict/length/types/IDs/limits → auth/CSRF → scope في الخدمة والاستعلام → transaction/idempotency → audit حسب حساسية → verified read. لا قبول بناءً على إخفاء زر. في browser اختبار actor A وactor B وrevoke/direct link/HTTP request؛ فشل schema و429/timeout/5xx/duplicate يثبت أثرًا آمنًا. لا إرسال أسرار/طلاب/ملفات غير مرخصة إلى أدوات AI. Logs route template لا token/أجوبة/معلومات حساسة. لا كتابة live أثناء الاختبار.

## 5. أوامر عمل صغيرة مرتبطة بالتنفيذ الحالي (لا ترقيم برنامج بديل)

الـIDs أدناه work orders داخل مراحل Plan03، لا مراحل جديدة ملزمة بتسلسل مصطنع. كل وكيل يختار أول فجوة آمنة حسب HEAD والاعتماديات والملكية. متبقي مدمج أو مختبر من قبل يعاد استخدام دليله بعد تحقق التأثير.

| أمر | المدخل/ملفات البداية المثبتة | التعديل المحدد | الاعتماد/شرط الخروج |
|---|---|---|---|
| W-Q-entry | #372 قيد العمل؛ QuestionCollections.tsx وQuestionBankAdminPage.tsx | إكمال scope prompt/happy/negative + reset stale state | QB-01–06 real local؛ لا تدخل في branch الآخر |
| W-Q-use | 20 و23؛ MatchingCollectionMembers وEditQuestionCollections وquestionbank-client.ts | إثبات membership/reload/rename/filter/contexts؛ النواقص فقط | QB-07–12→ST-02/05/06/07، #352 reuse |
| W-PF-origin | #368 وQuestionImportPanel/Cropper وimport_service.go | أصل/مرجع دائم + fidelity + actual browser bytes إلى Go/PG | PF-01/03/09/10، source/crop منفصلان، lossless proof |
| W-PF-pdf | 23/T5، import الحالي | PDF page list/renderer/resume، ثم suggestion/context/review | W-PF-origin، حقوق/حدود، لا استيراد حي |
| W-G1–7 | #346 وG masterplan/ADR | تحت Codex؛ ظل القياس ثم ربط الأدوار/OR/معايرة | G gates الأصلية، عدم كتابة ملفات مالك آخر |
| W-EX | AssessmentAdminPage/EditorPanel/PlacementPanel | مخطط النسب/النقص/versions والرحلة حتى النتيجة | Q2 + G5 عند الحاجة، ST-08/09 |
| W-FND | ContentAdminPage + foundation/learning-space contracts | إثبات روابط موضوع/درس/تدريب/عودة | A07→ST-03، إصلاح فجوة مثبتة فقط |
| W-REV | AdminDashboardShell + ContentAdminPage | tab review link mismatch: إصلاح وجهة المراجعة | A09؛ actual click/login/reload والمراجع |
| W-LESS/VIDEO | ContentAdminPage/CourseView/media | تأليف وإصدارات ثم pipeline وتفاعل عند الفجوة | A08→ST-04، W-FND حسب العقد |
| W-T1/T2 | ReportsPage + reports contracts | facts→template/preview/export→شواهد | G facts جاهزة/تفويض مستقل؛ TE-04/SU/SD |
| W-T3/T4 | TeacherWorkspace/SchoolsAdmin/Trainer/Supervisor/Director/Parent | إسنادات وأدوات مهنية وتدخلات scoped | 26/31، G3، TE/TR/SU/SD/PA |
| W-CLASS | ClassroomContractsAdminPage + three classroom components | جرد رحلة قائمة وإصلاح gap فقط | #349 reuse، reconnect/report |
| W-COM/RW | CommerceAdminPage/PricingPlans/Checkout/Achievements | اتساق payment/access ثم RW0–7 حسب سياسة | 27/22، مالي مستقل، G6 pilot |
| W-T6 | PlatformIntegrationsAdminPage + operations contracts | capability catalog/enforcement لا UI-only | 28/T6، role/school toggles |
| W-AI | AiAdminPage/operations + existing tool catalog | typed read/dry-run ثم draft/approval وفق التفويض | 28، tests audit/no-token/RBAC |
| W-OPS | OperationsAdminPage/BackupAdminPage | truth metrics/restore/incident/retry | 29، scoped safety |
| W-COMMS | NotificationsAdminPage/Inbox و31 | audience/template/events/retry والتكليف | event authority ثابت، لا إرسال حي |
| W-PUBLIC | PublicLandingPage/AuthModal + public settings | QA للهوية/التسجيل/SEO/إعلانات | P7/Tier5، no redesign |
| W-CERT | gap register + verification + actual local stack | اعتماد الرحلات المتأثرة وrole outcomes | exact-head required gates، hosted proof منفصل |

**قبل البدء في أي W:** اقرأ Plan03 وCheckpoint وAGENTS، route skills حسب نطاقه، تحقق ملكية ومسار/branch، اقرأ البطاقة 23–31 و32/33 فقط المطلوبة. اعمل delta مقابل الكود على HEAD: KEEP/REPAIR/EXTEND/ADD-ONLY-IF-MISSING. لا تنفذ حالة موجودة أو تزعم أن كل action table غائب. D إن ظهر قرار اقتصادي/أكاديمي/حقوق أو شكل UI جوهري غير محسوم؛ سجل المقترح ولا تفعله تلقائيًا. لا توقف الشريحة المستقلة الأخرى.

## 6. عقد التسليم — بطاقة أثر لا تقرير عناوين

يضيف المنفذ إلى السجل الموجود (لا قاعدة سجل موازية) لكل action ID:
```text
W / Action ID / actor / entry route
Source spec + exact current file:line + SHA
KEEP | REPAIR | EXTEND | ADD-ONLY-IF-MISSING
before/after screenshot (390/820/1440 where relevant)
actual UI action + HTTP method/path + sanitized request/result
Go authorization/validation + DB/asset read-back + reload
other role outcome / negative / retry / regression
local real-stack proof vs mock vs CI vs hosted
scope of VERIFIED/PARTIAL/FAILED/MISSING/UNVERIFIED/BLOCKED
owner / next dependency / cost / release approval
```
استخدم Local First / Cloud Last وReal-Stack acceptance #370 بعد اعتماده؛ Playwright/Chromium، DevTools/Trace، Go/PG/Redis local harness، المهارات المعنية، browser MCP إذا ثبت تفعيله. لا يتطلب remote push لكل إجراء؛ تحقق محليًا ثم دفعة واحدة وبوابات exact SHA. لا تعطيل اختبارات مشتركة مع #346، لا نشر docs-only. قبل الإصدار راجع compatibility ومهاجرات/backup/rollback، smoke مستضاف محدود بتفويض. لا owner QA لكل زر. لا شهادة منصة كاملة قبل دلائل جميع نطاقات الإصدار المعتمدة.

## 7. حدود المسح وقرارات البناء

هذا المخطط يربط كل مركز فعلي بالموديول والعقد والعمل المقترح ويحدد أماكن الأزرار والربط؛ ليس مخطط database column-by-column مستخرجًا من جميع migrations ولا screenshot فعلية لكل دور. لم تُسترجع جميع جلسات العصف الذهني حرفيًا. التفاصيل السابقة في 03–31 هي المصدر المعتمد، ومقترحات هذه الخرائط تتبعها؛ أي اختلاف مثبت يُحل باسترجاع المصدر أو قرار المالك. لا تغيير هوية/عتبات/أسعار/صلاحيات/سياسة نشر من الوكيل. لا تنشئ جدولًا أو route لمجرد أن له اسمًا في الرسم؛ استكمال التفصيل التقني للشريحة المقصودة (DTO/SQL/index/contract tests) جزء طبيعي من تنفيذها داخل الحدود الواضحة.
