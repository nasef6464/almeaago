# 32 — مخططات تطوير شاشات الإدارة: الاحتفاظ والتعديل والإضافة

**مخطط تطوير مبنى قائم — 5 ديسمبر 2026، INTENDED/TARGET.** تابع [Plan03](../migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md) و[21](21_UNIFIED_PRODUCT_DEVELOPMENT_AR.md)، ولا يمثل خطة موازية أو إذن تفعيل. المجالات وقواعدها في [23](23_QUESTION_FACTORY_AND_COLLECTIONS_EXECUTION_AR.md)، [24](24_LEARNING_ASSESSMENTS_AND_ADAPTIVE_EXECUTION_AR.md)، [25](25_CONTENT_FOUNDATION_COURSES_MEDIA_EXECUTION_AR.md)، [26](26_PROFESSIONAL_SCHOOLS_REPORTING_EXECUTION_AR.md)، [27](27_COMMERCE_REWARDS_AND_ACCESS_EXECUTION_AR.md)، [28](28_DIGITAL_WORKFORCE_ADDONS_MCP_EXECUTION_AR.md)، [29](29_OPERATIONS_QUALITY_RELEASE_EXECUTION_AR.md)، [31](31_ACADEMIC_ASSIGNMENTS_COMMUNICATIONS_PUBLIC_EXECUTION_AR.md).
**مصدر المسح:** `apps/web/src/app/App.tsx` و`apps/web/src/features/content/components/AdminDashboardShell.tsx` وعقود `api/openapi/openapi.yaml` عند `2b8db181e90868728f210b8ac7d092d2a7a969eb`؛ وفحص مباشر للمكونات QuestionBankAdminPage/QuestionCollections/ContentAdminPage/AssessmentAdminPage وعميل questionbank وخدمة import. هذه لقطة معمارية حقيقية وليست إثبات كل شاشة أو DTO أو رحلة إنتاجية. باقي المكونات مداخل مثبتة في App.tsx؛ تفاصيلها الداخلية تُجرد قبل تعديلها. **E** = موجود في المصدر، **T** = تعديل/تصور تنفيذي داخل النطاق، **D** = قرار جوهري غير محسوم. لا يُحوّل T إلى ادعاء قرار مالك حرفي. لا استرجاع كامل للمحادثات السابقة؛ حافظ على قرارات المالك التي أمكن توثيقها في 03–31. استخدم هذه الخرائط مع البطاقة المعنية فقط. لا إعادة بناء أو نقل صفحات أو إنشاء جداول/API جديدة إلا بعد إثبات فجوة واعتماد العقد. تحقق من أحدث HEAD والملكية والمهارات، واعتمد الرحلة الحقيقية محليًا قبل الرفع.


## 1. قاعدة المحافظة على المبنى والهوية

- E: App.tsx يربط AdminDashboardShell بالمراكز الحالية؛ لا shell جديدة. القائمة الجانبية بالمسميات الحالية والترتيب الحالي هي مرجع الدخول. حافظ على روابط URL العميقة والـaliases وحالة التصفية والرجوع. قبل تغيير موضع عنصر صوّر وضعه على HEAD وقارن بالقديم والمواصفة.
- E: بنك الأسئلة في صورة المالك عنوان متدرج بنفسجي/داكن، «سؤال جديد» أصفر، «تحديث» و«إدارة البنوك» ثانويان، بطاقات عدادات وفلاتر. T: التزم بهذه الهوية وبـcomponents/classes/tokens وخطوط المنصة الموجودة. لا ألوان hex أو خط جديد بلا سند؛ خذ القيم الفعلية من CSS/computed style. الألوان الوظيفية الحالية للحالات تستخدم مع نص/رمز، لا لون فقط. اللون التحريري للبنك مستقل عن اللون الأكاديمي.
- رسم توزيع عام RTL: عنوان + وصف + أفعال أساسية → ملخص عند الحاجة → نطاق/فلاتر → جدول/بطاقات → محرر داخل السياق/نافذة واحدة. لا dashboard جديدة لمجرد إضافة ميزة. في desktop أعمدة متجاورة، tablet التفاف، mobile 390 تسلسل رأسي واضح وحقول قابلة للتمرير مع أزرار حفظ/إلغاء وفوكس، لا overflow أو nested modal غير قابل للخروج. 820 و1440 نفس الوظيفة لا حذف اختيارات.
- كل فعل يتضمن actor/scope، precondition، pending/disabled مع السبب، success بعد رد وحفظ فعلي، خطأ مفهوم وretry دون فقد إدخال، إلغاء مع تنبيه تغييرات غير محفوظة، تأكيد أثر العمليات عالية الخطر. لا زر بلا handler ولا success على مجرد enqueue. الحفظ الحقيقي/إعادة القراءة والفوكس/ARIA/keyboard/RTL جزء من القبول.
- أسماء T أدناه تسميات عربية مقترحة دقيقة؛ لا تستبدل اسمًا قائمًا يعمل لمجرد اختلاف لغوي. إذا احتاج عنصر جديد API غير موجود، حدد العقد في الشريحة ولا تخترع endpoint وهميًا. 34 يضبط ربط الشبكات والأمان.

