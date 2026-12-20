# نقطة استئناف — ALMEAA Go (النشطة)

> السجل التاريخي الكامل من 1 نوفمبر حتى 5 ديسمبر 2026 (312,230 بايت) مؤرشف مع تحديث الروابط في [`docs/archive/checkpoints/CHECKPOINT_2026-11-01_TO_2026-12-05_AR.md`](../../../archive/checkpoints/CHECKPOINT_2026-11-01_TO_2026-12-05_AR.md). يُحدَّث هذا الملف بترتيب زمني عكسي (الأحدث أولًا في الأعلى) حتى يعرض `node scripts/engineering/agent-toolchain.mjs resume` آخر حالة فعلية دائمًا.

## 20 ديسمبر 2026 — PR-6 تعميم الاستيراد النصي وحزمة التأليف الأولى (مدمج #596 — QF-4/QF-5)

- **المرجع:** مواصفة ChatGPT الكاملة `ALMEAA_Question_Factory_Master_AR.txt` وحزمة `ALMEAA_factory_foundation.zip` وماكيت `تطوير إدخال الأسئلة.html` من مجلد تنزيلات المالك (وليست في git). القرار: QF-0→QF-10، مع تأجيل المراحل المؤجلة وعدم إنشاء خدمة/جدول/مخطط موازٍ. الخريطة أُضيفت إلى `plan03`.
- **الفرع:** `feat/pr6-question-factory-authoring-kit` من `main=4856f05e`؛ الرأس `33eb5408` ثم squash `0ab2842bcf4baf5052ea3cce2ad2d4c7e6c1d673`. CI على الرأس: backend 1m5s، database 4m21s، frontend 1m34s، engineering-contracts 36s، overlap 12s، e2e 12m24s/11m15s/6m44s.
- **ما تغيّر:** `import_service.go` يقبل أي بادئة مسار/مادة مع بقاء لاحقة المصدر القياسية `<DOC>-P###-Q##`؛ للأسئلة النصية `imageAssetId` و`imageHash` اختياريان (يخزّن `image_hash` NULL ويُستبعد الفراغ من كشف التعارض)، بينما الصور تظل تتطلب بصمة وWebP موثقًا. `QuestionImportPanel` يضيف قراءة ملف JSON وتنزيل حزمة التأليف من التصنيف الحقيقي؛ `questionFactoryKit.ts` يصدّر النطاق والمهارات والبنوك وافتراضيات العرض وقالب العنصر وعقد المصدر وتعليمات الاستخدام الخارجي؛ ومولد رمز الرفع يستخدم كودي المسار/المادة بدل QDR-QNT الثابتة. OpenAPI و`plan03` محدثان. لا migration.
- **التحقق:** `go test -count=1 ./...` PASS و`go vet ./...` PASS؛ `TestImportServiceWebPBatchPostgresRoundTrip` PASS (23.28s) ويشمل دفعة نصية ثانية بـ`image_hash IS NULL`؛ `npm run typecheck` PASS؛ `npm test` 213/213؛ lint 0 errors/65 warnings قائمة؛ build PASS؛ bundle `entry=111,320 total=244,831 css=27,833` PASS؛ archguard PASS؛ E2E `question-factory-authoring-kit` 2/2 (45.7s)؛ `question-bank-admin` كامل PASS؛ `question-factory-t5` 1/1 (1.2m).
- **العينات الذهبية:** الكتب المتاحة في `C:\book\TAHSELY MATH` و`C:\book\كتب العلوم` مرجع عينات مصرح به من المالك؛ والمالك أفاد أن بعض المحتوى موجود أصلًا كصور في المنصة وبعض الكتب مُدخلة كتابةً/ناقصة. لن يُعاد رفعها؛ تُسجّل حالة كل عينة وتُغطي الصور والنص وما هو مفقود.

- **النتيجة:** #596 مدمج؛ QF-4 ما زال جزئيًا (الحزمة JSON أولية لا ZIP)، وQF-5 نصي/معمم مع بيتا. التالي حسب خطة QF: العينات الذهبية QF-2 ثم QF-6 مساحة عمل المصنع وفق الماكيت.

