# 28 — الموظفون الرقميون ومركز الإضافات والذكاء الاصطناعي وMCP

**INTENDED / مواصفة تنفيذية مكملة — 5 ديسمبر 2026.** هذه ليست خطة حاكمة جديدة، ولا تقرير إنجاز، ولا إذن نشر/إنفاق. تتبع [Plan03](../migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md) و[التطوير الشامل 21](21_UNIFIED_PRODUCT_DEVELOPMENT_AR.md) و[AGENTS.md](../../AGENTS.md). المراجع: [08](08_AI_NOTIFICATIONS_MEDIA_AR.md)، [21](21_UNIFIED_PRODUCT_DEVELOPMENT_AR.md) §4، T6، G/Q/RW. #359/#363/#369 نقطة انطلاق فعلية للأدوات التشخيصية لا دليل تنفيذ الكتابة الآمنة.
مصدر خريطة المكان: `apps/web/src/app/App.tsx` و`apps/web/src/features/content/components/AdminDashboardShell.tsx` عند `2b8db181`، ومواصفات 17. الرابط الموجود في المصدر ليس إثبات تشغيل إنتاجي. كل عنصر واجهة جديد أدناه **تصور تنفيذي مقترح داخل النطاق المعتمد**؛ راجع الموجود قبل إضافته، وحافظ على التصميم. اقرأ فقط بطاقة الشريحة المعنية. طبق عقد الجاهزية §6 في 21، وفحص رحلة حقيقية محلية قبل الرفع، والبوابات المطلوبة، والملكية والتفويض. لكل خطوة: جرد الموجود، RED ثم GREEN، دليل الاستخدام/الحفظ/الصلاحية، تحديث السجل الحالي. لا إعادة عمل مثبت ولا إنشاء محرك أو قاعدة بيانات موازية. القيم التعليمية والمالية والأسماء التجارية غير المحسومة لا تصبح نافذة بمجرد هذه المواصفة.


## مركز الإضافات T6
**المكان المقترح:** داخل `/admin-dashboard/integrations` تبويب إدارة القدرات/الإضافات بجانب التكاملات والتسجيل، أو إعدادات عامة ضمن AdminDashboardShell، بعد جرد الموجود؛ لا route جديدة قبل إثبات الحاجة. «إدارة الذكاء الاصطناعي» و«مركز العمليات» يحتفظان بمسؤولياتهما.
- سجل قدرات موحد: اسم/وصف/الإصدار، الحالة available/disabled/config required، النطاق (role/school/path)، الاعتماديات، التكلفة/حدودها، مالك الإعداد/تاريخ وتدقيق، رابط للأداة داخل مركزها الحالي. لا تعريف إضافة بمعزل عن feature/entitlement الموجود.
- المدير يعاين أثر التفعيل وأدوار/مدارس مستفيدة، يختار scope، يحفظ بإصدار وتدقيق، ثم يتحقق من ظهورها للمستخدم وتطبيق الرفض عند تعطيلها. لا توسعة صلاحية لأن الزر ظاهر. Go هو السلطة، UI يعكس القرار. مفاتيح provider سرية خارج الواجهة. عند إيقاف خدمة لها عملية جارية: policy توقف بدء جديد وحفظ تاريخ/حالة العمليات وفق العقد، لا حذف البيانات.
- مراحل: جرد existing config/entitlements/integrations، catalog read-only حقيقي، policy/enforcement على Go، UI scoped وتدقيق/preview، consumer tests. لا إضافة مدفوعة أو خدمة دائمًا مشغلة لكل كرت. قبول تفعيل/تعطيل في مدرسة دون أخرى، direct route/API denial، reload، عدم تأثير على بيانات سابقة.

## الموظفون الرقميون داخل المنتج (وليس وكلاء التطوير)

**المكان:** `/admin-dashboard/ai` وAdminCopilot كمدخل أوامر، `/admin-dashboard/operations` للتدقيق والتنفيذ، وروابط سياقية داخل المراكز الحالية. الدور المنطقي ليس حسابًا بشريًا مستقلًا أو خدمة دائمًا مشغلة. الأداة تعمل بهوية/نطاق الفاعل المصرح وGo يعيد التحقق.

| الدور | مهمته ومكان أثره | الأدوات المسموحة مبدئيًا (اقتراحات بعد الجرد) | حد المسؤولية |
|---|---|---|---|
| المنسق التنفيذي | AI Admin/تقارير | read-only ملخص جاهزية/مهام/عائق، draft خطة | لا قرار نشر أو صرف أو إسناد دون تفويض |
| بنك الأسئلة | questions | فجوات، تشابه، preflight، draft import/تصنيف | لا approve ولا مفتاح وهمي |
| الأكاديمي | taxonomy/content/foundation | قراءة المهارات/الأهداف، اقتراح روابط ودرس | لا تغيير تعريف إتقان أو اعتماد علمي |
| التقييم | assessments | معاينة constraints، اقتراح draft من G5 | لا نشر/تصحيح من AI |
| الوسائط | content/library | health للأصول، اقتراح تحويل، job preview | لا حذف أصل أو رفع محتوى غير مرخص |
| الإسناد | trainers/schools | اقتراح مهمة ضمن سعة/نطاق | لا تفويض ذاتي أو موظف خارج النطاق |
| التعلم والتحسين | reports/plan | قراءة حقائق G، تفسير توصية Go | لا حساب درجة/إتقان بديل |
| الجودة | review/reports | فحص اكتمال/رحلات/تقرير نقص | لا اعتماد بشري تلقائي |
| الصيانة البرمجية | operations → GitHub | تقرير عطل/مسودة patch أو PR معزول بتفويض | لا shell/SQL حر في الإنتاج ولا deploy ذاتي |
| التشغيل | operations/integrations/backups | health/metrics/dry-run، retry محدود مع موافقة | لا تغيير إعدادات الإنتاج عشوائيًا |
| الأمان والتكلفة | ai/operations | قراءة quotas، تنقيح logs، تنبيه/إيقاف مقيد | لا قراءة secrets أو رفع ميزانية |
الجدول تفصيل وظائف لا إلزام بإضافة 11 workers. يمكن تقديم قدرات المالية والدعم والمكافآت كأدوات مقيدة تحت التنفيذي/التشغيل بحسب RBAC؛ أي أداة مالية كتابة تحتاج قرارًا منفصلًا.

