# نقطة استئناف — ALMEAA Go (النشطة)

> السجل التاريخي الكامل من 1 نوفمبر حتى 5 ديسمبر 2026 (312,230 بايت) مؤرشف مع تحديث الروابط في [`docs/archive/checkpoints/CHECKPOINT_2026-11-01_TO_2026-12-05_AR.md`](../../../archive/checkpoints/CHECKPOINT_2026-11-01_TO_2026-12-05_AR.md). يُحدَّث هذا الملف بترتيب زمني عكسي (الأحدث أولًا في الأعلى) حتى يعرض `node scripts/engineering/agent-toolchain.mjs resume` آخر حالة فعلية دائمًا.

## 21 ديسمبر 2026 — QF-5F فرض snapshot خادمي في الاستيراد (مدمج #613)

- **الفرع:** feat/qf5f-server-snapshot-enforcement من main=4442fae8؛ الرأس 853b4261 → squash a1be981f؛ CI: backend 1m8s، database 4m21s، frontend 1m38s، contracts 34s، overlap 13s، e2e 12m37s/12m11s/7m59s.
- **ما تغيّر:** العميل والـHTTP يحملان taxonomySnapshot (من admin bootstrap عند فتح الاستيراد)؛ ImportService يتحقق عبر taxonomy.AdminSnapshot ويرفض المفقود/القديم بـINVALID TAXONOMY_SNAPSHOT_MISMATCH؛ snapshot في digest للـpreflight؛ OpenAPI. بلا DB.
- **التحقق:** Go: اختبارات snapshot/digest؛ go test ./... + vet؛ PostgreSQL 17.25s PASS. Web: 235 وحدة؛ typecheck/lint/build؛ bundle 111,343/245,252/27,881؛ arch. E2E: authoring-kit 4/4 (43.7s)، qbank-admin PASS، t5 52.2s، nav+draft 7/7.
- **النتيجة:** QF-5F #613 مدموج؛ يتبقى QF-7.

## 21 ديسمبر 2026 — QF-4E/QF-5E snapshot تصنيف خادمي (مدمج #610)

- **الفرع:** feat/qf4e-server-taxonomy-snapshot من main=767882a0؛ الرأس 94c8815c → squash 372b184b؛ CI: backend 50s، database 4m28s، frontend 1m21s، contracts 38s، overlap 16s، e2e 11m49s/12m40s/9m50s.
- **ما تغيّر:** taxonomy.TaxonomySnapshot: SHA-256 قانوني (مرتب بالمعرّف) للتصنيف النشط فقط paths/subjects/skills؛ admin/bootstrap يعيد حقل snapshot؛ AdminTaxonomyBootstrap.snapshot → FactoryTaxonomyScope.snapshot → buildFactoryTaxonomySnapshotId يفضّله على بصمة FNV. اختبارات domain/presenter/unit وتحديث OpenAPI. بلا DB/ترحيل.
- **التحقق:** go test ./internal/taxonomy/... وgo test ./... + vet PASS؛ 235/235 وحدة؛ typecheck/lint/build؛ bundle 111,340/245,249/27,881؛ archguard PASS؛ E2E authoring-kit+export-bundle 4/4 (44.2s) يثبت TAX-SNAPSHOT-TEST-1 في kit/manifest/taxonomy.
- **النتيجة:** QF-4E/QF-5E مدمجان #610؛ snapshot صار خادميًا؛ ما زال ربط التحقق منه داخل import endpoint لاحقًا؛ ثم QF-7.

## 21 ديسمبر 2026 — QF-4D/QF-6D حزمة التصدير الكاملة ZIP وعملية التصدير (مدمج #608)