## 20 ديسمبر 2026 — PR-5 إصلاح تسميات الخيارات المخصصة مع الخلط [2,0,1] (مدمج #594)

- **الفرع:** `feat/pr5-custom-option-labels-shuffle` من `main=6e5c5c7e`؛ الرأس `1292075e` ثم squash `4f1e9659a353834db11b19f05f9a45f37000e8b1`. CI على الرأس: frontend 1m13s، engineering-contracts 31s، overlap 17s، e2e 9m43s/15m17s/6m22s (web-only؛ backend/database لم يُفعّلا بفلترة المسارات).
- **الخلل المُثبت:** `learner_presentation.go` يربط `optionLabels` بالفهرس الأصلي، لكن `AttemptQuestionCard` و`ReviewQuestionCard` و`PublicBarcodeAssessmentPage` كانت تمرر `displayIndex` (موضع العرض) عند غياب صورة/تحصيلي، فتظهر التسميات المخصصة على الخيار الخطأ بعد خلط البدائل [2,0,1]. أُضيف `resolveOptionLabelIndex` المشترك: فهرس أصلي عند وجود تسميات مخصصة، وترتيب العرض للحروف الافتراضية (العقد الحالي)، ثم رُبط في الشاشات الثلاث.
- **تحقق محلي:** اختبارات وحدة helper (2) ضمن 210/210 PASS؛ ثلاث اختبارات E2E جديدة لـ[2,0,1] على المحاولة والمراجعة والباركود ضمن `assessment-image-contract` 16/16 (1.8m)؛ اختبار الخلط الافتراضي القائم PASS (1/1, 22.7s)؛ typecheck PASS؛ lint 0 errors/65 warnings قائمة؛ build PASS؛ bundle `entry=111,330 total=244,841 css=27,833` PASS؛ architecture guard PASS.
- **النتيجة:** #594 مدمج؛ ملاحظة [2,0,1] مغلقة بإثبات وظيفي. التالي: تعميم الاستيراد أو إكمال bulk/AI Context.

## 20 ديسمبر 2026 — مراجعة الإغلاق الهندسي بعد #590 (أساس `917ca3a9`)

- **المرجع** هو ترتيب Plan03. دُمجت الحوكمة #588 (`3d2bd217`) وعمل DeepSeek #582 و#589 و#590. فقرات «محلي» أدناه تاريخية. لا تغيير في المصنع أو الميزات أو الإنتاج.
- **المعمارية** بعد #584–#587 بقيت 18 وحدة و56 علاقة دون دورات أو استثناءات حجم. تستدعي Parents بوابتي Organizations وCommerce داخل معاملة واحدة. بقيت مؤشرات التعقيد والتشابه للتشخيص عند تعديل الوظيفة. لا دليل يستدعي إعادة تصميم الوحدات.
- **الصلاحيات والبيانات** تحقق مقفل من علاقة ولي الأمر ودور الطالب قبل القرار، وإرجاع حجز الخصم عند الرفض مع تراجع ذري عند الفشل. رفض معرّفات التجارة غير الصالحة وطلبات JSON المتتابعة. أثبت اختبار التسجيل قبل التصحيح نجاح أربع حالات دون رمز صالح على enroll وjoin، ثم فُعّل فحص CSRF المشترك.
- **العقود والأداء** زادت عمليات OpenAPI من 325 إلى 375 من 450، والفجوات من 125 إلى 75 في coverage-gaps.txt. الأولوية التالية للكتابات المتبقية بالتنسيق مع مالكيها. في عينة محلية مؤقتة من 50 ألف صف، تحوّل شرط معرّف الدفع من مسح كامل إلى فهرس UUID (32.160 مقابل 0.051 مللي ثانية لقياس واحد، لا يمثل زمن الإنتاج).
- **قبول جزئي** اختبارات PostgreSQL المعزولة بعد 88 ترحيلًا تشمل تنافس قرارين وتراجع الخصم وإلغاء التفويض وعزل المعلم والمشرف وتقدم الخطة. لا يُستنتج منها تكافؤ المنصة القديمة لكل الأدوار أو نجاح استعادة الإنتاج. أدلة الفحوص في verification.json وحالة التسليم في طلب الدمج.
- **مراجعة مستقلة لـDeepSeek** يلزم اختبار ترتيب [2,0,1] مع تسميات مخصصة. يربط learner_presentation.go التسميات بالفهرس الأصلي، بينما يخلط attempt_read.go البدائل وتستخدم AttemptQuestionCard وReviewQuestionCard وPublicBarcodeAssessmentPage مواضع العرض في بعض الفروع. هذا احتمال يحتاج إثباتًا وظيفيًا لدى المالك. أُثبت الخلل وأُصلح في #594 (1292075e → 4f1e9659) مع اختبار [2,0,1] على المحاولة والمراجعة والباركود.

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