## 2. خريطة التدخل في مراكز الإدارة الفعلية

اختصار P = `/admin-dashboard`. مسارات `?tab=` قيم مستقلة وليست مسارًا مركبًا.

| ID / المدخل E | احتفظ بـ | عدّل T داخل الموجود | أضف T عند ثبوت الفجوة | الربط downstream |
|---|---|---|---|---|
| A00 P | AdminOverviewPage والبطاقات | بطاقات من مصادر summary scoped؛ روابط الجاهزية | اختصارات لفجوات حقيقية لا لوحة موازية | تقارير/مهارات/محتوى/عمليات |
| A01 P/taxonomy | TaxonomyAdminPage والشجرة | وضوح نطاق وارتباط مسار/مادة/مرحلة | معاينة أثر تغيير/تعطيل وإحالات للموارد | Skills/Banks/Content/Access |
| A02 P?tab=skills | SkillsAdminPage والروابط | عدادات unique وربط السؤال والموضوع | بطاقة فجوات G مع سبب/نوع دليل | البنك/التأسيس/تقارير |
| A03 P/questions | QuestionBankAdminPage، القائمة والمحرر | دخول إدارة البنوك، حالات النطاق والفلاتر | إدارة عضوية/معاينة وإتاحة ضمن panel | الطالب والتقييم |
| A04 P/questions | QuestionImportPanel وCropper | provenance، قفل/استئناف، جودة | مراحل PDF ومراجعة/AI Context عند الحاجة | Media/Skills/Review |
| A05 P/assessments | AssessmentAdminPage وAssessmentEditorPanel | تركيب قيود/معاينة، النشر/أماكن الظهور | اقتراح نموذج/نقص وتحقق G5 | Assessment runner |
| A06 P/assessments?tab=barcode | AssessmentSessionPanel والجلسات | وضوح QR/مدة/جمهور وحالة | دليل رحلة join/retry حسب العقد | /barcode-test/:slug وlive |
| A07 P/content?tab=foundation | ContentAdminPage وشجرة الموضوعات | الربط والجاهزية والمعاينة | فجوة رابط أو مسودة محتوى | LearningSpace وG |
| A08 P/content?tab=lessons وcourses وlibrary | المحررات والمراجع | دورة التأليف/رفع/إصدار/إتاحة | قوالب/فيديو/تفاعل داخل محرر | CourseView/Assessment |
| A09 P/content?tab=review | workflow الحالي للدروس/الدورات/المكتبة | إصلاح مدخل اعتماد المحتوى المثبت أدناه | قائمة مسودات scoped ومراجعة إن كانت ناقصة | مدرب/طالب |
| A10 P/users وtrainers | UsersAdminPage (defaultRoleFilter) | عرض الصلاحيات والتكليف والنطاق | مهام إنتاج/مراجعة مرتبطة بالمورد | Trainer/Content/Schools |
| A11 P/schools | SchoolsAdminPage وعقود/فصول/أشخاص | رحلة إنشاء/تعيين/تجديد/إلغاء | متابعة تدخلات وreports بنطاق | أدوار المدرسة |
| A12 P/classroom | ClassroomContractsAdminPage | الإتاحة حسب العقد وحالة الخدمة | رابط جلسة/تقرير حسب الإذن | Teacher/Student/Projector |
| A13 P/commerce | CommerceAdminPage | فصل السعر/الدفع/المنح/الاسترداد | RW تبويبات سياسات/ledger/حملات عند الاعتماد | Pricing/Checkout/Achievements |
| A14 P/notifications | NotificationsAdminPage | جمهور/قالب/معاينة/تسليم | ربط أحداث التكليف/التقييم/الطلب | NotificationInboxPage |
| A15 P/reports | ReportsPage (مشترك بأدوار) | مصدر G ومقام/فترة ونطاق | أدوات تقارير مهنية/ملف تصدير | الطالب/المدرسة/الجودة |
| A16 P/ai | AiAdminPage وAdminCopilot | إظهار نتائج typed وفشل/tokens | catalog/preview/approval مقيد | المراكز صاحبة الأدوات |
| A17 P/operations | OperationsAdminPage | صحة قياسات ومصدر/وقت/حالة | incident/retry/dry-run مقيد | Ops/AI/Backups |
| A18 P/integrations | PlatformIntegrationsAdminPage | تهيئة مزود ونطاق وتدقيق | تبويب قدرات/إضافات T6 وMCP | جميع المستهلكين |
| A19 P/backups | BackupAdminPage | آخر proof وفشل/استعادة معزولة | سجل التحقق/rollback link | Operations |
| A20 P/homepage وannouncements وplatform-fonts | HomepagePage/AnnouncementAdsAdminPage/PlatformFontsPage | معاينة الهوية والتاريخ والوصول | أدوات نقص فقط؛ لا redesign | الزائر وكل الأدوار |