- **الفرع:** feat/qf4d-export-bundle من main=ec2930ef؛ الرأس dcdff067 → squash c9ba033f؛ CI: FE 1m36s/contracts 37s/overlap 20s/e2e 10m3s/10m39s/7m9s.
- **ما تغيّر:** QuestionFactoryOperationsNav أضاف «تصدير الحزمة» (أدمن)؛ QuestionFactoryExportPanel ينزّل ZIP الكامل أو JSON بعد تحقق taxonomyAdminClient؛ نُقل زر التنزيل من الاستيراد. questionFactoryExportBundle يبني manifest/AGENTS/README_AR/taxonomy/skills-guide/schema/template/examples/rendering-rules/validator/kitJSON؛ factoryExportZip يكتب ZIP store-only CRC32 بلا اعتماديات؛ validate-package.mjs مضمّن مع CLI يقرأ taxonomy.json. بلا API/DB.
- **التحقق:** E2E ZIP 1/1 (36.5s؛ manifest+validator)؛ kit/nav 8/8؛ qbank-admin PASS؛ t5 1/1 (44.4s)؛ 234 وحدة؛ typecheck/lint/build؛ bundle 111,347/245,256/27,881؛ archguard PASS.
- **لقطات:** [1440](../../evidence/qf4d-export-bundle-20261221/qf4d-export-panel-1440.png).
- **النتيجة:** QF-4D/QF-6D مدمجان #608؛ يبقى تحقق snapshot الخادمي وQF-7.

## 21 ديسمبر 2026 — QF-4/QF-5 عقد الحزمة الخارجية واستيراد النص المحوّل (مدمج #602)

- **الفرع:** feat/qf4-qf5-external-package من main=4889d00c؛ الرأس 7f65ed64 → squash 273e5a6b؛ CI: backend 1m0s، database 4m21s، frontend 1m37s، contracts 42s، overlap 11s، e2e 9m48s/15m1s/7m9s.
- **ما تغيّر:** factoryContract (نطاق تصنيف صارم، snapshot، validateFactoryPackage/تقسيم 100، adapter للحزمة النصية مع skillCode→UUID وبلا imageHash/pdfPageIndex)؛ kit v2 + packageContract وتنزيل عبر taxonomyAdminClient.bootstrap؛ QuestionImportPanel يكتشف الحزمة الخارجية ويحوّلها؛ المستورد يقبل النص بلا pdfPageIndex/canonical sourceItemId ويخزّن NULL؛ OpenAPI/schema.
- **التحقق:** 232 وحدة (+19)؛ typecheck/lint/build؛ bundle 111,313/245,020/27,842؛ arch؛ go test/vet؛ PostgreSQL roundtrip 23.76s؛ E2E 3/3 (40.1s)؛ t5 54.9s؛ qbank-admin PASS.
- **النتيجة:** #602؛ يبقى ZIP الكامل وتحقق snapshot الخادمي وQF-7.

## 21 ديسمبر 2026 — QF-6A/QF-6B/QF-6C مساحة عمل المصنع (A #600؛ B #604؛ C #606)

- **المرجع:** FACTORY_HANDOFF_AR وFACTORY_UI_SPEC_AR.
- **QF-6A:** تبويبات RTL (بنك/مصنع/مجموعات للأدمن/مراجعة+عداد)، فتح «سؤال جديد»/«إدارة البنوك» للتبويب الصحيح واستعادة فلتر المراجعة؛ #600 (f6a305ed).
- **QF-6B:** QuestionFactoryOperationsNav (إنشاء/استيراد/تحديث، الأخيران أدمن) وحالة factoryOperation لعرض عملية واحدة مع بقاء المسودة؛ بلا زيادة طلبات أسئلة؛ #604 (1d3e8feb).
- **QF-6C:** QuestionDraftPreview حيّة عبر QuestionRichContent: طالب بلا إجابة/شرح، ومراجع يُبرز الإجابة الصحيحة والشرح/التلميح/الاستراتيجية، تحترم خيارات العرض والقطعة والصورة. بجانب المحرر xl وأسفله 390/820؛ #606 (ae3461b3).
- **التحقق:** QF-6C E2E 2/2 (43.2s)؛ qbank-admin PASS؛ section-create+nav 6/6 (1.3m)؛ 232 وحدة؛ typecheck/lint/build؛ bundle 111,352/245,192/27,876؛ arch. QF-6A/B 5/5+5/5؛ authoring-kit 3/3؛ t5 1/1.
- **لقطات:** QF-6B [1440](../../evidence/qf6b-workspace-operations-20261221/qf6b-factory-1440.png)؛ QF-6C [1440](../../evidence/qf6c-draft-preview-20261221/qf6c-draft-preview-1440.png)؛ 390/820 بجانبهما في نفس المجلدين.
- **النتيجة:** QF-6A/B/C مدموجة؛ التالي QF-7 وتصدير ZIP/تحقق snapshot.