- **PR #582 مدمج:** الرأس الخطي `0d1ce828` (فوق `main` `be2a1600`) دُمج squash في `a3f2daba1cf3539fd03eccf8f7f054a506fa6642` بعد تقدّم `main` إلى `3d2bd217` (حوكمة #588). حُلّ تعارض `architecture-baseline.json` بأخذ allowlist الفارغة من #587. CI الأخضر على الرأس `0d1ce828`: backend 43s، database 3m19s، frontend 59s، engineering-contracts 41s، overlap 11s، e2e (1/2/3) 10m53s/10m38s/5m55s. فشل backend الأول كان بسبب `fetch-depth: 2` و`BASE_SHA` غير المتاح مع merge commit؛ عُولج بتاريخ خطي نظيف دون تعديل workflows.
- **PR-2 (مدمج #589):** فرع `feat/pr2-question-factory-defaults-and-review` من `main=a3f2daba`، الرأس `c20a3808`، squash `8c7c7ee54712183e52d5bfc3ab01234fd59bdc3f`. CI على الرأس: backend 42s، database 4m19s، frontend 1m40s، engineering-contracts 34s، overlap 13s، e2e 9m42s/10m50s/6m36s.
  - `questionPresentationDefaults` تحدد الافتراضي حسب المادة: قدرات كمي = أ–د + RTL؛ لفظي/أحياء/كيمياء = أ–د + LTR؛ تحصيلي رياضيات/فيزياء ورياضيات إنجليزية = A–D + LTR؛ fallback عربي/LTR. تُطبّق عند اختيار مادة السؤال، وتُرسل افتراضيًا في `sourceMeta.learnerPresentation` لكل عنصر دفعة استيراد، مع تبديل الحروف والاتجاه لكل دفعة؛ تغيير الافتراضي يبطل نتيجة dry-run السابقة.
  - الاستيراد يحفظ افتراضيًا `pending_review` بعد preflight (لا draft)، ويرفض الأسئلة غير الجاهزة للاعتماد بـ`NOT_READY_FOR_REVIEW`؛ rollback مسموح للدفعات غير المعتمدة فقط (draft/pending_review)؛ واجهة الدفعة تعرض الانتقالات القانونية فقط، و«اعتماد مباشر» للأدمن من pending_review. OpenAPI محدّث.
  - **تحقق محلي فعلي:** PostgreSQL معزولة جديدة `127.0.0.1:55650/almeaa_pr2` بعد 88 migration: `TestImportServiceWebPBatchPostgresRoundTrip` (16.8s) و`TestImportHTTPMediaEndToEndPostgres` (16.1s) PASS؛ T5 1/1 (1.2m)، `question-bank-admin` 32/32 (3.5m)، وحدات 208/208، typecheck/lint (0 errors)/build PASS، bundle-budget `entry=111,301 total=244,688 css=27,709` PASS، architecture guard PASS.
  - **النتيجة:** #589 مدمج في `main`؛ الخطوة التالية صارت PR-3 لعرض الأسئلة الغني ثم Q1b أو بوابة provenance.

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