هذه قائمة تدخل/توصيل لا إعلان تنفيذ. خريطة 30 و17 للروابط الأخرى. لا route جديد إلا إذا اختبرنا أن panel داخل الموجود غير مناسب وحصل قرار التصميم.

## 3. A03 — إدارة البنوك: رسم تنفيذي مفصل

**E:** زر إدارة البنوك في header يبدّل showCollectionManager. QuestionCollections.tsx يطلب pathId/subjectId ويستخدم useQuestionCollections؛ form به اسم maxLength=80، لون (blue/red/green/gray/violet)، rule.source/rule.year، showPractice/showSkills/showExams/showMocks، زر «حفظ البنك». أدوات فردية EditQuestionCollections وMatchingCollectionMembers الموجودة. **فجوة مثبتة:** «القدرات/كل المواد» يظهر نصًا فقط؛ #372 مفتوح وقت الفحص ويقترح selectors داخل panel، فلا تكرر العمل أو تعدل ملفاته. تحقق من key/reset form على تبديل النطاق وسجلات الرحلة.

رسم desktop من أعلى لأسفل (RTL، ليس إعادة تصميم):
```text
[القائمة الجانبية الحالية] | [مركز بنك الأسئلة]
                            [تحديث] [سؤال جديد] [إدارة البنوك ▼]
                            ┌── إدارة بنوك الأسئلة ────────────────────┐
                            │ المسار [القدرات ▼]  المادة [اختر ▼]      │
                            │ الحالة: حدد المادة / تحميل / فارغ / خطأ  │
                            │ [اختيار بنك موجود ▼]   [إضافة بنك جديد]  │
                            │ الاسم [الأكثر تكرارًا]    اللون [أحمر ▼] │
                            │ طريقة العضوية [يدوية / شرطية / مختلطة]  │
                            │ المصدر [...] السنة [...] [معاينة العدد]  │
                            │ الظهور: □ تدريب □ مهارات □ اختبار □ محاكي│
                            │ [حفظ البنك] [إلغاء] [معاينة الإتاحة]     │
                            └─────────────────────────────────────────┘
                            [العدادات الحالية] [الفلاتر الحالية]
                            [قائمة الأسئلة + تحديد] [عضوية البنوك]
```
لا تكرر selectors بعد اكتمال النطاق بلا حاجة؛ #372 يقترحها عند النقص. الحالات والتسميات الجديدة T، وأسماء الحقول المذكورة E. على الجوال النطاق أولًا ثم البنك ثم النموذج ثم الحفظ؛ لا إخفاء زر حفظ عند scroll.