## 21 ديسمبر 2026 — متابعة ولي الأمر بعد #598 (أساس `96474285`)

- **parent-child-followup** رابط المدرسة يتطلب عضوية الطالب النشطة في المدرسة نفسها عند العرض وعند قفل تفويض الدفع. لا تكفي عضوية مدرسة أخرى. الرابط العائلي المستقل يظل صالحًا. لا تُخزّن ردود ولي الأمر مؤقتًا.
- **قبل الإصلاح** ظلّت النتائج متاحة برمز 200 بعد سحب العضوية وظهر الطالب في اللوحة والتقرير. فتح نتائج طالب بلا محاولات أسقط الصفحة لأن items كانت null. **بعده** يرفض المسار المباشر بـ403، وتعيد قائمة النتائج الفارغة مصفوفة. غطى TestParentSchoolMembershipHTTPPostgres الجلسات الفعلية والطالب غير المرتبط وسحب العضوية وإعادتها. نجحت معه اختبارات التراجع وإعادة الربط والخصم على PostgreSQL معزول.
- **دليل المتصفح** تسجيل دخول فعلي بحساب اصطناعي من /login إلى /parent-dashboard على React وGo وRedis محلية و89 ترحيلًا. ظهرت حالة النتائج الفارغة والتقرير الأسبوعي بلوحة المفاتيح في RTL بعروض 390 و820 و1440. بعد السحب أرجع تحديث اللوحة وإعادة التحميل صفر أبناء وعند إعادة التفعيل ظهر الطالب نفسه. لم يُختبر تكافؤ المنصة القديمة أو كل حالات التقييم والمهارات. التالي قبول بيانات المتابعة غير الفارغة وفق ملكية النطاق.
- تبقى عمليات OpenAPI الـ17 المؤجّلة في #598 محجوزة للتنسيق مع DeepSeek وHarness. لا تعديل على المصنع أو العقود في هذه الدفعة.

## 21 ديسمبر 2026 — العقود المستقلة بعد #596 (أساس `536a09b0`)

- دُمجت #591 عند `975d3fdd` بعد 7 فحوص و#593 عند `4a61ce3a` بعد 6 فحوص. دُمجت Q1b في #592 عند `6e5c5c7e` مع الترحيل 92 وجرى تصحيح ترتيب الخيارات في `4f1e965` وتحديث الاستيراد في #596. هذه الحالة تحل محل خطوات «محلي» أدناه.
- **نقاشات التعلم** أثبت اختبار PostgreSQL قبل #593 قراءة الطالب لرد مخفي وقبول الكتابة وتغيير محتوى طلب سابق. يشترك العرض والكتابة الآن في شرط الإتاحة. يعيد المسار قائمة فارغة للقراءة المحجوبة و404 عند الكتابة و409 عند تغيير المحتوى لنفس المفتاح. نجحت ثلاث جولات محلية ثم سبع حالات HTTP بجلسات اختبار وقاعدة حقيقية. يؤكد [سجل CI](https://github.com/nasef6464/almeaago/actions/runs/50661619603) تنفيذها. أُلغي تشغيل قاعدة البيانات اللاحق على main للنسخة 4a61ce3a.
- **العقود** من 305 إلى 354 مسارًا ومن 375 إلى 433 عملية من 450. تشمل الزيادة التعلّم والإدارة والمحاولات والتوافق القديم. يتحقق TestMountedOpenAPI من أسماء العمليات الفريدة والاستجابات، وفي CI يقارن عيوب معاملات المسار وحقول الرد بأساس الطلب الفعلي. صُحّحت 40 صياغة YAML كانت تقسم الوصف عند الفاصلة.
- **حد الدليل** هذه مطابقة طريقة ومسار، ولا تضمن كل حقول الاستجابات أو قبول جميع الشاشات. التالي فحص عقود البيانات عند تعديل كل رحلة، ومتابعة القبول التدريجي للأدوار. أُجّلت 17 عملية محددة في coverage-gaps.txt بانتظار تنسيق عقود الأسئلة والاختبارات الذاتية والتأليف والذكاء الاصطناعي مع DeepSeek وHarness. تحقّق مدقّق OpenAPI 3.1 من المسارات الـ103 المعدّلة بلا أخطاء. بقي 17 موضع خطأ في المواصفة الكاملة مقابل 57 سابقًا، وهي مستقلة عن عدد العمليات الناقصة. لا تعديل على عملياتهم الحالية. لا نشر ولا اعتماد إنتاجي.

