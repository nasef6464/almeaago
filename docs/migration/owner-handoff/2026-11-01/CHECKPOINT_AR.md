# نقطة استئناف — ALMEAA Go (النشطة)

> السجل التاريخي الكامل من 1 نوفمبر حتى 5 ديسمبر 2026 (312,230 بايت) مؤرشف مع تحديث الروابط في [`docs/archive/checkpoints/CHECKPOINT_2026-11-01_TO_2026-12-05_AR.md`](../../../archive/checkpoints/CHECKPOINT_2026-11-01_TO_2026-12-05_AR.md). يُحدَّث هذا الملف بترتيب زمني عكسي (الأحدث أولًا في الأعلى) حتى يعرض `node scripts/engineering/agent-toolchain.mjs resume` آخر حالة فعلية دائمًا.

## 27 ديسمبر 2026 — إصلاح رحلة الاختبار والتحليل والتقارير

- الأساس المنشور `995598b2` (#680)، و#678 مدمج و#679 مستبدل؛ لم تُغيّر أسئلة الكتب أو الدرجات. مرشح الاختبارات يجمع المصدر الأصلي #676 مع إصلاحات المحاولات بعد المراجعة المستقلة، وإصلاحات النتيجة والتقارير ولوحة الطالب، دون نظام موازٍ أو ترحيل جديد.
- أخطاء حقيقية أعيد إنتاجها: زر يذهب لموضوع فارغ أو فيديو مقفل، تقرير يفشل عند تبديل مادة خالية، تسمية مهارة خاطئة «متقنة» رغم ثلاثة أخطاء، فترة مخصصة غير عاملة، رابط تدريب إلى محاكي، ازدواج بدء المحاولة بعد فقد الرد وتغيير الاختيار. التصحيح يعتمد موارد مؤكدة من الخادم ونطاقًا صحيحًا، ولا يغيّر حساب الدرجة أو صلاحيات البيانات. لم تُحتسب نسبة إنجاز بلا مصدر.
- [أدلة الشريحة](../../evidence/assessment-journey-20261227/README_AR.md): اختبارات Go/PostgreSQL/Chromium الفعلية على بيانات معزولة تشمل الدخول وإنشاء اختبار جاهز وميزانية المحاولات والاستكمال، والتسليم والتحليل والمراجعة والتقرير والعزل. هذه أدلة محلية لا تعادل النشر أو تحقق كل شاشة إنتاجيًا. يلزم نتائج CI على الرأس الأخير والمراجعة النهائية والنشر الموحّد المعتمد.

## 27 ديسمبر 2026 — استلام مصنع الأسئلة والبنوك على #674

- الأساس المنشور `f26d9b2`، وتسجيل الدخول الفعلي لسبعة حسابات؛ G1/G2 يظل مغلقًا. استكمال خطة DeepSeek/QF الحالية دون محرك موازٍ.
- [دليل الاستلام ونتائج المرشح المحلي](../../evidence/factory-closure-20261227/README_AR.md): البنوك والتأسيس والدورة، PDF والقص والاستئناف، العامل المحلي وحماية التوليد. 280 اختبار وحدة، وأدلة Go/PostgreSQL/Chromium فعلية. #677 مرشح للمراجعة وCI، **الإصلاحات غير منشورة بعد**.
- لا تغيير محتوى أو درجات الإنتاج، ولا مزود مدفوع؛ OCR والنموذج المحلي الحقيقي وسقف جميع وظائف AI ما زالت خارج الإثبات.

## 27 ديسمبر 2026 — قبول G1 المعزول واستعادة واجهة G2 (مرشح #672)

- رأس G1 `f490bf2b`: سبعة workflows خضراء، PostgreSQL يثبت التغطية 3/10، واستقلال الأهداف الشخصية، وعدم اعتبار إجابات خاطئة إتقانًا. نجح حارس rollback المملوء.
- عاد جهاز العمل؛ استعدنا خدمة القراءة والمحاذاة مع OpenAPI والبطاقة في النتيجة/المسار الذكي/التقارير/الخطة من `17d76823` مع حفظ refactor الواجهة الراهن. التفعيل الافتراضي مغلق؛ عند الإغلاق يرجع المسار 404 بلا قراءة قاعدة البيانات، وعند التشغيل يقرأ الطالب دليله الخاص فقط. لا أهداف أو عتبات إنتاجية.
- محليًا: Go learning/config/API/CLI، حارس المعمار، TypeScript، PostgreSQL 18.6 مع 101 ترحيل (3 اختبارات G1/G2 حقيقية على PostgreSQL، منها العزل والنسخ والإتاحة)؛ Playwright محاكى 5/5 عند 390/820/1440. ثم [رحلة الطالب الحقيقية](../../evidence/g1-g2-shadow-20261227/README_AR.md): 0/1 قبل التشخيص، 0/1 بعد إجابة خاطئة، 0/1 بعد تدريب صحيح، 1/1 بعد إعادة قياس مستقلة؛ 390/820/1440. جولة موسعة على `38bc657` (7/7 CI): تشخيص بثلاث إجابات خاطئة، تحليل الخادم 3 أدلة و0%، فتح شرح وتدريب مرتبطين بالمهارة من النتيجة، التغطية 0/1 بعدهما ثم 1/1 بعد إعادة القياس. فحص الواجهة كشف عيب تخمين رمز الموضوع؛ RED ثم GREEN عبر الربط الصريح والتحقق من المسار/المادة/إتاحة الموضوع والأب، دون تغيير الدرجات. لا ادعاء اختبار إنتاجي أو جاهزية رسمية. أصلحنا وصف أخطاء OpenAPI بعد فشل Backend CI؛ اختبار العقد مع baseline نجح محليًا. يلزم فحوص الرأس النهائي والمراجعة المستقلة قبل اعتماد أو نشر.

## 27 ديسمبر 2026 — الاستئناف من الإصدار المنشور وG1/G2

- الإصدار `e7799fd2c88142e80a793d616e5cedc87c73a5e9` منشور على Render وVercel بنفس المصدر. #659 للدورات، #668 لتوحيد الاختبارات وتحليل المهارات والبلاغات والمفاتيح والموثوقية، #669 لاستكمال مصنع الأسئلة والصور الخاصة والتلميحات. ثبتت صحة الخادم والواجهة العامة والصور المنشورة؛ فحص الأدوار والتدريب والتصحيح والكتابة الخاصة استُخدم محليًا مع Go/PostgreSQL/Redis/Chromium، وليس قبول كل الرحلات المسجلة على الموقع الحي. الترحيلات 100–104 مطبقة؛ لا تعِد تطبيقها.
- آخر جرد للعقود: 15 عملية في `api/openapi/coverage-gaps.txt`. لا ندعي إغلاق القبول النهائي للمشروع أو كامل مسار G. #670/#671 إصلاحان مستقلان يتابعان في فروعهما.
- **G1/G2:** استعادة #458 من الشغل المحفوظ #346، الرأس التاريخي `828bb5bd`، والتطوير اللاحق `d95375cc` و`17d76823`. الترحيل التاريخي 074 غير موجود في main الحالي؛ 087 مستخدم بالفعل لمحاسبة AI، لذا مرشح G1 المعزول يستخدم 105 (يُراجع الترقيم قبل أي دمج). لا تعديل على درجات أو أهداف إنتاج أو تفعيل سياسة للتلاميذ. شريحة G1 الحالية تستعيد القياس الظلي ومقارنة التغطية ومقام الهدف والأسر، لا واجهة أو محرك جاهزية بديل. G2 التالية تعيد استخدام الخدمة والواجهة المحفوظة بعد قبول الأساس والاختبار الفعلي من تشخيص إلى تدريب ثم إعادة قياس مستقلة.
- مرشح الاستعادة **لم يكتمل قبوله على main الحالي**. الجولة الأولى: Backend وFrontend وOverlap ناجحة؛ PostgreSQL أثبت 3/10 للتغطية و3/3 أجوبة خاطئة مع إتقان صفر، لكن اختبار حارس التراجع كشف خطأ محددًا في محدد SQL. أصلح المرشح المحدد، ووُحّدت هجرة فحص Review Saved عبر cmd/migrate بدل psql غير المعاملي، وحُفظ تاريخ checkpoint مع احترام سقف الحجم. تعذر اتصال جهاز التنفيذ المحلي؛ تُستخدم بوابات CI المعزولة فقط، ثم اختبار PostgreSQL وGo وChromium الفعلي قبل الاعتماد. لا نشر إضافي لهذه الجولة.

## 2026-12-26 [#653](QUESTION_REVIEW_AR.md) `d267078`

## 21 ديسمبر 2026 — تزامن الدفع (أساس 1cff6c6)

- TestConcurrentDiscountCheckout على PostgreSQL محلي معزول. عند التنافس على آخر خصم أعاد الطلبان نفس المعرّف في 0/20 قبل الإصلاح و20/20 بعده. يُعاد فحص المستخدم والمفتاح والبيانات بعد الانتظار. اختبار العزل والتراجع عند فشل التدقيق واعتمادين بإيراد ومنحة واحدة نجح 10/10. نجحت اختبارات التجارة 71/71 وgo vet ورحلتا المتصفح الفعليتان 2/2 مع Redis وPostgreSQL.
- راجع CI والدمج قبل الاعتماد. التالي قياس الأداء والتعافي. تبقى 17 عملية OpenAPI من حصر #598 للتنسيق مع DeepSeek.

## 22 ديسمبر 2026 — QF-9A تحليل كتب PDF (مدمج #637)

- **الفرع:** feat/qf9a-book-factory-analysis من 96fd98c1؛ الرأس 74ef286e → squash f83afae4؛ CI: frontend 1m33s/contracts 40s/overlap 19s/e2e 10m11s/15m51s/7m10s.
- **ما تم:** عملية «مصنع الكتب» (lazy) + QuestionBookFactoryPanel: تحليل PDF محليًا عبر PDF.js واكتشاف المرشحين لكل صفحة (اختبار: 2 صفحة/4 مرشحين)، بلا رفع أو كتابة؛ CTA لفتح الاستيراد الجماعي. حي 49.4s + 9/9 + 235 + tsc/arch.
- **الحدود:** تحليل/triage فقط؛ لا حفظ كتاب ولا استخراج تلقائي/OCR ولا قص مؤتمت. **#637 مدموج.**

## 22 ديسمبر 2026 — QF-10A MCP قراءة فقط لبنك الأسئلة (مدمج #635)

- feat/qf10-readonly-mcp→122c39f5 (5aac5044)؛ CI contracts35s/overlap12s؛ scripts/mcp: 3 أدوات scoped + جلسة/انتهاء/حد معدل/audit/redaction؛ بلا DB/كتابة.
- smoke 22/22؛ evidence qf10-mcp-readonly-20261222/؛ حدود: جلسة شخصية بلا OAuth/PAT من الخادم أو عميل MCP خارجي.

## 22 ديسمبر 2026 — QF-8C/8D R2 كامل + المحرر السباعي/الرسومات (مدمج #631/#633)

- **QF-8C:** feat/qf8c-editor-r2→043f4e9d (236ab23c)؛ R2 direct smoke 50895933767 (PresignPut/PUT/Head/PresignGet/public 200 ثم حذف)؛ فصل 7 أقسام (QuestionAuthoringPanel 354 سطرًا) + تحرير قيم 7 قوالب؛ axe 21/0، live 2/2، E2E 9/9، 235. التفاصيل evidence/qf8c-r2-live/ وqf8-acceptance-20261221/README_AR.md.
- **QF-8D:** feat/qf8d-r2-media-api→220deef8 (e0f79e17)؛ run 50962486710 (1m37s): Postgres18+Redis7+API→login/CSRF→presign→PUT→complete→asset→public→DB active؛ object deleted. evidence/qf8d-r2-media-api/.

## 21 ديسمبر 2026 — QF-8B إغلاق الوصول والمحرر السباعي (مدمج #629)

- feat/qf8-closure-20261221 من 1ff0a7c0 (rebase 98976f78)؛ الرأس e93e6c39 → 27717114؛ CI: frontend 1m19s/contracts 44s/overlap 15s/e2e 12m50s/10m47s/7m14s.
- axe 18/0 بعد إصلاح contrast/labels/table focus؛ 12 Tab؛ فهرس 7 أقسام + حقول الصعوبة/نوع الاختبار/المصدر/التلميح/AI context/voice + مكتبة 7 قوالب؛ فُصل nav/source-AI/metadata. التفاصيل: evidence/qf8-acceptance-20261221/README_AR.md.
- التحقق: live 2/2 (1.2m)، 235/235، e2e 9/9، tsc PASS. R2 كان 503 ثم حُلّ في QF-8C.

## 21 ديسمبر 2026 — QF-8A قبول الأداء والأمان والوصول (مدمج #627)

- feat/qf8-acceptance من 9a84a94f؛ الرأس 611ee95f → 234c6bae؛ CI: frontend 1m11s/contracts 39s/overlap 13s/e2e 11m43s/12m34s/6m44s.
- الأداء: 100/1000/10000 سؤال = 1.039/9.536/96.445s (104/s)؛ 240 طلبًا و11100 سؤالًا؛ dry p95 498.5/223.3/483.4ms؛ write p95 537.2/1291.1/1108.2ms؛ RSS 17.4→73.1MB؛ xact 124→2596. التفاصيل: [benchmark-result.json](../../evidence/qf8-acceptance-20261221/benchmark-result.json).
- الأمان/الوصول: snapshot قديم 400؛ فحص 390/820/1440 بلا overflow وArrowLeft؛ axe 0؛ 235/235/tsc/arch. الحدود: object-store stub محلي + AI tests محلية، لا R2/AI سحابيًا ولا WCAG يدوي.

## 21 ديسمبر 2026 — QF-7C فصل/مدرسة ومراجعة (مدمج #625)

- feat/qf7c-full-role-closure من 2a2b1546؛ d6b6b5df→62edf47e؛ CI: front 1m18s/contracts 37s/overlap14s/e2e 10m29s/12m21s/9m8s.
- reviewer staff 200 بالمفتاح، student 403؛ teacher workspace + classroom-template 201/readback؛ fixture class+teaching assignment محلي. live/unit/arch pass.

## 21 ديسمبر 2026 — QF-7B كشف السؤال المعتمد للطالب بعد الاعتماد (مدمج #623)

- **الفرع:** feat/qf7b-student-visibility من main=b8abbf8d؛ الرأس b3a809e6 → squash 4e7a4167؛ CI: frontend 1m37s/contracts 34s/overlap 12s/e2e 12m56s/10m41s/9m45s.
- **ما أُثبت:** سياق طالب حقيقي (دخول من /login)؛ قبل الاعتماد GET /api/v1/questions/{id} → 404؛ بعد الاعتماد → 200 مع النص والخيارات فقط دون correctOptionIndex/explanation/hint/solvingStrategy؛ GET /staff للطالب → 403. (إضافة إلى رحلة الأدمن والمعلم في QF-7A.)
- **التحقق:** E2E الحي question-factory-live.spec.ts 2/2 (1.3m) على b8abbf8d؛ يعمل فقط مع QF7_LIVE؛ README/result محدثان (pendingLearnerStatus=404, approvedLearnerStatus=200, studentStaffStatus=403)؛ 235 وحدة/lint/arch سليمة.
- **النتيجة:** QF-7B #623 مدموج؛ بقية QF-7 (المدرسة/المراجعة/الفصل/AI/R2) وQF-8 لاحقًا.

## 21 ديسمبر 2026 — QF-7A إثبات رحلة المصنع الحقيقية (أدمن+معلم) (مدمج #621)

- **الفرع:** feat/qf7a-real-stack-journey من main=1cff6c68؛ الرأس 22e8e9b9 → squash 04fca78e؛ CI: frontend 1m11s/contracts 27s/overlap 13s/e2e 10m11s/10m55s/8m28s.
- **البيئة:** PostgreSQL محلي معزول (55650/almeaa_qf7_20261221، 89 migrations + seed قياسي)، Redis 56380، Go API 8080 بلا أي mock HTTP، Vite 5280.
- **ما أُثبت:** دخول أدمن حقيقي من /login → admin bootstrap 200 (snapshot tax-v1) → تصدير kit JSON → بناء package من example → import adapter → dry-run 200 PASS (taxonomySnapshot مطابق) → write 201 IMPORTED → pending_review → اعتماد PATCH /workflow 200 approved → reload + GET questions → approved. PostgreSQL: source_pdf_page_index وimage_hash NULL، إصدار 1/mcq/index1. دور المعلم: إنشاء ظاهر، عمليات الأدمن مخفية، admin bootstrap 403.
- **التحقق:** E2E الحي question-factory-live.spec.ts 2/2 (1.2m) على 1cff6c68؛ بدون QF7_LIVE يتخطى (2 skipped)؛ 235 وحدة/lint/arch. README + [pending](../../evidence/qf7-live-admin-journey-20261221/qf7-live-imported-pending-review.png) + [approved بعد reload](../../evidence/qf7-live-admin-journey-20261221/qf7-live-approved-reloaded.png) + qf7-live-result.json.
- **حدود:** لا يغطي الطالب/المدرسة/المراجعة/الفصل/AI ولا R2 الحقيقي؛ عينة اصطناعية فقط.
- **النتيجة:** QF-7A #621 مدموج؛ بقية QF-7 وQF-8 لاحقًا.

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

## 21 ديسمبر 2026 — parent-child-followup (#599 و#612، 1cff6c6)

- سحب عضوية مدرسة الرابط يمنع القراءة والدفع (403)، والاستعادة تعيد النطاق. الرابط العائلي المستقل صالح. نتائج المبتدئ [] وprivate no-store. غطّى TestParentSchoolMembershipHTTPPostgres الجلسات والعزل.
- محليًا React وGo وRedis وPostgreSQL، RTL ولوحة مفاتيح 390/820/1440. السجل 80/60/20 والأسبوع 70% في 10 دقائق ومهارة 42%. غياب القياس يختلف عن صفر فعلي. Playwright 21/21. [القبول الجزئي وفروق القديم](role-workflows.json). قارئ الشاشة مؤجل.
- دُمج #612 بتفويض بعد المراجعة ونجاح 9 فحوص وتحقق READY المباشر لنفس 39eddb6 مع بقاء Vercel غير المطلوب معلقًا على GitHub.

## 21 ديسمبر 2026 — العقود المستقلة بعد #596 (أساس `536a09b0`)

- دُمجت #591 عند `975d3fdd` بعد 7 فحوص و#593 عند `4a61ce3a` بعد 6 فحوص. دُمجت Q1b في #592 عند `6e5c5c7e` مع الترحيل 92 وجرى تصحيح ترتيب الخيارات في `4f1e965` وتحديث الاستيراد في #596. هذه الحالة تحل محل خطوات «محلي» أدناه.
- **نقاشات التعلم** أثبت اختبار PostgreSQL قبل #593 قراءة الطالب لرد مخفي وقبول الكتابة وتغيير محتوى طلب سابق. يشترك العرض والكتابة الآن في شرط الإتاحة. يعيد المسار قائمة فارغة للقراءة المحجوبة و404 عند الكتابة و409 عند تغيير المحتوى لنفس المفتاح. نجحت ثلاث جولات محلية ثم سبع حالات HTTP بجلسات اختبار وقاعدة حقيقية. يؤكد [سجل CI](https://github.com/nasef6464/almeaago/actions/runs/50661619603) تنفيذها. أُلغي تشغيل قاعدة البيانات اللاحق على main للنسخة 4a61ce3a.
- **العقود** من 305 إلى 354 مسارًا ومن 375 إلى 433 عملية من 450. تشمل الزيادة التعلّم والإدارة والمحاولات والتوافق القديم. يتحقق TestMountedOpenAPI من أسماء العمليات الفريدة والاستجابات، وفي CI يقارن عيوب معاملات المسار وحقول الرد بأساس الطلب الفعلي. صُحّحت 40 صياغة YAML كانت تقسم الوصف عند الفاصلة.
- **حد الدليل** هذه مطابقة طريقة ومسار، ولا تضمن كل حقول الاستجابات أو قبول جميع الشاشات. التالي فحص عقود البيانات عند تعديل كل رحلة، ومتابعة القبول التدريجي للأدوار. أُجّلت 17 عملية محددة في coverage-gaps.txt بانتظار تنسيق عقود الأسئلة والاختبارات الذاتية والتأليف والذكاء الاصطناعي مع DeepSeek وHarness. تحقّق مدقّق OpenAPI 3.1 من المسارات الـ103 المعدّلة بلا أخطاء. بقي 17 موضع خطأ في المواصفة الكاملة مقابل 57 سابقًا، وهي مستقلة عن عدد العمليات الناقصة. لا تعديل على عملياتهم الحالية. لا نشر ولا اعتماد إنتاجي.

## السجل السابق — 17 إلى 20 ديسمبر 2026

- تفاصيل #485، #564–#570، #582–#596 وإغلاق المعمار والتوثيق محفوظة دون حذف في [نقطة الاستئناف عند e7799fd](https://github.com/nasef6464/almeaago/blob/e7799fd2c88142e80a793d616e5cedc87c73a5e9/docs/migration/owner-handoff/2026-11-01/CHECKPOINT_AR.md). هذا المرجع تاريخي؛ لا يعاد تنفيذ ما دُمج.