| Action ID | الزر/المدخل ومكانه | تفاعل ونتيجة | السلطة/دليل القبول |
|---|---|---|---|
| QB-01 | إدارة البنوك header E | فتح/إغلاق المنطقة؛ دون مادة تظهر selectors قابلة للعمل، لا طلب list بلا scope؛ حفظ فلاتر المركز | مدير؛ fresh login ثم click من كل المواد |
| QB-02 | المسار، المادة T (#372) | تغيير المسار يفرغ المادة/البنك وطلبات قديمة؛ المادة من المسار المصرح؛ loading/error/empty/retry | taxonomy ثم GET collections؛ تبديل سريع بلا stale form |
| QB-03 | إضافة بنك جديد E (خيار القائمة) | form فارغ في النطاق، اسم/لون؛ الظهور افتراضيًا false كما في المصدر | POST collections، إعادة قراءة ثم reload؛ رفض اسم متعارض |
| QB-04 | اختيار بنك وتعديل E | تعبئة معرف/اسم/لون/إتاحة وقاعدة؛ لا تعديل scope عبر الاسم | PUT collections/{collectionId}، ثبات ID والعضوية بعد rename |
| QB-05 | المصدر والسنة E | شرط source AND year، كلاهما فارغ يدوي؛ السنة integer 1900–2200 حسب الكود؛ معاينة قاعدة/استثناءات T إن كان العقد يسمح | لا SQL حر؛ preview فعلي لا أرقام ثابتة؛ قاعدة جديدة لا تتوسع خارج المادة |
| QB-06 | حفظ البنك E | pending يقفل التحكم، نجاح «تم حفظ البنك» بعد server، رفض واضح؛ لا publish | CSRF/RBAC؛ retry/save/reload؛ فشل الشبكة لا يعلن نجاح |
| QB-07 | بنوك السؤال + حفظ بنوك السؤال E داخل تحرير السؤال | مربعات membership M:N، لا نسخ سؤال؛ فرّق بين manual/effective؛ الاستثناء من قاعدة حسب العقد | GET/PUT questions/{id}/collections؛ سؤال واحد في 3 بنوك، عدد فريد واحد |
| QB-08 | قائمة الأسئلة + عمليات الدفعة E/T | تحديد individual/page أو كل المطابق، معاينة نطاق/عدد وأهلية؛ تأكيد إضافة/استبعاد؛ نتيجة جزئية حسب العقد | POST members وGET/POST members/filter؛ الحد الفعلي 100/5000؛ retry، تغير الفلتر، رفض cross-scope |
| QB-09 | أماكن العرض E + معاينة الطالب T | خيارات مستقلة تدريب/مهارات/اختبار/محاكي؛ عرض المجموعات المؤهلة والاختبارات المصنفة لا مجرد عضو | catalog/placements/entitlements؛ جلسة طالب ثانية، direct URL denied |
| QB-10 | أرشفة/استعادة T | إن كان العقد يدعمها اعرض أثرًا قبل تأكيد؛ لا حذف سؤال أو نتيجة؛ إن غائب حدد state transition وAPI بعد الجرد | لا تفعيل endpoint غير موجود؛ اختبار snapshot قبل/بعد |
| QB-11 | فلتر البنك E وتحديث القائمة | GET questions بcollectionId المتاح؛ العداد من نفس query؛ أي/كل/استبعاد حسب 20 بعد جرد العقد | no duplicated rows أو اختفاء خارج scope؛ pagination |
| QB-12 | الأكثر تكرارًا T حسب السياسة | اسم تحرير قابل للتغيير؛ قياس تلقائي فقط بمصادر/فترة/واقعة موثقة، معاينة الدليل | لا «تكرر رسميًا» اعتمادًا على محاولات الطلاب؛ D تعريف وحقوق المصدر |

API paths أعلاه مثبتة في OpenAPI/عميل questionbank عند اللقطة، راجع DTO الفعلي. أكمل Q0/Q1 أولًا ثم Q2/Q3 دون تعطيل G5. اختبار واحد متصل يتضمن login→QB-01→02→03→07/08→09→reload→طالب مخول وغير مخول؛ اجعل كل فشل Regression. لا تعيد #372 إذا قدم الدليل نفسه.

## 4. A04 — مصنع الأسئلة داخل الاستيراد (23/T5)

رسم:
```text
[استيراد / مصنع الأسئلة] داخل بنك الأسئلة
  1 [المصدر والنطاق] → 2 [الصفحات والقص] → 3 [مسودات الأسئلة]
  4 [المراجعة والتصنيف] → 5 [فحص الدفعة] → 6 [إرسال للمراجعة]
  desktop: [فهرس الصفحات] | [معاينة الأصل + أدوات القص] | [قائمة القصاصات]
  mobile: نفس المراحل رأسيًا مع عودة إلى الصفحة/القصاصة المختارة
```
| Action | المدخل/الزر T إلا الموجود | السلوك والربط |
|---|---|---|
| PF-01 | «اختيار المصدر» PDF/صور | تحقق حق/حجم/type، path/subject/document code، حفظ مصدر خاص وبصمة وحالة، لا إرسال AI تلقائيًا |
| PF-02 | «معاينة الصفحات»/السابق/التالي/تكبير | عرض أصل مرخص، رقم ملف ورقم مطبوع، حالة decode/failure؛ تصيير محلي مقيد |
| PF-03 | «تحديد منطقة» / X Y W H / «قص» E جزئي | bounds صحيحة، pointer/keyboard/touch، معاينة الصورة قبل اعتماد؛ source hash+rect+dims+crop hash، أصل قابل للاسترجاع |
| PF-04 | «اقتراح القص» T | يعرض rectangles مرشحة قابلة للرفض/التعديل، لا قبول تلقائي، قياس recall/false crops على عينة |
| PF-05 | «إضافة للدفعة» و«التالي» | لا increment إذا فشل upload، حالة per-item، retry فقط للفاشل؛ عدم تغيير scope أثناء المهمة |
| PF-06 | «تحقق من التكرار» | exact hash/source identity أولًا، similar candidates/عائلة منفصلة، المراجع يقرر الربط؛ لا overwrite |
| PF-07 | «تحرير السؤال» | محرر البنك الموجود: الصورة/النص/خيارات/مفتاح/مهارة رئيسية/صعوبة/شرح/مصدر؛ لا default على أنه موثق |
| PF-08 | «اقتراح AI Context» | preview typed وتكلفة؛ نص/معادلات/وصف الرسم/شرح منفصل، تعديل واعتماد المراجع، لا تغيير صورة الطالب |
| PF-09 | «فحص الدفعة» E dryRun | POST import-batches dryRun، report per-item؛ خطأ العقد/المهارة/الصورة يمنع commit |
| PF-10 | «حفظ المسودات» E | presign→PUT→complete ثم commit، transaction/ID/hash، إعادة القراءة بعد reload؛ لا نشر |
| PF-11 | «استئناف» / «تراجع عن الدفعة» E جزئي | استعادة حالة، لا فقد عناصر ناجحة، rollback مسودات وفق السياسة، لا حذف محتوى تاريخي |
| PF-12 | «إسناد للمراجعة» و«اعتماد» | روابط workflow الحالي و31؛ مراجعة علمية مستقلة ثم إتاحة مصرح بها |
شريحة PF-01/03 المتبقية #368: sourcePageSha256 وحده لا يحفظ الأصل؛ WebP q100 لا يثبت lossless. معيار pixel comparison وimmutable source link في 23. لا تغيير عقد `questions/v2/{QUESTION_CODE}/{SHA256_IMAGE_HASH}.webp` بلا توافق Go؛ إثبات فعلي للمتصفح→media→Go→PG→قراءة.

## 5. A05/A06 — منشئ الاختبار وباركود

E: AssessmentAdminPage يملك «فتح / تعديل»، «أماكن الظهور»، «الجلسات»، «الاختبارات المُعدّة»، pagination وbulk delete. احتفظ بـAssessmentEditorPanel وAssessmentPlacementPanel وAssessmentSessionPanel وPreparedQuizAdminPage. لا Quiz Builder جديد منفصل. T ترتيب العمل داخل المحرر:
| منطقة | حقول وأزرار | أثر |
|---|---|---|
| التعريف | نوع/اسم/نطاق/هدف/نسخة، «حفظ مسودة» | assessment فقط؛ لا توليد أو نشر من تغيير النوع |
| مخطط الاختبار | أقسام/عدد/وقت/مهارة/صعوبة/بنوك/نسب، «معاينة التوزيع» | G5 eligibility + shortage + no duplicate؛ لا ترخية صامتة |
| اختيار الأسئلة | «اختيار من البنك»، «اقتراح نموذج»، «استبدال سؤال»، «تحقق» | pin version؛ #352 single-subject reuse؛ لا AI scoring |
| الإعدادات | ترتيب/مؤقت/استئناف/سياسة إظهار النتائج حسب 04 | snapshot، عرض خطأ قبل حفظ |
| الاعتماد | «إرسال للمراجعة»، «اعتماد/نشر» فقط للمخول | لا نشر عند save أو اقتراح |
| الإتاحة | «أماكن الظهور» E، scope/جمهور/استحقاق، «معاينة الطالب» | placements الحالية؛ لا فتح بالواجهة وحدها |
| الجلسة/باركود | «الجلسات» E، QR/PIN، وقت/حالة، معاينة الرابط | public/live routes، حفظ/محاولة/نتيجة وفق السياسة |
| الحذف | «حذف» E، وضح مستخدم في محاولة/حالة، منع/أرشفة آمنة | لا محو attempt أو نتائج/مفاتيح تاريخية |
قبول: test يختار سؤالًا من بنكين فلا يكرر، shortage يمنع نموذج ناقص، ثم draft→publish المصرح→placement→طالب→attempt→result→reload. barcode يختبر انتهاء/submit مكرر، لا متغيرات رسمية لقياس من المنافس.

## 6. A07–A09 — التأسيس والمحتوى والاعتماد

**E:** ContentAdminPage يحصر ContentTab في courses/lessons/foundation/library؛ القائمة الجانبية تحيل اعتماد المحتوى إلى `?tab=review`، لكن parser يعيده إلى courses عند البداية. هذه **فجوة route/tab مثبتة بالمصدر** لا دليل أن workflow كله مفقود. في نفس المركز توجد workflow controls للدروس والدورات والمكتبة. أصلح الدخول إلى شاشة مراجعة واضحة (تبويب review مع filter فعلي أو ربط معتمد لموضع المراجعة القائم)، لا خلق مركز اعتماد ثان. أضف اختبار click من sidebar وreload/deep link، مراجع/مؤلف/طالب.

| المنطقة | ترتيب عناصر TARGET داخل الموجود | الربط |
|---|---|---|
| التأسيس | scope → شجرة موضوعات → تفاصيل/هدف → «ربط مهارة»، «ربط درس»، «ربط تدريب»، «ربط ملف» → جاهزية → «معاينة الطالب» → حفظ/مراجعة | taxonomy/content/assessment/learning-space؛ الموضوع ليس skill |
| الدروس | قائمة/حالة → «درس جديد/فتح» → عنوان/أهداف/أقسام شرح/مثال/تدريب → «إرفاق فيديو/ملف» → «معاينة» → «حفظ مسودة» → «إرسال للمراجعة» | lessons/workflow + media + bank refs، محرر موحد |
| الدورات | قائمة/جاهزية → «فتح/تعديل» → وحدات مرتبة → «إضافة درس موجود» → موارد وتقييم/جلسة → معاينة/نشر | courses/modules، Commerce grants، CourseView |
| المكتبة | فلترة/رفع → نوع ومالك/مصدر/حقوق → preview → ربط موضوع/درس → workflow | asset private/CDN entitlement، لا نسخ الملف |
| اعتماد المحتوى | scope/type/مسؤول/status → قائمة pending → «فتح الفرق» → «طلب تعديل» بسبب/«اعتماد» حسب العقد → أثر الإصدار/إتاحة | workflow الحالي؛ لا approve-self حيث السياسة تمنع |
| استوديو الفيديو | داخل محرر الدرس/الدورة: أصل/رفع/تحويل/جودة/حالة → player preview → transcript/chapters → marker سؤال → حفظ/مراجعة | FFmpeg worker محلي، media، learning-progress؛ لا خدمة فيديو ثانية |

قبول: مدرب يحفظ ويُسند، مراجع يفتح من القائمة الجانبية، يرجع/يقبل الإصدار، طالب مخول يرى النتيجة بعد reload؛ revoke يرفض، فشل decode/رفع/إتاحة يظهر بوضوح. حفظ الروابط/الإصدارات السابقة.

## 7. A10–A20 — تفاصيل بقية المراكز (توزيع الأفعال والمسؤوليات)

| المركز | منطقة/أزرار مقترحة داخل الموجود | تسلسل الحفظ والربط | الحالة المحظورة |
|---|---|---|---|
| المدربون/المستخدمون | بحث/دور/حالة → تفاصيل حساب → نطاق وتفويض → «إسناد مهمة» → preview/review → «حفظ التفويض» | identity + content/trainer-scopes + task الحالي عند ثبوته، Trainer dashboard | دور وحده يمنح منصة كاملة، تغيير سعر/عمولة من التقييم |
| المدارس | اختيار مدرسة → العقد/الفترة/الباقات → الفصول/الأشخاص/التكليف → استيراد preview → «حفظ» → readiness وتقارير | organizations + commerce + classroom، المدير/المعلم/المشرف | خلط عقد فعال بعدد طلاب مخولين أو cross-school |
| الفصل الذكي | scope/حالة العقد → «إدارة الإتاحة» → روابط الجلسات والتقرير حسب الإذن | classroom authority، teacher console | مشاركة PIN أو جواب قبل reveal |
| التجارة | tabs الحالية للمنتجات/الطلبات/الوصول/الأكواد/الإيراد → «معاينة الخصم»/«مراجعة الطلب»/«إلغاء أو عكس» بتفويض → entitlement read-back | commerce/ledger/payment request/provider؛ السعر الحقيقي من Go | نجاح دفع من UI أو webhook مكرر |
| RW داخل التجارة T | «القواعد»/«الحملات»/«المتجر»/«السجل»/«الاعتراضات» بعد توفر RW1، preview budget ثم مراجعة/تفعيل مخول | XP/AP مستقل، Commerce grant، G facts، Achievements | قيم أمثلة نافذة، cash wallet، صرف آلي |
| الإشعارات | template→جمهور/معاينة العدد→محتوى/موعد→تأكيد→deliveries وretry | notifications queue + domain events، inbox | send-all بلا تأكيد أو تسرب بيانات |
| التقارير | اختيار الدور/الفترة/المادة→بطاقات مع مقام→جدول→«عرض الدليل»→«تصدير»→«إسناد تدخل» | Reporting يستهلك G/assessment، رابط للمركز الأصلي | رقم بلا مصدر، تصدير مدارس غير مصرح |
| AI Admin | provider/readiness/quota→قائمة الأدوات→«تشغيل قراءة»/«معاينة»→نتائج منظمة→موافقة كتابة عند توفر عقد→audit | محرك الأدوات الحالي Go، operations، مراكز الموارد | raw SQL/shell/secrets، success قبل verify، spend غير مفوض |
| العمليات | حالة وتاريخ/مصدر→metrics/alerts→«تفاصيل حادث»→«تشخيص»→«معاينة إعادة المحاولة»→موافقة/تحقق | operations/AI/backups، tool allowlist | uptime بلا evidence، self-deploy |
| التكاملات/الإضافات | provider/status→«اختبار إعداد» مخول→catalog قدرات T→scope/impact→«حفظ التفعيل»→consumer | operations integrations + entitlement/RBAC؛ لا route موازية | UI toggle فقط بلا Go enforcement |
| النسخ | قائمة proof/time/status→«معاينة النسخ»/«تحقق» مخول→نتيجة restore drill isolated | backups current contracts | restore إنتاج من UI تجريبي |
| الرئيسية/إعلانات/خطوط | current editors→preview visitor→«حفظ»/«نشر» المخول→إعادة قراءة/SEO | content settings/presentation public | redesign/خط جديد من الوكيل، إعلان غير معتمد |

كل سطر مرتبط ببطاقة 23–31 ومخطط 34 للعقود. قبل أي إضافة افحص الأزرار الحالية وAPI وبياناتها؛ استبدل placeholder أو أصلح action موجودًا بدل تكراره. هذا جدول placement/actions وليس إثبات غياب/وجود كل حقل داخلي.