## 20 ديسمبر 2026 — PR-6 تعميم الاستيراد النصي وحزمة التأليف الأولى (مدمج #596 — QF-4/QF-5)

- **المرجع:** مواصفة ChatGPT الكاملة وحزمة foundation والماكيت (تنزيلات المالك؛ ليست في git)؛ القرار QF-0→QF-10 وخريطة plan03.
- **الفرع:** `feat/pr6-question-factory-authoring-kit` من `4856f05e`؛ `33eb5408` → squash `0ab2842b`. CI: backend 1m5s، database 4m21s، frontend 1m34s، contracts 36s، overlap 12s، e2e 12m24s/11m15s/6m44s.
- **ما تغيّر:** import_service يقبل بادئة مسار/مادة + لاحقة `<DOC>-P###-Q##`؛ imageAssetId/imageHash اختياريان للنص (NULL في DB واستبعاد الفراغ من التعارض) ومطلوبان للصور. QuestionImportPanel: ملف JSON وتنزيل questionFactoryKit من التصنيف الحقيقي/البنوك/الافتراضيات/قالب/عقد مصدر. رمز الرفع من كودي المسار/المادة. OpenAPI؛ بلا migration.
- **التحقق:** go test ./... وvet PASS؛ PostgreSQL roundtrip 23.28s (يشمل نصًا بـimage_hash NULL)؛ 213 وحدة؛ typecheck/lint/build/bundle/archguard؛ new E2E 2/2؛ qbank-admin PASS؛ t5 1/1.
- **العينات:** كتب `C:\book` مرجع للمالك؛ بعضها موجود في المنصة كصور وبعضها نصي/ناقص؛ لا إعادة رفع.

## 20 ديسمبر 2026 — PR-5 إصلاح تسميات الخيارات المخصصة مع الخلط [2,0,1] (مدمج #594)

- **الفرع:** `feat/pr5-custom-option-labels-shuffle` من `6e5c5c7e`؛ `1292075e` → `4f1e9659`. CI: frontend 1m13s، contracts 31s، overlap 17s، e2e 9m43s/15m17s/6m22s.
- **الخلل:** كانت ثلاث شاشات تستخدم displayIndex مع optionLabels المخصصة (فهرس أصلي)؛ أُضيف `resolveOptionLabelIndex` (أصلي للمخصصة/الصورة/التحصيلي، والعرض للحروف الافتراضية) في AttemptQuestionCard/ReviewQuestionCard/PublicBarcodeAssessmentPage.
- **التحقق:** helper 2 + 213 وحدة PASS؛ image-contract 16/16 مع 3 E2E لـ[2,0,1]؛ اختبار الخلط الافتراضي PASS؛ typecheck/lint/build/bundle 111,330/244,841/27,833/archguard PASS.

## 20 ديسمبر 2026 — مراجعة الإغلاق الهندسي بعد #590

