# Project Map

## خارطة الاستلام النشطة — 1 يناير 2027

**مرجع مثبت:** `97a6715c385fcae53dfe2d6fec3f0936fcbb59a0`، رأس مركّب محلي (compose) مبني على main `dbb2ca38666ecdf82cf0fd626b7d66048e6354e7` (#721) ويجمع دفعات التوحيد والإغلاق المحلية حتى `610c52b` ثم إصلاح حارس المعمار؛ **ليس main ولم يُرفع أو يُدمج أو يُنشر بعد**، فلا تُنسب إليه حالة Render/Vercel. آخر main منشور موثق تاريخيًا هو `e63bf408f48b0da9285de076c7cd8b9be6ef4178` (#705، 29 ديسمبر) ثم #706 و#721 على main. هذه خريطة قراءة وملكية للنسخة الحالية وليست خطة منافسة أو شهادة قبول كامل. مصدر الحالة [نقطة الاستئناف](../migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md)، [Plan03](../migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md) وسجلا الفجوات والتحقق. تفاصيل المواصفات: [فهرس المنتج](../blueprint/00_MASTER_INDEX_AR.md)، [الأدوار والعلاقات](../blueprint/02_ROLES_SCOPES_RELATIONSHIPS_AR.md)، [خريطة الشاشات](../blueprint/17_UI_SCREEN_WORKFLOW_MAP_AR.md)، [العقود](../blueprint/18_MODULE_API_BOUNDARY_MAP_AR.md)، [ERD](../blueprint/15_TARGET_RELATIONSHIP_ERD_AR.md). عند اختلاف الوثائق القديمة تعلو الأدلة على SHA الفعلي. صفوف مصفوفة الملكية أدناه تسجل المالك وآخر شريحة موثقة برقمها؛ لم يُعاد إثبات كل رحلة عند هذا الرأس، والمنتج PARTIAL.

### البنية والاعتماديات

```text
الأدوار: عامة / طالب / معلم / مدرب / مشرف / مدير مدرسة / ولي أمر / مدير منصة
       React RTL (Vercel) -> HTTP/OpenAPI -> Go modular monolith (Render)
                                               |
       Identity + Organization + Taxonomy -> Content / QuestionBank / Assessment
                                               |
       Learning / Reporting / Parents / Realtime -> Commerce / Rewards / Communication
                                               |
       PostgreSQL (Neon durable authority) | Redis (cache/realtime/queue; not scores)
       Media: R2/Cloudinary | AI adapters only on requested bounded use
```

الأسهم تبين تدفقات المنتج لا اتجاه الاستيراد البرمجي؛ حارس المعمار هو مصدر قيود التبعيات. 17 دومينًا + `platform` + `shared`، و18 مجلد ميزة في الواجهة. جرد مقاس عند المرجع المثبت: 3,989 ملفًا مُتعقبًا، 102 مسار واجهة صريح + fallback، 429 مسار OpenAPI و521 عملية، 115 زوج ترحيل (حتى 000119)، 27 workflow، 28 مهارة، صفر تجاوزات حارس معمار وصفر استثناءات مباشرة أو حجمية (محوّل بريد استعادة الهوية في `communication/provider/identityemail` حتى لا يستورد identity من communication وتنكسر دورة الوحدات). خريطة تاريخية عند dd10f025 بواسطة `agent-toolchain.mjs map`: 2,478 عقدة و5,014 إشارة تبعية و80 استيرادًا غير محلول بهذا المستكشف؛ ليست شهادة semantic graph أو خطأ مؤكد. `maturity` يثبت الحوكمة الساكنة فقط؛ المنتج PARTIAL.

### مصفوفة الملكية وحالة التسليم (لا تتكرر الوظائف)

| الرحلة | المالك/المستهلك | الحالة والأثر | ما لا يزال مفتوحًا أو مقيدًا |
|---|---|---|---|
| الدخول والحساب والصلاحية | identity؛ auth، public، بقية الأدوار | #688 جلسات كلمة المرور ذرية؛ فصل الهوية عن تعيين مدرسة/مادة/استحقاق | استبدال بيانات التجربة المعروفة قبل مدارس حقيقية بإذن من المالك؛ لا تغيير أسماء أو بيانات حية |
| المسارات والمادة والمهارات والإتاحة | taxonomy/content/commerce؛ admin وتعلم | #683/#689–#692 إدارة وتسلسل، موضوعات/مهارات، محاكيات المادة، الباقات المركبة، الحجب لا يمحو التاريخ | مصالحة محتوى/تصنيف مدخل بشريًا وحالات غير مثبتة؛ لا إنشاء محرك تصنيف جديد |
| المصنع والبنوك والوسائط | questionbank/media/taxonomy؛ محرر ومدقق وطالب | #669/#682/#692: إخراج JSON ونطاق مهارات/بنوك، مراجعة ونسخ، النص والرسمة منفصلان | أسئلة الكتب ومحتوى سمر مستقل؛ لا حذف صور تاريخية ولا ادعاء استكمال الكتب؛ OCR/النموذج المحلي الحقيقي خارج الإثبات |
| الاختبارات والتصحيح والتدريبات والمحاكيات | assessment/questionbank/learning/reporting | #668/#676/#681؛ محاولات/نسخ/تصحيح من الخادم وتغذية راجعة وتقرير | مطابقة كل رحلة Legacy على كل دور ليست مثبتة؛ لا تغيير درجات أو نتيجة قياس رسمية |
| التأسيس والدورات والدرس والفيديو | content/learning/commerce/media | #651/#659؛ مقرر مستحق/معاينة/اختبار درس/فيديو تفاعلي مع نسخ أسئلة مثبتة | تحقق جودة المحتوى وإنتاج الفيديو خارج البرمجة؛ لا شراء حي |
| المدارس والعقود والفصول والحصص | organizations/realtime/assessment/identity | #698 ضمن #704؛ نقل وتسكين وسعة وعقد وفلاتر وعزل وإسناد ومشاركة حصة وتقارير؛ ست مدارس و600 طالب اصطناعي محليًا | #705 أصلح ذرية فصل تكليف مجموعة الدعم واختبر PG والمتصفح الفعلي؛ لا ادعاء سعة الإنتاج |
| الهدف والتوصية والجاهزية والمعلم/الأسرة/المالك | learning/reporting/parents/organizations | #699/#700/#701/#702/#703؛ G1–G7 أساس وظلال وتشخيص/تغطية/OR/CTT/تقارير، سياسة تذكير تحفظ/تلغى بلا إرسال | G6 معايير ومعايرة مستقلة وعدالة؛ G7 pilot واعتماد؛ التجميع عبر الطلاب محجوب حتى سياسة نشر؛ لا درجات قياس رسمية أو توقعات أو تذكيرات آلية |
| الباقات والأكواد والدفع والاستحقاق | commerce/organizations/content | الباقات على المسار والمدرسة، حق مستقل عن الواجهة؛ حفظ تاريخ الاستحقاق | تكلفة وتسوية ووسيلة دفع فعلية واختبارات sandbox حسب إذن المالك؛ لا مدفوعات حية |
| نادي التفوق والمكافآت | rewards/commerce/learning | #693 ضمن #704؛ لوحة إدارة ومسودات وميزانية واعتراضات ومراجع مستقل دون تعيين؛ #705 ترشيح المدارس للمراجعة فقط مع عزل النطاق | RW4 المتجر/الاستبدال؛ RW5 إهداء وإحالات؛ RW6 برامج/منح؛ RW7 سياسة واختبار محدود. لا منح/تفعيل/صرف |
| الإشعارات والذكاء والوسائط والتشغيل | communication/ai/media/operations/discovery | #686/#687 حصص ذرية؛ #703 تفضيل الطالب دون إرسال؛ أدوات إدارة واعتمادية | لا مزود مدفوع؛ تشغيل/حدود تكاليف حقيقية ونسخ استعادة إنتاجية تحتاج أدلة، وسياسة وقت/موافقة قبل إرسال |
| الأدوات المهنية والإشراف | reporting/organizations/assessment/content | T1 طباعة/PDF وCSV وتقارير المدرسة والولي موجودة جزئيًا، #705 كشف حدود عينة الطباعة؛ T4 عمليات المدارس؛ T5 المصنع وJSON؛ T6 إتاحة المسارات والمواد، كلها تستخدم العقود القائمة | T0 الجرد؛ T1 تحقق مصدر/نطاق/فلتر التصدير والقوالب (CSV ليس Excel أصليًا)؛ T2 الشواهد وT3 أوراق العمل لم يكتمل جردهما؛ T7 قبول تكاملي بعد G7 أو شريحة مستقلة مفوضة. لا إنشاء مكرر |
| الرقابة الهندسية | platform/CI/engineering docs؛ 28 مهارة | #584–#587 و#684–#688 و#704 مثبتة؛ 6/6 بوابات حوكمة و5/5 main | أغلقت #694–697 الزائدة بعد دمج نسخها؛ 7 طلبات أخرى مفتوحة، ترقيات رئيسية منفصلة لا دمج أعمى. تصميم وعلاقات وأداء وخصوصية وإتاحة وفحوص فعلية متدرجة |

### فهرس مسارات الواجهة من App.tsx

كل مسار صريح في [الموجه الفعلي](../../apps/web/src/app/App.tsx) يظهر مرة واحدة أدناه؛ هذا تصنيف تسهيل للتنقل وليس مصفوفة إذن، فالخادم يحكم الأدوار. الأسماء القديمة والـredirects محفوظة، و`*` منفصل لصفحة عدم العثور.

| المجموعة | العدد | المسارات |
|---|---:|---|
| العامة والهوية | 14 | `/`, `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/verify-email`, `/terms`, `/privacy`, `/about`, `/contact`, `/faq`, `/for-schools`, `/schools`, `/blog` |
| التجارة والاشتراكات | 6 | `/pricing`, `/memberships`, `/redeem`, `/cart`, `/checkout`, `/my-requests` |
| الطالب والتعلم | 21 | `/reports`, `/dashboard`, `/courses`, `/qa`, `/learning`, `/category/:pathId`, `/category/:pathId/packages`, `/category/:pathId/:subjectId`, `/section/:catId`, `/path/:pathId`, `/paths/:pathId`, `/learning/courses/:courseId`, `/course/:courseId`, `/review`, `/favorites`, `/review/practice`, `/plan`, `/certificate/:code`, `/verify/cert/:code`, `/verify/:code`, `/achievements` |
| الاختبارات والنتائج | 17 | `/mock-exams`, `/quizzes`, `/assessments`, `/quiz`, `/assessment-assignments`, `/barcode-test`, `/barcode-test/:slug`, `/b`, `/b/:slug`, `/live-assessment`, `/quiz/:quizId`, `/assessments/:assessmentId/start`, `/assessment-attempts/:attemptId`, `/assessment-results`, `/assessment-results/:attemptId`, `/results`, `/my-quizzes` |
| المدارس والفصول | 15 | `/book-session`, `/live-sessions`, `/live-sessions/:lessonId`, `/school-teacher-dashboard`, `/school-teacher-dashboard/classroom`, `/classroom/teacher`, `/classroom/:sessionId/teacher`, `/classroom/join`, `/classroom/:sessionId`, `/classroom/:sessionId/projector`, `/supervisor-dashboard`, `/supervisor-dashboard/interventions`, `/school-director`, `/school-director-dashboard`, `/school-director-dashboard/interventions` |
| المدرب | 4 | `/course-preview/:courseId`, `/instructor-dashboard`, `/trainer-dashboard`, `/coach-dashboard` |
| إدارة المنصة | 22 | `/admin-dashboard`, `/admin-dashboard/homepage`, `/admin-dashboard/platform-fonts`, `/admin-dashboard/content`, `/admin-dashboard/taxonomy`, `/admin-dashboard/questions`, `/admin-dashboard/assessments`, `/admin-dashboard/assessments/:assessmentId/prepared`, `/admin-dashboard/rewards`, `/admin-dashboard/commerce`, `/admin-dashboard/users`, `/admin-dashboard/trainers`, `/admin-dashboard/schools`, `/admin-dashboard/notifications`, `/admin-dashboard/classroom`, `/admin-dashboard/ai`, `/admin-dashboard/reports`, `/admin-dashboard/operations`, `/admin-dashboard/announcements`, `/admin-dashboard/integrations`, `/admin-dashboard/backups`, `/admin/quiz-gen` |
| الأسرة والحساب المشترك | 3 | `/notifications`, `/parent-dashboard`, `/profile` |

### دورة الاستئناف

- قبل أي تعديل: `node scripts/engineering/agent-toolchain.mjs resume` ثم `maturity` و`map` عند الحاجة؛ راجع HEAD وPRs الجديدة وملكية الملفات. لا تعتمد على تقرير قديم أو عدد اختبارات وحده.
- اعمل في جزئية واحدة بمصدر حقيقة واحد. اربط الدور من الشاشة إلى HTTP إلى الدومين إلى PostgreSQL؛ تحقق من صلاحية/إعادة المحاولة/العزل/حدود الموارد وحالات الفراغ والخطأ. سجل الدليل في الخطة وcheckpoint وسجلي الفجوات والتحقق. تفويض الحصة التعليمية لا يعني تفويض العلامات أو الإرسال أو المال.
- المالك فوّض استكمال المتبقي، وCodex متوقف بحسب المالك؛ لا نفترض الوصول إلى شغله المحلي غير المرفوع. لا إعادة فرض القديم ولا دمج/نشر غير مأذون.

## Go
- `cmd/api`: API process.
- `cmd/worker`: jobs process.
- `internal/platform`: cross-cutting infrastructure only.
- `internal/<domain>`: domain/application/repository/transport/infrastructure/tests.

Domains (17 + `platform`): identity, organizations, taxonomy, content, media, questionbank, assessment, learning, commerce, parents, communication, realtime, ai, reporting, operations, discovery, rewards.

## React
- `apps/web/src/app`: composition/router/providers.
- `apps/web/src/features/<domain>`: domain UI.
- `apps/web/src/shared`: UI primitives, API, auth, telemetry, types.

## Database
- `migrations`: immutable schema changes.
- `db/queries`: sqlc queries.
- No runtime ad-hoc schema mutation.

## Contracts
`api/openapi` is the HTTP contract.

## Persisted presentation settings
`internal/content/{domain,application,repository/postgres,transport/http}/fonts*` owns the public font document and admin mutation. `content_platform_font_settings` (migration000044) stores a singleton JSONB patch merged atomically; audit shares the write transaction. `apps/web/src/features/presentation` reuses the approved Legacy font editor/bootstrap/utility with current Go auth/client adapters. It is presentation owned by content, not a new auth or operations domain.


## Homepage settings contract (migration000045)
`internal/content/{domain,application,repository/postgres,transport/http}/homepage*`
owns the public presentation document and admin mutation. Non-relational display
fields live in `content_homepage_settings`; ordered featured references live in
`content_homepage_featured_{paths,courses,lessons}` with foreign keys to existing
owner tables. Settings, reference replacement and audit share one transaction;
reads use one statement/snapshot. `internal/platform` remains infrastructure.
The current slice exposes an API contract only. Original HomepageManager and
Header/Landing consumers are the next dependent slice; UI parity is not claimed.

## Architecture guardrails

Enforceable layer rules and the frozen direct-fetch baseline are documented in
[ARCHITECTURE_GUARDRAILS.md](ARCHITECTURE_GUARDRAILS.md). Run
`make arch-check` (or `node scripts/engineering/architecture-guard.mjs`). The
current rules cover transport/application/domain/platform dependency direction
and forbid new direct `fetch()` calls in `apps/web/src/features`; existing debt
is recorded in `scripts/engineering/architecture-baseline.json`. Metrics are
trend information, not hard line-count targets. Engineering & Docs CI runs the
guard on code, architecture-doc and engineering-script changes; test/spec harness
files are exempt from the direct-fetch rule.