**عقد محرك الأدوات:** catalog allowlist مع schema typed صارم، input validation/limits، actor/scopes/resource state، API/domain service القائمة، نتيجة منظمة قابلة للعرض لا raw sensitive JSON. read-only → dry-run exact payload+expected revision+impact → draft → approval محدد الفعل والحمولة والنطاق والانتهاء → execute محدود idempotent → verify/read-back → audit/result. إذا تغيرت المدخلات أو revision تنتهي الموافقة، لا تنفيذ متعدد المخاطر من نص حر. أداة قراءة أو preview لا تدعي تنفيذًا. سجل actor/tool/request hash/وقت/أثر/نتيجة/سبب رفض/تكلفة؛ فشل التدقيق لا يخفى. job حالة queued/running/succeeded/failed/canceled وتقدم/حدود/retry/cancel مع reconciliation. عدم توجيه الموديل إلى raw DB أو shell أو credentials.
**الواجهة:** في AI Admin قائمة أدوات مع description/scope/cost، نتائج typed بالعربية، زر إظهار preview وسبب رفض/حالة غياب، approve فقط لمن يملك، سجل وlink للمورد. في المركز المعني action سياقي يستعمل نفس المحرك. عمليات بسيطة deterministic Go دون tokens. بدء بتشخيص #369 وإغلاق عيوبه المثبتة قبل إضافة أدوات الكتابة.
**خطوات صغيرة:** (أ) inventory الأدوات الحالية وعقودها وعزلها، (ب) أدوات قراءة/preview للقدرات التي ثبتت، (ج) مسودات قابلة للتراجع، (د) موافقات وأثر كتابة منخفض الخطر فقط، (هـ) job/audit/quotas، (و) QA بالأدوار والأمان. لا تقفز إلى وكيل حر. قبول رفض unknown fields/role/scope/revision/expired approval، إعادة التنفيذ مرة واحدة، لا token bill لعملية حتمية، فشل audit واضح، آثار متطابقة بعد reload.

## AI Gateway والمساعد التعليمي
**المكان:** `/admin-dashboard/ai` لمزودين/سلسلة fallback/اختبار/حصص/استخدام، `/qa` ونتائج السؤال والدرس للمساعد الحالي. لا إنشاء chat engine ثان.
- فصل الطلبات: قراءة تفسير سؤال، اقتراح محتوى، تشخيص إداري، عمليات Go الحتمية. router حسب capability/role/policy/ميزانية، redaction وسياق minimal version-pinned، prompt version/model/provider وسبب fallback. cache بمفتاح يشمل النسخة والنطاق، لا تسريب نتيجة مستخدم. سقوف tokens/requests/job/day/month وفق إعداد معتمد؛ budget reservation ومعالجة فشل provider/retry دون إنفاق مضاعف أو وعد استجابة.
- طالب: شرح وتلميح وتعليم متدرج حسب حالة المحاولة؛ ممنوع إرسال مفتاح في active assessment، لا كشف أسئلة خارج entitlement، لا قرار درجات/ready من النموذج. عند provider unavailable اعرض بديلًا آمنًا أو رسالة؛ لا جواب مخترع. مؤلف: مسودة من AI Context ومصدر ومراجعة بشرية. مدير: أداة حتمية لا تستدعي مزودًا عند عدم الحاجة.
- خطوات: inventory الحالي، router/cost/audit وcache، تحسين context/واجهات الأدوار، safety evaluation وfallback، قبول. حالات timeout/429/quota/cache cross-tenant/prompt injection من ملفات غير موثوقة، رفض أداة دون صلاحية.

## MCP / الربط الخارجي
**المكان:** إعدادات التكاملات `/admin-dashboard/integrations` لإدارة الربط، AI Admin للأدوات، operations للتدقيق. لا ادعاء أن اشتراك ChatGPT/Gemini يغطي API.
- يبدأ read-only adapter للمحرك الموجود، مصادقة فردية، scopes per tool، revocation/rate limit/expiry، capability discovery، مخرجات redacted، تسجيل تدقيق. preview وapproval في مرحلة تالية، ثم كتابة منخفضة المخاطر فقط بعد موافقة؛ لا endpoint عام SQL أو tool list لكل العالم.
- ربط ChatGPT/Claude/Gemini حسب دعم فعلي وقت التنفيذ. لا نشر server خارجي أو secret أو تفعيل وصول حي قبل تفويض وفحص وثائق رسمية. المعرفة المشتركة من الوثائق والعقود الحالية، retrieval مقيد بالملكية؛ لا إرسال سجلات طلاب أو تعليمات التطوير إلى مساعد الطالب.
- قبول: عميل اختبار read-only يرى بيانات مصرح بها فقط، طلب مزور/expired/revoked/cross-scope يرفض، replay write يرفض أو idempotent، audit محفوظ؛ تكلفة/limits قابلة للرصد. لا يتوقف العمل المحلي إذا تكامل خارجي غير متاح؛ صنفه BLOCKED.