[تفاصيل #591 والقياس المحلي قبل الاختصار](https://github.com/nasef6464/almeaago/blob/536a09b0497f84dd0a6ce52aebf4696f75cccde4/docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md) محفوظة عند `536a09b0`. التقييم التفصيلي التالي يخص وقت المراجعة.

### حالة المراحل التعليمية من الكود دون فتح تطوير موازٍ

- **G0** جزئي (#306 و#354). أغلق #346 دون دمج وأُجّل #458. **G1** جاهزية موجودة عبر MasteryReadinessFrom دون دورة أهداف معتمدة. **G2** عرض جزئي في SmartPathTab وReportsPage. **G3** evidence_report وintervention دون اكتمال اعتماد الأسرة وإعادة القياس. **G4** ملخصات الإدارة والمدرب #577 دون قبول كل التبويبات. **G5** جدولة واختيار تكيفي دون قياس المحلّل والبديل. **G6** عينات ذهبية دون معايرة وإنصاف مثبتين. **G7** غير معتمد. لا تفعيل لحدود أو ترحيلات تجريبية.
- **T0** جرد جزئي (23 و25 و26 و28). **T1** طباعة وCSV (#406 و#423 و#446) دون قبول Excel شامل. **T2** شهادات (#410 و#416) دون ملف كامل. **T3** تقارير صفية (#304 و#325 و#408) دون أوراق ومفاتيح مكتملة. **T4** تدخلات وعزل إشرافي (#408 و#577) دون كل الموافقات. **T5** استيراد ومراجعة (#381–384 و#589) بقبول جزئي. **T6** صلاحيات وتكاملات متفرقة. **T7** لا اعتماد نهائي.
- **Q0 وQ1** أساس مدمج، **Q2 وQ3** نواة المجموعات والتصفية والاختبار الذاتي (#352 و#379 و#390، ترحيلان 75 و78، collection_source وself_quiz_snapshot_steps). ما زال قبول الأسرة والتعرّض والصعوبة والمهارات وربط G5 غير مثبت بالكامل.
- **RW0** صياغة #362. **RW1** #409 و#415. **RW2** #411 و#417 و#435 وعقود #441 وترحيلات 83–86. **RW3** سجل المتعلم #413 دون استكمال الاعتراضات والإدارة والمالية. **RW4** حجز وتأكيد وتحرير في redemptions.go دون تسليم متجر متكامل. **RW5 وRW6 وRW7** لا إثبات كافٍ للهدايا والإحالات والمنح والتجربة النهائية.

## 20 ديسمبر 2026 — PR-4 دورة حياة بنوك الأسئلة والعدّاد الفريد (مدمج #592)

- **الفرع:** `feat/pr4-question-collection-lifecycle`؛أُعيد تأسيسه فوق `main=975d3fdd` (بعد #591) عند `d427ae03` ثم squash في `6e5c5c7ee130eebe8d03235d4eff8cdd972a7b44`. CI على الرأس: backend 59s، database 3m58s، frontend 1m5s، engineering-contracts 42s، overlap 10s، e2e 11m45s/10m28s/7m29s.
- **ما تغيّر:** Migration `000092_question_collection_lifecycle` تضيف description/sort_order/is_archived + فهرس النطاق وتعيد تعريف `effective_question_collection_members` لاستبعاد الأرشيف؛ القراءة/الحفظ/الكتالوج تدعم الحقول الجديدة و`questionCount` المشتق من `COUNT(DISTINCT question_id)` على العضوية الفعلية؛ الحفظ القديم الذي لا يرسل الحقول الجديدة يحافظ عليها. الأرشفة تحفظ العضوية والأسئلة وتمنع الظهور في الكتالوج وself-quiz واختيار مصادر التقييم واستيراد/ربط المكتبة، وتقبل الاستعادة. واجهة الإدارة تعرض الوصف/الترتيب/العدّاد/الحالة وتتيح الأرشفة والاستعادة؛ OpenAPI و`CHECKPOINT` محدثان.
- **تحقق محلي فعلي:** `TestQuestionCollectionPostgresRoundTrip` PASS (26.89s) على PostgreSQL معزولة 55650 مع كل migrations وdown/up 000092؛ تغطية HTTP decode للحقول الجديدة/الحقول الغائبة واختبار حدود الوصف/الترتيب؛ `go test -count=1 ./...` و`go vet ./...` PASS؛ Web typecheck/lint (0 errors/65 warnings)/208 unit/build PASS، bundle `entry=111,323 total=244,834 css=27,833` PASS، architecture guard PASS؛ Playwright `question-bank-admin` 33/33 (6.0m) بما فيه اختبار lifecycle الجديد.
- **النتيجة:** #592 مدمج في `main`؛ الخطوة التالية PR-5 لإغلاق ملاحظة تسميات الخيارات المخصصة مع ترتيب [2,0,1].

## 20 ديسمبر 2026 — PR-3 توحيد العرض الغني للأسئلة في كل الشاشات (مدمج #590)

- **الفرع:** `feat/pr3-learner-rich-display-rollout` من `main=8c7c7ee54712183e52d5bfc3ab01234fd59bdc3f` بعد دمج #589؛ الرأس `5eb12bb3`، squash `917ca3a92862e1c55d18548ab11e5cf08654bbc5`. CI على الرأس: backend 45s، database 3m42s، frontend 1m14s، engineering-contracts 38s، overlap 10s، e2e 9m46s/9m35s/8m11s.
- **ما تغيّر:** Flashcards تعرض passage/صورة/نصًا وشرحًا عبر `QuestionRichContent` مع حروف/اتجاه presentation؛ الفصل الحي يقرأ passage/presentation من `source_meta` في Go ويعرض صورة السؤال والخيارات/الشرح الغني عبر realtime للطالب والعرض؛ VideoQuestionOverlay/VideoQuestionPicker ومحرر الفيديو ومعاينة المالك و`StepSolutionPlayer` تستخدم نفس حدود العرض وتنقل presentation اختياريًا؛ معاينات QuizGenerator ومحرر أسئلة الاختبار وAI generator وTrainer Questions تستخدم `QuestionRichContent`؛ CSS يجعل الجداول تمرر أفقيًا داخل المحتوى، مع fixtures مختلطة عربي/إنجليزي وtable.
- **تحقق محلي فعلي:** Go `go test -count=1 ./...` و`go vet ./...` PASS؛ PostgreSQL معزولة 55650: `TestClassroomToolsHTTPPostgresIntegration` PASS (1.19s) مع تحقق passage/presentation من SQL، وtest HTTP presenter يتحقق منهما في JSON. Web: typecheck PASS، lint 0 errors/65 warnings قائمة، 208/208 unit، build PASS، bundle `entry=111,320 total=244,823 css=27,825` PASS، architecture guard PASS. Playwright: classroom 7/7 (52.3s)، learning-review-media 8/8 (54.6s) بما فيه Flashcards، direction 7/7 (23.4s)، screens 6/6 (4.7m)، Quiz Generator guard 2/2 (21.7s).
- **النتيجة:** #590 مدمج في `main`؛ الخطوة التالية Q1b (دورة حياة البنوك والعدّاد الفريد).

## 20 ديسمبر 2026 — PR-1 وPR-2 مدمجان: عرض الأسئلة ومراجعة دفعات المصنع

- **#582** و**#589** (a3f2daba، 8c7c7ee5): التفاصيل الكاملة (presentation defaults، pending_review، rollback، CI، وتحقق PostgreSQL المحلي) محفوظة في [checkpoint عند 536a09b0](https://github.com/nasef6464/almeaago/blob/536a09b0497f84dd0a6ce52aebf4696f75cccde4/docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md). المتبقي: PR-3 لعرض الأسئلة الغني ثم Q1b/بوابة provenance.

## 20 ديسمبر 2026 — إغلاق حوكمة التوثيق

دُمجت #588 عند `3d2bd217` بعد نجاح الفحوص الستة. [النص الكامل وأدلة الميزانيات والتوجيه](https://github.com/nasef6464/almeaago/blob/536a09b0497f84dd0a6ce52aebf4696f75cccde4/docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md) محفوظان في تاريخ المستودع. يبقى القبول الوظيفي منفصلًا عن الحوكمة الساكنة.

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
