# نقطة استئناف — 1 نوفمبر 2026

## 13 ديسمبر 2026 — تسليم الفريق وفتح ورشة W01 للتشاور

- افتح [السجل الحي](https://github.com/nasef6464/almeaago/blob/docs/plan03-dec12/TEAM_STATUS.md) واقرأ [مهارة الورشة](../../../../.agents/skills/almeaa-team-workshop/SKILL.md) و[بطاقة التسليم](../../../../HANDOVER.md). تحقق من أحدث الفروع والتكليفات قبل أي تغيير.
- راجعنا رأس سمر 18f62eff فوق c371dbaa. محليًا نجحت 72 حزمة Go و7 اختبارات PostgreSQL مختارة وفحص TypeScript. لم نعد تشغيل رحلات المتصفح الست ولم نجد تشغيل Actions للرأس عند الفحص. مراجعة مستقلة جزئية، ولا اعتماد دمج.
- المطلوب الآن التشاور حول حفظ درجة صفر في QR وبقاء مسودة المعلم وإتاحة الاستئناف من القائمة. سجّل الرأيين والقرار والمنفذ والمراجع في السجل. لا تُكرر #459 أو #460. الدليل السابق لـ#420 و#428 محلي. لا تنفيذ للمنتج من هذا السجل وحده.

## 13 ديسمبر 2026 — المحاكيات وظهور الاختبارات #420 و#428 | LOCAL_TESTED / PARTIAL

- **المرجع** تطابق main المحلي وGitHub عند c371dbaa وقت التحقق. الفرعان مستقلان من هذه النقطة، دون دمج أو رفع أو نشر.
- **#420** على fix/mock-access-dec12 عند 028c7916 استبعدنا المحاكيات بلا أسئلة في النسخة المنشورة من الكتالوج وواجهتي المسار والطالب. بعد رفض البدء 403 فقط نستعلم عن سبب الإتاحة ونوضح المتاح بالعربية دون تغيير الاستحقاق. أعاد اختبار PostgreSQL المشكلة ثم نجح بعد الإصلاح. نجح 61 اختبار Go في catalog وapplication و5 اختبارات واجهة Node، وسيناريو Chromium بلوحة الطالب باستجابات محاكاة شمل فشل فحص الإتاحة وثبات مفتاح المحاولة.
- **#428** على fix/visibility-dec12 عند 43cf712c يوضح المحرر حالة النشر والإخفاء ويطلب تأكيدًا قبل إعادة المنشور إلى مسودة. نجح اختباران في Chromium باستجابات محاكاة.
- **عزل المدارس** نجح اختبارا PostgreSQL ببيانات معزولة SchoolAssessmentRBACAndAssignmentPostgres وSchoolWideAssignmentLearnerAudiencePostgres واختبار HTTP المسمى ListOwnerSchoolIDNegativeCrossSchoolAccess. شمل ذلك السماح لطالب المدرسة المؤهل ورفض غير المؤهل.
- **التالي** اختبر من الواجهة بحساب معلم مكلّف وآخر من مدرسة مختلفة، وافحص قائمة الاختبارات ونطاق المعلم والبدء بحساب تجربة فعلي. لا يُستنتج سبب رفض الحساب المستضاف من المحاكاة. أعد الاختبار على نسخة مشتركة قبل اعتماد الدمج. تظل أدلة #459 و#460 أدناه منفصلة.

## 12 ديسمبر 2026 — استلام #459 و#460 معًا | LOCAL_TESTED / PARTIAL

- **النسخة** c371dbaa مع f3ca0463 و80c94270، شجرة git merge-tree --write-tree 2f6c244ed72bffc93cc033dc651c19b20646a735. تصدير محلي معزول، Vite وGo على منافذ اختبار، Redis محلي وقاعدة almeaa_dev الاصطناعية، Chromium بعرض 1440. لم ندمج أو ننشر. GitHub وقت الفحص أظهر 6 حالات ناجحة وواحدة معلقة لـ#459، و4 ناجحة لـ#460.
- **#439** من دخول المدير والقائمة رُفعت صورة اختبار إلى بديل R2 محلي يتحقق من البايتات بالحجم والبصمة. بعد تصحيح غياب رأس SHA256 في البديل نجح PUT وHEAD والإكمال، ثم POST /api/v1/questions دون شرطة أخيرة 201. أعيد فتح LOCAL-459-IMG-A بجلسة جديدة وظهرت الصورة بعرض طبيعي 300. حفظ إصدار العرض رقم 2 عبر الشاشة 200. أثبت ربط questions وquestion_versions وجود صفين بنفس النص ومعرّف الصورة. لا دليل على توجيه Vercel أو تخزين R2 المستضاف من هذه التجربة.
- **#443** من الشاشة حُفظ QA-460-EMPTY-A بلا أسئلة ورفض إرساله للمراجعة 409 برسالة عربية. رفض النشر عبر API أيضًا 409. أعددنا QA-460-LEGACY-A كسجل اصطناعي منفصل وحاكينا حالة قديمة قيد المراجعة بتغيير حالته فقط في قاعدة الاختبار. رفض الاعتماد عبر API 409. بقي الأول draft والثاني pending_review، كلاهما revision=1 بلا نشر.
- **اختبار إيجابي** عبر API بجلستين فعليتين وباستخدام عقود real-stack-walkthrough.mjs أعددنا سؤالين تجريبيين مختلفين عن سؤال الصورة. نجح إنشاء ومراجعة واعتماد ونشر وإتاحة SPEC35-EXAM-QA460A وأُرسلت إجابتان. استجاب التسليم مرتين بنفس المفتاح 200 بنفس النتيجة، وأظهر الربط بين assessment_attempts وassessment_results محاولة ونتيجة واحدة. ظهرت النتيجة 2/2 على شاشة الطالب بالرابط المباشر.
- **حدود الأدوار** قراءة الطالب لنتيجته 200، قراءة مسودة المدير من staff ومحاولة تغيير حالتها واعتماد الاختبار 403. قراءة المسودة والنتيجة بمشرف ومدرب ومعلم غير مكلّفين 403. لا يُستنتج من ذلك نجاح حساب مكلّف أو عزل مدرستين.
- **التالي** ابدأ بـ#428 و#420 من قائمة المستخدم الفعلية، بحساب مكلّف وحساب من مدرسة أخرى، وأعد فحص الظهور والتعديل ومحاولة الطالب على المقاسات المتبقية. احتفظ بالفصل بين الإثبات المحلي والمستضاف والقبول المستقل. اختبارات البرمجيات فقط، دون إعداد دورات أو رفع محتوى إنتاجي. الخادم الرئيسي المحلي بقي على main.

## 12 ديسمبر 2026 — إصلاحان برمجيان محليان | LOCAL_TESTED

- **الجدولة** fix/plan-empty-feedback-dec12 عند 3f4d3ff6 بعد 827f25b7. كشف اختبار PostgreSQL معزول أن الفرز بالساعة يضع 00:15 قبل 23:45 عند التفاف الوقت ضمن يوم الخطة. استُخدم ترتيب التوليد داخل اليوم. نجحت 9 اختبارات TestStudyPlan في application وrepository/postgres. لم تتغير سياسة التوزيع أو تواريخ المهام. المتبقي اختبار العرض عبر المتصفح لنفس الحالة.
- **أدوات المدير** على c371dbaa نُفّذت من واجهة Chromium محلية 8 أدوات قراءة ومعاينة واحدة. أكد سجل ai_interactions أنها غير مدفوعة وبصفر توكن للمزود. رفض الخادم قائمة الأدوات وتنفيذ ops.readiness للطالب 403. لا يعمم ذلك على كل الأدوار أو أدوات التوليد.
- **واجهة المساعد** fix/copilot-feedback-dec12 عند 12162f48 على أساس c371dbaa. فشل اختبار ai-assistant.spec.ts قبل الإصلاح ببقاء نتيجة قديمة بعد خطأ 503. أُزيلت مع بداية التشخيص أو تشغيل الأداة. نجح اختبارا AI admin بمحاكاة مع تحذيرات اتصال للإشعارات، وtsc -b. ثبُت على الخادم المحلي ظهور ops.readiness ثم اختفاء النتيجة بقطع الاتصال ونجاح معاينة إعادة الضبط بعد عودته دون تنفيذ إعادة الضبط.
- **المتبقي** مراجعة مستقلة وفحوص الفروع قبل الدمج. لم يُرفع الفرعان ولم يتغير main. تابع استلام #459 و#460. التخصصات حسب نطاق الملفات. أعد استخدام دليل نفس الإصدار والبيئة عند ثبات الأثر، وأعد الاختبار للجزء المتغير ومستهلكيه. أمر الاستئناف يقرأ أول مدخل، ومرجع الترتيب [Plan03](../../03_EXECUTION_AND_HANDOFF_PLAN_AR.md).

## 12 ديسمبر 2026 — برمجيات فقط | فحص الجدولة ومساعد الإدارة

- استأنف من [أولوية المالك](../../03_EXECUTION_AND_HANDOFF_PLAN_AR.md). لا إعداد دورات أو إنتاج محتوى. كل التجارب محلية بحسابات اصطناعية. بقي main عند c371dbaa. تعديلات الخطة وفرع التطبيق منفصلان.
- **REAL LOCAL** فتح المدير من القائمة مراكز المساعد والتكاملات والتشغيل والاختبارات. شُغّل تشخيص جاهزية الخدمات في /admin-dashboard/ai، استجاب مسار copilot بحالة 200 وأبلغ fallback_only مع صفر مزودين. التشخيص المحلي لا يثبت التوليد أو كل الأدوات التسع. نجح 16 اختبار Go بمرشح Copilot|StudyPlan|Intervention|SelfQuiz|EmptyAssessment في ai/application وai/transport/http وlearning/application وassessment/application.
- **دليل العيب** فتح مستخدم تجريبي «خططي» من /dashboard. POST أعاد 201 مع 45 دقيقة. بقيت الخطة active بعد القراءة ومعها صفر صفوف في study_plan_items، رغم رسالة توليد الجدول. فشل اختبار رسالة الخطة الفارغة قبل التصحيح.
- **LOCAL_TESTED** فرع fix/plan-empty-feedback-dec12 عند 827f25b7. فرّقنا بين خلو الخطة وخلو الفترة وحفظ جدول فعلي. نجح tsc -b و8 اختبارات متصفح بمحاكاة في study-plan-scope-retry وlearning-study-plans وlearning-school-interventions. ظهرت تحذيرات اتصال محلية لخدمات جانبية في المحاكاة. تجربة فعلية مستقلة عن المحاكاة على واجهة الفرع وخادم main، تحديث PATCH 200 ثم استرجاع 46 دقيقة وصفر مهام من PostgreSQL، ورسالة صحيحة بعد التحديث وفحص العرض عند 390 و820 و1440. لم نغيّر الخوارزمية. لم يُرفع أو يدمج أو ينشر الفرع ولم يُقبل مستقلًا.
- تأكد أيضًا إنشاء خطة محلية جديدة في مسار ثان برسالة الخلو الصحيحة واستجابة POST 201. التالي مراجعة الإصلاح على بيانات ذات مهام فعلية، ثم الاستمرار في #459 و#460. راجع صلاحيات أدوات المساعد والمعاينة دون تفعيل خارجي. لا تعتبر شاشة الجدولة اعتمادًا لبحوث العمليات.

## 12 ديسمبر 2026 — مطابقة V2.1 الأصلية مع Plan03 | PARTIAL

- [مدخل الخطة](../../03_EXECUTION_AND_HANDOFF_PLAN_AR.md) يجمع 12 مجالًا و6 مراحل و3 عروض للمالك. هذه مسودة محلية في docs/plan03-dec12، تنتظر المراجعة المستقلة. لا تغييرات على التطبيق أو الإنتاج بهذه الجولة.
- أساس الفحص c371dbaa. راجع الحالة الحية قبل التنفيذ. فُحصت 28 تذكرة و25 حالة دمج و34 نسخة عمل و28 مهارة. ظهرت تغييرات محلية أو ملفات غير متتبعة في خمس نسخ، دون تعديلها. سجّل حدود ملكية الملفات قبل المتابعة. لم تثبت المطابقة التفصيلية لكل متطلب أو قبول كل دور.
- **التالي** استلم #459 و#460 معًا للاختبار المحلي، واختبر الظهور والمحاكاة بعدهما. دليل المسودة النصية على main في مدخل «تشغيل main» أدناه. راجع حماية main وتغطية تغييرات Go ضمن QUALITY-IMPACT، والاستعادة ضمن #414. تحت #458 تطابق محتوى 074 و087 ولا يظهر أيهما في main. لا تطبيق أو تفعيل قبل تسوية سجل الترحيلات ومراجعة مستقلة.

## 12 ديسمبر 2026 — توحيد عروض الاستلام في ثلاث رحلات | التخطيط

- راجع أعلى [Plan03](../../03_EXECUTION_AND_HANDOFF_PLAN_AR.md) لنتائج الاستلام الثلاث ومعايير المثال التعليمي. تضم الخريطة 28 تذكرة في 12 نطاقًا. نبدأ بأعمال القياس والحماية والمراجعة من أول رحلة، ونحافظ على القبول المستقل لكل وظيفة.
- آخر دليل تشغيلي في المدخل التالي يخص المسودة النصية على c371dbaa. لا يتغير تصنيف PARTIAL بتحديث الخطة. التالي استلام #459 و#460 على رؤوسهما الحالية ثم متابعة الظهور والمحاكاة #428 و#420. تحقق من الفروع والأدلة وشرط #458 أولًا.

## 12 ديسمبر 2026 — تشغيل main محليًا واختبار مسودة المدير | PARTIAL

- **المزامنة** تطابق main المحلي مع GitHub عند c371dbaa بعد fast-forward من 252247aa. تعليمات المراجعة على docs/plan03-dec12 محليًا. لم يدخل #459 أو #460 إلى النسخة المشغلة. راجع الرؤوس قبل الاستئناف.
- **البيئة** نجح بناء Go للخادم والعامل وأداتي الترحيل والبذر، وnpm ci ثم npm run build في apps/web مع تحذير حجم الحزم. أعيد ملف sitemap.xml الناتج عن البناء إلى أصله. PostgreSQL 18.6 مستقل (83 ترحيلًا حتى 000086) وحسابات seed اصطناعية وRedis. بعد إعادة التشغيل أعاد GET /health/ready عبر Vite حالة ready. لا تعتمد على سكربتات جهاز بعينه خارج هذه النسخة.
- **#439 | REAL LOCAL** من جلسة Chromium بعرض 1440 دخل مدير تجريبي من /login ثم فتح مركز بنك الأسئلة من لوحة الإدارة. أنشأ سؤالًا مقاليًا نصيًا LOCAL-DEC12-01 في القدرات ← الكمي ← الأعداد والعمليات. POST /api/v1/questions/ أعاد 201. ظهر السؤال دون فلتر في جلسة جديدة وطابق النص بعد الفتح. أكدت قراءة questions سجلًا واحدًا، draft، current_version=1. لا يثبت هذا توجيه Vercel أو مسار #459 بلا شرطة.
- **التالي** على شجرة الإصلاحين المعزولة اختبر السؤال المصور وتحرير الإصدار والصلاحيات ثم #443 كما في [Plan03](../../03_EXECUTION_AND_HANDOFF_PLAN_AR.md). تبقى المقاسات الأخرى والقبول المستقل مفتوحة. راجع [عقد المراجعة](../../OWNER_BATCH_DELIVERY_CONTRACT_AR.md#functional-review).

## 12 ديسمبر 2026 — مراجعة وظيفية #439 و#443 | PARTIAL

- **النسخة** اختبارات آلية على تصدير Git نظيف للشجرة المشتركة 2f6c244ed72bffc93cc033dc651c19b20646a735 من #459 و#460 على c371dbaa. راجع الرؤوس قبل الاستئناف. [معايير المراجعة](../../OWNER_BATCH_DELIVERY_CONTRACT_AR.md#functional-review) و[دليل المساهمة](../../../../CONTRIBUTING.md).
- **#439 — شاشة المدير | MOCKED** من apps/web شُغّل Playwright على question-section-create.spec.ts وquestion-bank-admin.spec.ts في Chromium. نجحت 28 من 28، منها تغيير المادة وتصفير القسم وحفظ المسودة وإعادة المحاولة. الدخول المباشر واعتراض الطلبات لا يثبتان الدخول من القائمة. سجّل Vite رفض اتصال 127.0.0.1:8080 لطلبات منها الخطوط وتفاصيل سؤال والإشعارات. لا ننسب ذلك إلى عيب إنتاج.
- **#439 — التخزين** نجحت 7 حالات في `go test ./internal/questionbank/transport/http -run ^TestAuthoringAnswerPersistenceHTTPPostgres$ -count=1 -v` مع QUESTIONBANK_PERSISTENCE_DB_TEST=1 على PostgreSQL معزول بمنفذ 55439 وفق قيود الاختبار. ثبتت إعادة القراءة وعدم حفظ الإجابة غير الصالحة. استُخدم httptest داخل Go، فمسار المتصفح والتوجيه الخارجي غير مثبتين. أُوقف الخادم المؤقت.
- **#443 — منطق الانتقال ورسالة HTTP** نجح `go test ./internal/assessment/application ./internal/assessment/transport/http -count=1`، بما فيه منع إرسال الفارغ واعتماده والسماح بالحالتين مع سؤال. لم نختبر من الواجهة ثبات المسودة أو اعتماد سجل قديم فارغ أو إكمال الطالب للاختبار.
- **التالي | UNVERIFIED** شغّل الخدمات المحلية معًا. من دخول المدير والقائمة أنشئ سؤالًا مصورًا ثم أعد فتحه وعدّله وتحقق من الأدوار. اختبر مسودة فارغة وسجلًا قيد المراجعة منفصلًا، ثم انشر اختبارًا صالحًا وتابع من حساب الطالب إلى النتيجة حسب [Plan03](../../03_EXECUTION_AND_HANDOFF_PLAN_AR.md). لا تستخدم إنشاء السؤال أو بدء المحاولة عبر API في real-stack-walkthrough.mjs كإثبات لتفاعل المستخدم. القبول المستقل مفتوح.

## 12 ديسمبر 2026 — استلام #439 و#443 | التخطيط جاهز والقبول الوظيفي مفتوح

- **تسليم المساهمة** ابدأ من [دليل المساهمين والمراجعين](../../../../CONTRIBUTING.md). في طلب «راجع» افحص الإصدار المحدد وقدّم النتيجة دون تعديل. في طلب «كمّل» استأنف أول دليل ناقص بعد التحقق من الحالة الحالية.

- **نطاق Codex** تحديث [Plan03](../../03_EXECUTION_AND_HANDOFF_PLAN_AR.md) وهذه النقطة على docs/plan03-dec12 من origin/main عند c371dbaa. مسار resume ومهارتا almeaa-agent-context-evaluation وalmeaa-engineering-method لتثبيت المصدر والملكية ومعايير التسليم. سجلّا الفجوات والتحقق يحملان أدلة تاريخية، ولم تُعدّل نتائج الاختبارات.
- **لقطة GitHub** 28 تذكرة وطلبا دمج مفتوحان. [#459](https://github.com/nasef6464/almeaago/pull/459) عند f3ca0463 يصحح مسار إنشاء السؤال. نجحت فحوص Actions الستة، وحالة Vercel كانت PENDING. [#460](https://github.com/nasef6464/almeaago/pull/460) عند 80c94270 يرفض مراجعة واعتماد الفارغ. نجحت الفحوص الأربعة المعروضة بما فيها Vercel. أعد قراءة الحالات قبل التسليم.
- **الدليل المحلي** الأصل المشترك c371dbaa. أنتج `git merge-tree --write-tree f3ca0463 80c94270` الشجرة 2f6c244ed72bffc93cc033dc651c19b20646a735 بلا تعارض. لم نشغّل التطبيق أو اختبارات التكامل في جولة التخطيط. ما ورد في وصف الطلبين دليل من المنفذ يحتاج مراجعة مستقلة.
- **الخطوة التالية** ثبّت أحدث الرؤوس والملكية، ثم اختبر الشجرة المشتركة في بيئة محلية معزولة حسب بطاقة الدفعة أعلى الخطة. ابدأ بالمدير وإنشاء سؤال مصوّر وإعادة فتحه، ثم صلاحيات المدرب والمشرف واختبار المدرسة من المسودة لمحاولة الطالب. لا تعد كتابة الإصلاحين. افحص حالة التوجيه المعلّقة قبل إغلاق #439.
- **قيد الترحيلات** يعرّف [المشغّل المحلي](../../../../cmd/migrate/main.go) public.almeaa_local_migrations ويقيّد الاتصال بالمضيف المحلي. آخر ملف في الأساس 000086. المرشح 087 في #458 يحتاج تسوية. لم تُفحص قاعدة الإنتاج أو النسخ في هذه الجولة. إفادة الست ساعات في الملخص تاريخية.

## 5 ديسمبر (تحديث تنفيذي 5) — إغلاق المواصفة 35 بالكامل وملاحظات PR #373 (VERIFIED محليًا)

- **إغلاق فجوات المواصفة 35 وملاحظات المراجعة المستقلة على PR #373:**
  - **رفع PDF حقيقي وربطه بالوسائط:** دعم `UploadLibraryDocument` (`library_document`، `application/pdf`) في `internal/media` مع `R2_ENDPOINT` للبيئة المحلية المعزولة، وإضافة رفع PDF الفعلي من [`LibraryEditorPanel.tsx`](apps/web/src/features/content/components/LibraryEditorPanel.tsx)، واسترجاع رابط الأصل `primary_asset` عبر `COALESCE(NULLIF(li.external_url, ''), a.public_url, '')` مع حجبه في `applyLibraryAccess` لغير المستحقين والزوار.
  - **ترتيب الملفات وتوافق العملاء وOpenAPI:** إضافة `PUT /api/v1/library/collections/{collectionId}/items` لترتيب الملفات داخل القسم (`sort_order`) مع واجهة `↑/↓` وحفظ الترتيب في [`ContentAdminPage.tsx`](apps/web/src/features/content/pages/ContentAdminPage.tsx)، وحفظ قيمتي `showLibrary` و`collectionIds` عند إغفالهما من عملاء أقدم، وإعادة ضبط `libraryCollectionId` عند تغيير النطاق، وإظهار خطأ التحميل وزر `إعادة المحاولة` خارج شرط `hasMore` في [`LearningSpacePage.tsx`](apps/web/src/features/learning/pages/LearningSpacePage.tsx)، وتوثيق العقود في [`openapi.yaml`](api/openapi/openapi.yaml).
  - **تحصين الاختبار الحقيقي الدائم (`real-stack-walkthrough.mjs`):** تقييد التنفيذ على loopback فقط، وقراءة بيانات الاعتماد من البيئة، والتحقق من العناوين والأدوار الفعلية ورفض الأخطاء غير المتوقعة.
- **التحقق الفعلي المحلي:**
  - اختبار التكامل الحقيقي على PostgreSQL 18.6 (`TestSharedLibraryCollectionsPostgresIntegration` في `internal/content/transport/http`): **PASS (`1.52s`)** شاملًا رفع PDF عبر presign/PUT/complete، والأقسام الزرقاء والحمراء، و3 ملفات PDF بترتيب صريح، والرفض cross-scope (`409`)، وحجب URL المقفل لغير المستحق، وإتاحة المستحق، وتبديل `showLibrary` دون تعطيل التدريبات.
  - رحلة Chromium الكاملة (`npm run e2e:real-stack`): **PASS (exit 0)** شاملًا رفع PDF من `LibraryEditorPanel`، وترتيب 3 ملفات من الواجهة، والتحقق عبر التدريبات والاختبارات والمحاكيات والمكتبة وتحميل بايتات `%PDF-1.4` وحجب الرابط المقفل، وإعادة التسمية، وفحص مسارات الإدارة الـ 16 عند `390/820/1440px`، ودور المدرب `coach@almeaa.com` (`403` على كتابة البنوك)، مع `0` أخطاء `pageerror` أو `console` أو `500` أو `404`.
- **الخطوة التالية:** استكمال المتبقي من مصنع الأسئلة (`#368`: حفظ الأصل طويل المدى، وجودة القص دون فقد، والرحلة المتكاملة للوسائط)، ثم متابعة `Plan03` حسب الاعتماديات، مع بقاء `PR #346` معزولًا لـ Codex.

## 5 ديسمبر (تحديث تنفيذي 4) — اعتماد المواصفات 23–35 + تثبيت الاختبار الحقيقي الدائم + المواصفة 35 (التصنيفات المشتركة والمكتبة)

- **المرجعية والخطوات المعتمدة:**
  - دمج **PR #370** (بوابة قبول الرحلات الحقيقية في `AGENTS.md`) و**PR #371** (الوثائق `23–35` شاملةً مخططات الشاشات والأزرار والربط والمكتبة المشتركة) و**PR #372** (الاختيار المباشر للنطاق داخل `إدارة البنوك` وإصلاح `cmd/seed`).
  - تشغيل فحوص `agent-toolchain.mjs doctor` / `resume` و`skill-router.mjs --check` (`28/28` مهارة، `13/13` اختبار أداة).
- **تثبيت الاختبار المحلي الحقيقي وملاحظات PR #372:**
  - إضافة [`real-stack-walkthrough.mjs`](apps/web/tests/e2e/real-stack-walkthrough.mjs) مع أمر `npm run e2e:real-stack` لاختبار البيئة المحلية الحقيقية المتكاملة (PostgreSQL 18.6 معزول + Redis + Go `cmd/api` + Vite + Chromium).
  - توسيع [`cmd/seed/main.go`](cmd/seed/main.go) ليشمل المواد والمهارات وعقد المدرسة (`school_contracts` + `school_contract_modules`) ونطاق المدرب وصلاحياته (`content_trainer_path_scopes` / `content_trainer_subject_scopes` / `content_trainer_permissions`).
  - إغلاق ملاحظات PR #372 في `QuestionCollections.tsx` و`QuestionBankAdminPage.tsx`: إعادة ضبط `page: 1` عند تغيير النطاق، وإظهار حالات التحميل والخطأ وزر `إعادة المحاولة`، وفحص التجاوب `390 / 820 / 1440px`.
- **تنفيذ المواصفة 35 (التصنيفات المشتركة والمكتبة الرقمية):**
  - إضافة الترحيل [`000080_shared_collections_library.up.sql`](migrations/000080_shared_collections_library.up.sql): حقل `show_library` على `question_collections`، وقيد النطاق `(id, path_id, subject_id)` على `library_items`، وجدول العضوية المستقلة `library_collection_members` مع `sort_order`.
  - دعم `showLibrary` في `internal/questionbank` (بما فيها `CollectionCatalog` لـ `surface=library`)، ودعم `collectionIds` والفلترة بـ `collectionId` والوصول المستقل في `internal/content` و`LibraryEditorPanel` و`ContentAdminPage` و`LearningSpacePage`.
- **التحقق الفعلي المحلي:**
  - تشغيل `npm run e2e:real-stack` بنجاح كامل على البيئة المحلية الحقيقية: إنشاء وتعديل وإعادة تسمية وحفظ البنك، وربط ملف PDF معتمد بقسم `الأقسام الزرقاء` وإتاحة `المكتبة` ثم ظهوره وفلترته في حساب الطالب `student@almeaa.com`، وفحص مسارات الإدارة الـ 16 عند `390/820/1440px`، والتحقق من حساب المدرب `coach@almeaa.com` وحجب `POST /api/v1/questions/collections` عنه (`403`)، مع `0` أخطاء `pageerror` أو `500` أو `404`.
- **الخطوة التالية:** استكمال متبقي `T5` (إدخال PDF متعدد الصفحات وقابلية الاستئناف وحفظ الأصل طويل المدى) ثم متابعة `Plan03` حسب الاعتماديات، مع بقاء `PR #346` معزولًا لـ Codex.

## 5 ديسمبر (تحديث تنفيذي 3) — دمج PR #369 (توسيع أدوات AdminCopilot التشخيصية)

- **المدمج على `main` (`39b7c3f2`):**
  - **[PR #369](https://github.com/nasef6464/almeaago/pull/369)** (`39b7c3f2`):
    - **توسيع أدوات `AdminCopilot` المقيدة (`copilot_tools.go`):** رفع الكتالوج من `6` إلى `9` أدوات حتمية بتكلفة AI = صفر بإضافة:
      - `ops.observability.snapshot` (`read`): قراءة لقطة الأداء وأخطاء `5xx` المنقحة والذاكرة من خدمة `Operations`.
      - `ops.integrations.status` (`read`): قراءة حالة التهيئة والتفعيل للتكاملات الخارجية دون كشف أي أسرار.
      - `ai.interactions.recent_errors` (`read`): استخلاص آخر أخطاء وتعثرات (`error`/`fallback`) من سجل `ai_interactions` بحد أقصى `20` ودون نصوص أو بيانات شخصية.
- **التحقق الفعلي المحلي وCI:**
  - محليًا على PostgreSQL 18.6 معزول (`127.0.0.1:55494`): `TestAdminCopilotToolsPostgresIntegration` (**PASS `12.83s`** لـ `6` أدوات تشمل الأدوات الثلاث الجديدة وحفظ سجلات `ai_interactions`)، و`go test ./internal/ai/application/... ./internal/ai/provider/... ./internal/ai/transport/http/...` (**PASS**)، و`go vet ./internal/ai/...` (**PASS**).
  - بوابات GitHub CI على PR #369: `backend` (`1m8s`), `database` (`4m8s`), `overlap` (`18s`), `Vercel Preview Comments` (**PASS**)، و`Vercel` (`Canceled by Ignored Build Step` لعدم تأثر `apps/web/`).
- **الخطوة التالية:** الانتقال إلى الشريحة المستقلة التالية في خطة التطوير الشامل (`Plan03`: شرائح **Content/Video Studio** أو **T0–T7 / RW0–RW7** الجاهزة)، مع بقاء `PR #346` معزولًا لـ Codex.

## 5 ديسمبر (تحديث تنفيذي 2) — دمج PR #368 (إغلاق ملاحظات PR #367 + تشغيل اختبارات PostgreSQL في Database CI)

- **المدمج على `main` (`4d33c905`):**
  - **[PR #368](https://github.com/nasef6464/almeaago/pull/368)** (`4d33c905`):
    - **حفظ بصمة الأصل وإحداثيات القص والتحقق من WebP (`QuestionPageCropper.tsx`):** حساب `sourcePageSha256` وأبعاد الأصل (`sourcePageWidth`, `sourcePageHeight`) وإحداثيات `cropRect` وفحص ترويسة `RIFF....WEBP` الفعلية (`VP8L` -> `webp_lossless` أو `webp_q100_verified`) وإرسالها في `sourceMeta` دون ادعاء lossless بلا إثبات.
    - **الموثوقية والتزامن والمدخلات (`QuestionPageCropper.tsx` + `QuestionImportPanel.tsx`):** التحقق من الأعداد الصحيحة (`Number.isSafeInteger`)، معالجة خطأ فك تشفير الصورة، إضافة `setPointerCapture` / `onPointerCancel` وإبقاء حاوية الجوال قابلة للتمرير، ومنع الرفع المتزامن عبر `uploadLockRef` + إلقاء خطأ عند الانشغال حتى لا يزداد رقم السؤال دون رفع فعلي.
    - **تفعيل اختبارات PostgreSQL في `Database CI` (`.github/workflows/database.yml`):** إدراج مسار `internal/questionbank/transport/http/**` وخطوات `go test` الصريحة لاختبارات `TestImportServiceWebPBatchPostgresRoundTrip` و`TestImportHTTPMediaEndToEndPostgres` و`TestAdminCopilotToolsPostgresIntegration` و`TestObservabilityHTTPPostgresIntegration`.
- **التحقق الفعلي المحلي وCI:**
  - محليًا على PostgreSQL 18.6 معزول (`127.0.0.1:55495`): نجاح الاختبارات الأربعة كلها (`20.92s`, `15.90s`, `17.01s`, `21.58s`) مع إثبات حفظ واسترجاع `sourcePageSha256` و`cropRect` و`cropEncoding` من `question_versions.source_meta`، ونجاح `go vet ./...`.
  - `question-bank-admin.spec.ts` (الاختبار 22 المحدث بصورة PNG `120×80` متعددة المناطق، وسحب المؤشر الفعلي، ومسار `uploadRequired: true -> PUT -> complete -> dryRun -> write`، وخطأ فك التشفير، وفحص RTL التفاعلي عند `390/820/1440`): **PASS (`14.1s`)**.
  - بوابات GitHub CI على PR #368: `backend` (`1m1s`), `database` (`4m13s` فعليًا على PostgreSQL 18), `frontend` (`1m3s`), `e2e (1..3)` (`9m25s`, `9m11s`, `5m33s`), `overlap` (`21s`), `Vercel Preview Comments` (**PASS**).
- **الخطوة التالية:** الانتقال إلى الشريحة المستقلة التالية في خطة التطوير الشامل (`Plan03`: توسيع **AdminCopilot** بأدوات تشخيصية/مسودات مقيدة إضافية أو شرائح **T0–T7 / RW0–RW7** الجاهزة)، مع بقاء `PR #346` معزولًا لـ Codex.

## 5 ديسمبر (تحديث تنفيذي 1) — دمج PR #367 (استوديو معاينة الصفحات وقص الأسئلة WebP)

- **المدمج على `main` (`3955ace1`):**
  - **[PR #367](https://github.com/nasef6464/almeaago/pull/367)** (`3955ace1`):
    - **مكوّن قص الصفحات التفاعلي (`QuestionPageCropper.tsx`):** معاينة صفحة الأسئلة وقص كل سؤال بدقة الأبعاد الطبيعية عبر السحب بالمؤشر أو إحداثيات `X/Y/W/H`، مع الترميز المباشر إلى `image/webp` (فشل مغلق دون تراجع لملف غير محوّل)، والترقيم التلقائي للسؤال التالي، وتحرير `ObjectURL` عند الإغلاق.
    - **توحيد مسار الرفع (`QuestionImportPanel.tsx`):** توحيد الرفع الدفعي وقص الصفحة عبر `uploadFilesToBatch` لإصدار الرموز القياسية `QDR-QNT-{doc}-P{p3}-Q{q2}` و`{doc}-PDF{pdf3}-P{p3}-N{q2}` و`skillLinks: [{ skillId, relationType: 'main' }]`.
- **التحقق الفعلي المحلي وCI:**
  - `tsc -b && vite build` (**PASS**) + `tests/e2e/question-bank-admin.spec.ts` (**22/22 PASS** متضمنًا قص الصفحة إلى WebP، والترقيم التلقائي `12 -> 13`، ورفض `W=0` قبل `presign`، وفحص RTL عند `390/820/1440` بدون overflow).
  - بوابات GitHub CI على PR #367: `frontend` (`55s`)، `overlap` (`19s`)، و`e2e (1..3)` (**PASS** مع تخطي `backend`/`database` غير المتأثرة تلقائيًا).
- **الخطوة التالية:** الانتقال إلى الشريحة المستقلة التالية في خطة التطوير الشامل (`Plan03`: أدوات **T0–T7** أو **RW0–RW7** أو توسيع **AdminCopilot / Content Studio**)، مع بقاء `PR #346` معزولًا لـ Codex.

## 4 ديسمبر (تحديث تنفيذي 5) — دمج PR #366 (تشغيل دفعات استيراد الأسئلة ومراجعة كل عنصر والتراجع)

- **المدمج على `main` (`48d8a280`):**
  - **[PR #366](https://github.com/nasef6464/almeaago/pull/366)** (`48d8a280`):
    - **إصلاح معالج Go (`import_handler.go`):** فك تمرير `allowRepeatedImages` و`collectionIds` داخل `importBatch` بدل إسقاطهما أو رفضهما بـ `400 DisallowUnknownFields`.
    - **عمليات الدفعة والتخصيص لكل سؤال (`questionbank-client.ts` + `QuestionImportPanel.tsx`):** ربط `getImportBatch` (`GET /import-batches/{batchId}`) و`rollbackImportBatch` (`POST /import-batches/{batchId}/rollback`)، وإضافة جدول مراجعة وتعديل كل سؤال منفردًا قبل الفحص (`correctOptionIndex`، `difficulty`، `skillId`، وحذف العنصر).
- **التحقق الفعلي المحلي وCI:**
  - `TestImportHTTPMediaEndToEndPostgres` (**PASS** `23.65s` على PostgreSQL 18.6 معزول `127.0.0.1:55496`: `presign -> PUT -> complete -> allowRepeatedImages -> dryRun -> write -> get batch -> 403 student rollback -> 200 admin rollback`)، و`go test ./internal/questionbank/application/... ./internal/questionbank/domain/...` (**PASS**)، و`go vet ./internal/questionbank/...` (**PASS**).
  - `tsc -b && vite build` (**PASS**) + `tests/e2e/question-bank-admin.spec.ts` (**PASS** متضمنًا الاختبار 21 لتخصيص كل سؤال وفحص الدفعة والتراجع + إعادة تشغيل الاختبار 1 `PASS`).
  - بوابات GitHub CI على PR #366: `backend` (`1m6s`)، `frontend` (`41s`)، `overlap` (`19s`)، `e2e (1..3)` (**PASS**).
- **الخطوة التالية:** الانتقال إلى الشريحة المستقلة التالية في خطة التطوير الشامل (`Plan03`: أدوات **T0–T7** أو **RW0–RW7** أو تكامل استوديو المحتوى/الإدارة) مع الحفاظ على `PR #346` لـ Codex.

## 4 ديسمبر (تحديث تنفيذي 4) — اعتماد PR #364 وPR #365 (Local First / Cloud Last + ترشيد CI/Vercel + إغلاق ملاحظتي PR #361)

- **المدمج على `main` (`16d6b447`):**
  - **[PR #364](https://github.com/nasef6464/almeaago/pull/364)** (`cb0bb2d1`): اعتماد سياسة **Local First / Cloud Last** في `AGENTS.md` لجميع الوكلاء.
  - **[PR #365](https://github.com/nasef6464/almeaago/pull/365)** (`16d6b447`):
    - **تفعيل القواعد المحلية:** تحديث `.agents/rules/antigravity-execution-standard.md` لربط بيئة Antigravity بسياسة `AGENTS.md` و`AGENT_LOCAL_ACTIVATION.md`، مع نجاح فحوص `doctor` (`28` مهارة، `0` مشاكل)، `skill-router --check` (`28/28`)، و`node --test` (`13/13`).
    - **ترشيد GitHub CI وVercel:** إزالة مسارات `docs/**` من `backend.yml` و`database.yml` و`frontend.yml` و`frontend-e2e.yml`، وإضافة مسار خفيف `.github/workflows/docs-engineering-ci.yml` (`7s`)، وتفعيل `cache` لـ Go وnpm، وإضافة `ignoreCommand` في `apps/web/vercel.json` (ثبت عمليًا بـ `Canceled by Ignored Build Step` عند تعديل ملفات غير `apps/web/`). كما أُدرجت حزم `questionbank/ai/operations` في `database.yml`.
    - **إغلاق ملاحظتي المراجعة على PR #361:** جعل `convertQuestionImageToWebP` يفشل بشكل مغلق (`failClosed`) لـ `question_import_image` دون أي رجوع للملف الأصلي في `catch`، وإضافة اختيار المهارة الرئيسية وتوليد `skillLinks: [{ skillId, relationType: 'main' }]` في `QuestionImportPanel.tsx` و`QuestionBankAdminPage.tsx`.
- **التحقق الفعلي المحلي وCI:**
  - `TestImportHTTPMediaEndToEndPostgres` (**PASS** `18.59s` محليًا على PostgreSQL 18.6 معزول `127.0.0.1:55497` + مخزن كائنات محلي: `presign -> PUT -> complete -> 403 student -> dryRun PASS -> write IMPORTED -> 409 duplicate`).
  - `question-bank-admin.spec.ts` (**20/20 PASS** متضمنًا اختبار فشل ترميز WebP بدون استدعاء `presign`) و`tsc -b && vite build` (**PASS**) و`go vet ./internal/questionbank/...` (**PASS**).
  - بوابات PR #365 على GitHub CI: **10/10 PASS** (`backend`, `database`, `frontend`, `e2e (1..3)`, `engineering-contracts`, `overlap`, `Vercel Preview Comments`, `Vercel`).
- **الخطوة التالية:** البدء في الشريحة المستقلة التالية من خطة التطوير الشامل (`Plan03`: واجهة فحص/تراجع دفعات استيراد الأسئلة ومراجعة كل عنصر في `QuestionImportPanel` أو شريحة `T0–T7` / `RW0–RW7` الجاهزة) مع الحفاظ على `PR #346` لـ Codex.

## 4 ديسمبر (تحديث تنفيذي 3) — دمج PR #360 و#361 و#362 و#363 والتحقق الفعلي على Go + PostgreSQL المعزول

- **المدمج على `main` (`133618ae`):**
  - **[PR #360](https://github.com/nasef6464/almeaago/pull/360)** (`cd3f8d5d`): لوحة المراقبة الحية **Observability** (`GET /api/v1/operations/observability`) + عدادات HTTP وأزمنة `p50/p95/p99` والذاكرة والـ Goroutines.
  - **[PR #362](https://github.com/nasef6464/almeaago/pull/362)** (`fbc0d10c`): نزاهة الإحالات (**RW0** — فصل رابط الإحالة التجريبي/غير المدعوم عن الكوبونات الحقيقية).
  - **[PR #361](https://github.com/nasef6464/almeaago/pull/361):** مصنع رفع صور الأسئلة الدفعي (**WebP Lossless -> R2** + منشئ `manifest` القياسي `QDR-QNT-{doc}-P{p3}-Q{q2}` و`{doc}-PDF{pdf3}-P{p3}-N{q2}` + التحقق من الحد الأقصى `100` وحفظ العناصر تدريجيًا).
  - **[PR #363](https://github.com/nasef6464/almeaago/pull/363)** (`133618ae`): إغلاق ملاحظات المراجعة المستقلة على **PR #359** و**PR #360**:
    - تقييد `params` لكل أداة في `AdminCopilot` (`ops.audit.recent` يقبل `limit` الصحيح `1..20` و`status` فقط)، وفشل مغلق عند فشل كتابة سجل التدقيق (`InsertInteraction`)، وتوضيح أن `dry_run_reset` يعيد تصفير جميع المزودين ولا يملك زر موافقة مباشرًا في المساعد، وعرض ملخص منظم بدل JSON الخام في `AiAdminPage.tsx`.
    - نقل `metrics.Middleware` قبل `middleware.Recoverer` لعدّ الـ `panic` المسترد كـ `5xx` مع `inFlight = 0`، وتمرير مثيل `HTTPMetrics` مشترك بين `operations` و`httpserver`، واستخلاص نمط المسار من `chi.RouteContext` دون تسريب معرفات خام، وحساب نسبة الخطأ على الطلبات المكتملة، وإضافة `Cache-Control: private, no-store`.
- **التحقق الفعلي على Go + PostgreSQL 18.6 معزول (`127.0.0.1:55498`، 76 ترحيلًا):**
  - `TestImportServiceWebPBatchPostgresRoundTrip` (**PASS** `31.11s`): `DryRun -> Write IMPORTED -> DB readback`.
  - `TestObservabilityHTTPPostgresIntegration` (**PASS** `16.84s`): `panic -> 500 -> /observability` مع `Cache-Control: private, no-store` وتقنيع المسار `/items/{id}/panic`.
  - `TestAdminCopilotToolsPostgresIntegration` (**PASS** `18.27s`): تنفيذ أدوات `read`/`dry_run` + رفض `limit=1.5` + حفظ 3 سجلات `ai_interactions` في PostgreSQL.
  - `go vet ./...` (**PASS**)، `question-bank-admin.spec.ts` (`19/19`), `ai-assistant.spec.ts` (`7/7`), وجميع بوابات CI على PR #361 وPR #363 (**PASS**).
- **الخطوة التالية:** تحديث نشر Render وVercel لـ `133618ae` (عند توفر نافذة النشر)، ومواصلة شرائح التطوير الشامل المعتمدة وفق `Plan03` (`T0–T7` / `RW0–RW7` / `21` و`22`) مع بقاء **PR #346** (`codex/goal-skill-coverage`، `000074`) معزولًا لـ Codex.

## 4 ديسمبر (تحديث تنفيذي 2) — دمج PR #359 ونشر Render وVercel على a0a5359e

- **PR #359 (`a0a5359e`):** دُمج محرك أدوات **`AdminCopilot` المقيدة** (`GET /api/v1/ai/admin/copilot/tools` + 6 أدوات `read`/`dry_run` حتمية بتكلفة AI = صفر في `POST /api/v1/ai/admin/copilot` + فك JSON صارم + تسجيل تدقيق غير مفوتر + واجهة `AiAdminPage.tsx` + `openapi.yaml`) بعد نجاح فحوص CI السبعة و`go test ./internal/ai/...` و`ai-assistant.spec.ts` (`7/7`).
- **النشر الحي (تم حل عائق Render):**
  - **Render (`almeaago-api` / `srv-dbiisv942hec73ak4sug`):** اكتمل النشر `dep-dc9db8tg1s2s73b489ig` بحالة **`live`** على `a0a5359e` (`autoDeploy: no`).
  - **Vercel الإنتاج (`almeaago.vercel.app`):** النشر `dpl_4tdmvYZ1vUfWMGugEqCTQjpcTPj5` بحالة **`READY`**.
  - **التحقق الحي عبر `almeaago.vercel.app`:** `/health/ready` (`200`)، `/api/v1/content/public-announcement-ads` (`200`)، `/api/v1/ai/admin/copilot/tools` (`401` محمي بالمصادقة)، `/api/v1/questions/collection-catalog` (`400` عند غياب المعاملات).
- **الخطوة التالية:** جولة تحقق بصرية للمتصفح على الأدوار الحية (**Tier 5**) دون مساس ببيانات الطلاب، وبالتوازي بدء الشريحة التالية من التطوير الشامل (المراقبة وتشخيص الأعطال `Observability` أو مصنع استيراد الأسئلة/الوسائط على `R2 + WebP Lossless`)، مع بقاء **PR #346** (`codex/goal-skill-coverage`، `000074`) معزولًا لـ Codex.

## 4 ديسمبر (تحديث تنفيذي) — إغلاق M4 OpenAPI وR2-B وR1 والتحقق من P7

- **المدمج على `main` (`67e4d7d8`):**
  - **[PR #354](https://github.com/nasef6464/almeaago/pull/354)** (`be7a2fcf`): اعتماد المركز الموحد للتخطيط (`AGENTS.md` + `Plan03` + `README_AR.md` + `21` + `22` + `CHECKPOINT_AR.md`) وإغلاق `#351` بعد التحقق من احتوائه كاملًا.
  - **[PR #356](https://github.com/nasef6464/almeaago/pull/356)** (`7918831d`): توثيق عمليات الفصل الذكي **M4** الـ 15 في `api/openapi/openapi.yaml` (`VALID_YAML=True`، `241` مسارًا، `293` عملية، و`go test ./internal/realtime/transport/http/...` **PASS**).
  - **[PR #357](https://github.com/nasef6464/almeaago/pull/357)** (`ba5f351c`): دفعة **R2-B** (الملف الشخصي + التجارة الحية `COM-01` + الإعلانات + تنظيف الهيدر)، مع إعادة ترقيم ترحيلها إلى **`000079`** (`000079_r2b_profile_and_announcements`) وتطبيقه والتحقق منه على **Neon PostgreSQL** (`content_announcement_ads=true`، `users_cols=true`) مع بقاء `000074` محجوزًا لـ `#346`، واجتياز جميع فحوص CI الثمانية.
  - **[PR #358](https://github.com/nasef6464/almeaago/pull/358)** (`67e4d7d8`): دفعة **R1** (لوحات الأدوار وصلاحيات المدرسة وتقارير المدرب)، مع الحفاظ على توافق `collectionId` و`schoolId` في `assessmentClient.questions`، واجتياز جميع فحوص CI الثمانية.
- **النشر الحي وفحص P7:**
  - **Vercel الإنتاج (`almeaago.vercel.app`):** النشر `dpl_9Z7KGseieNhtN8VLvmcpzmLzqzEC` (`67e4d7d8`) بحالة `READY`؛ فحص P7 الحي أعاد `200` للمسارات العامة مع `rel="canonical"`، و`X-Robots-Tag: noindex, nofollow` لـ `/login`، و`404` عربي للمسار المفقود.
  - **ملاحظة متبقية على خادم Render (`almeaago-api.onrender.com`):** `/health/ready` يعيد `200`، لكن `/api/v1/content/public-announcement-ads` أعاد `404` وقت الفحص (يلزم تأكيد/إطلاق تحديث Render ليعكس `67e4d7d8`)، كما يلزم استكمال لقطات **Tier 5** الحية بعد تحديث Render.
- **عزل Codex:** بقي **PR #346** (`codex/goal-skill-coverage`، `000074`) معزولًا دون أي تعديل.
- **الخطوة التالية:** تأكيد نشر `67e4d7d8` على Render وإغلاق شهادة **Tier 5**، ثم بدء المرحلة الأولى من التطوير الشامل (جرد عقود الأمان والمراقبة/`Observability` و`job/media/AI/operations` وفق [21_UNIFIED_PRODUCT_DEVELOPMENT_AR.md](../../../blueprint/21_UNIFIED_PRODUCT_DEVELOPMENT_AR.md)).

## 4 ديسمبر — مركزية الاستئناف: اقرأ المسارين قبل تحديد المتبقي

**مرجع واحد للتنفيذ:** [plan03 — نقطة الدخول المركزية](../../03_EXECUTION_AND_HANDOFF_PLAN_AR.md). اقرأ [ذكاء التعلم وبحوث العمليات G0–G7](../../../learning-intelligence/README_AR.md) و[التطوير الشامل للمنتج](../../../blueprint/21_UNIFIED_PRODUCT_DEVELOPMENT_AR.md) بما فيه [المكافآت RW0–RW7](../../../blueprint/22_REWARDS_EXCELLENCE_REFERRALS_AR.md)، [الأدوات T](../../../blueprint/19_EDUCATIONAL_PROFESSIONAL_TOOLS_AR.md)، [بنوك الأسئلة Q](../../../blueprint/20_DYNAMIC_QUESTION_COLLECTIONS_AR.md). لا خطط متنافسة ولا استئناف من تاريخ قديم. اقرأ فهرس المسارين دائمًا، والتفاصيل حسب المهمة.

| المسار | لقطة GitHub عند main 6e171758577c5634025f002828331f70f8ba8e31 | المالك والخطوة التالية |
|---|---|---|
| منظومة الوكلاء | #353 مدمج | استعمال resume/impact/skill-router والـ28 مهارة؛ لا إعادة تأسيس |
| صور الأسئلة R2 | #355 مدمج؛ نتائج النقل في PR وتقرير operations | تحقق أدلة التشغيل عند الحاجة، لا نقل/رفع جماعي جديد |
| Q0–Q3 | #352 مدمج عند 709f574b9fefa6f6e4d0125367e7bda4e5ca0c22؛ تحقق النشر والبيانات الفعلية منفصل | إعادة استخدام Q؛ لا إعادة بناء؛ G5 الكامل باقٍ؛ إعداد البنوك الحية قرار مالك |
| G0–G7 | #346 مفتوح عند 828bb5bd؛ مرشحات G1/G2 موثقة، ليست دمجًا أو اعتمادًا علميًا | Codex يطابق أحدث main وCI والترحيلات ثم يستمر من آخر شريحة مثبتة |
| استقرار الأساس | R1/R2-B المحليان غير مفحوصين هنا؛ M4/P0/P7/Tier 5 تحتاج أدلة حالية | Antigravity يفحص الفرق المحلي، يغلق الفجوات الحقيقية فقط، ثم أول شريحة مستقلة من المنتج |
| T/Q specifications | #351 مفتوح؛ محتواه محفوظ في #354 | تسوية الوثائق في #354 بعد المراجعة والفحوص، لا دمج مزدوج؛ T بعد G7 إلا شريحة مستقلة مفوضة |
| التطوير الشامل/RW | #354 مرشح توثيق، لا تنفيذ | مصانع المحتوى/الدروس/الفيديو، الإدارة، الإضافات، المكافآت، موظفو المنتج، MCP والمراقبة حسب الاعتماديات |

**أول أمر لكل وكيل:** `node scripts/engineering/agent-toolchain.mjs resume` ثم `git status --short` و`gh pr list --state open` وقراءة نقطة الدخول في plan03. تحقق من الفروع المحلية وCI والنشر قبل إعلان أي بند مكتمل. أظهر المتبقي في كلا المسارين لا آخر مهمة محلية فقط. لا تغيير في شغل وكيل آخر أو تشغيل ضد الإنتاج. حافظ على ترحيلات 000075–000078 المدمجة، ونسّق 000074 في #346 مع مشغل الترحيلات الحالي قبل الدمج. **هذه الدفعة توثيق فقط**؛ لم يُجرَ اختبار runtime أو استضافة، وmain/الـworktrees غير معدلة من هذه الدفعة. تاريخ السجل محفوظ أدناه.

## 3 ديسمبر — تفعيل المنظومة الهندسية وإصلاح أبعاد المشغل والاختبارات على الإنتاج

- **النطاق والمرجع:** دمج **[PR #353](https://github.com/nasef6464/almeaago/pull/353)** (`governance/agent-engineering-tool-review-2026-12-03` عند `f829e74e5e4ae59a2eeefac39a3d71627233401a`) في `main` (`4e67e21368a55ee068d38e6ba28108a813a3286b`) بعد نجاح بوابات `backend`/`database`/`e2e (1..3)`/`frontend`/`overlap`/`Vercel Preview Comments`، وتحديث المستودع المحلي `c:\almeaago\almeaago` مع الحفاظ على جميع worktrees القائمة.
- **الأدوات والمهارات (`PASS`):** تحققت محليًا `agent-toolchain.mjs doctor` (`28` مهارة، `0` مشاكل)، و`resume`، و`skill-router.mjs --check` (`28/28` موجهة)، و`--list` (`23` مسارًا)، و`questions graphics`، و`map`، و`impact 26634710...`، و`node --test` (`13/13 PASS`). `Context7` متاح في البيئة؛ `Graphify` وبقية الأدوات الاختيارية غير مثبتة (`map` المحلي بديل جاهز). تحقق اختبار معزول بالبيانات الاصطناعية لـ `KaTeX` (عربي/إنجليزي) و`SVG` بدون لمس البنك الحقيقي.
- **إصلاحات الواجهة المنشورة (`26634710` -> Vercel `dpl_C6f4L5yAAsiWYKFc3CAiQPThCyQG` `READY`):** إزالة التدرج الأسود في `SharedVideoPlayer.tsx`، وتثبيت فهرس الدورة `lg:sticky` وتناسب الفيديو `16:9` في `CourseLearningPage.tsx`، وإخفاء `StudentPathBar` أثناء الاختبار/الدرس، وضبط صور الأسئلة `max-h-[min(320px,36dvh)]` في `AssessmentAttemptPage.tsx` و`AssessmentResultsPage.tsx` و`QuestionAssetImage.tsx` مع نجاح `tsc -b && vite build`.
- **الخطوة التالية:** مراجعة ودمج **R2-B** (`feat/tw-r2b-profile-commerce` بعد تسوية رقم الترحيل `000074`/`000075`) و**R1** (`feat/tw-r1-role-mocks` بعد إعادة التأسيس على `main`)، وتوثيق مسارات M4 الـ 15 في `api/openapi/openapi.yaml`، ثم **Gate P7 + Tier 5**. أول أمر استئناف: `node scripts/engineering/agent-toolchain.mjs resume`.

## 2 ديسمبر — تقارير الطالب وتجربة الهندسة على خادم Go الكامل

- رُفع إصلاح [#348](https://github.com/nasef6464/almeaago/pull/348) عند 901f284878c63301c99116f152cd72a724b54c81. أعاد GET /api/v1/mastery/goals سابقًا HTTP 200 مع null لقائمة الأهداف الفارغة فتوقفت «تقاريري». Go يرجع قائمة فارغة والواجهة تقبل أيضًا الصيغة القديمة عند اختلاف إصدار الخادم والواجهة. لا ترحيل قاعدة بيانات ضمن #348. PASS لاختبار PostgreSQL وChromium لعقد القائمة وتوافق النسخة السابقة، وGo المستهدف وTypeScript وبناء Vite.
- PASS لرحلة الهندسة على React وcmd/api وPostgreSQL وRedis محليين. ظهر 17 رسمًا من البنك في النموذجين والتدريبين. ظهرت النتائج بعد Reload في «تقاريري» وظل تدريب المساحة مكتملًا في «خططي»، ورُفض الوصول من حساب آخر. لقطات 390/820/1440. الدليل المحلي geometry-real-api-combined-162558/browser.log، والتدفق المخصص للأهداف reports-empty-goals-regression-162828/browser.log. الإجابات بيانات اختبار. التحقق من تطابق الشكل وخدمة الخطوط وتجربة الطلاب ما زال PARTIAL.
- معاينات Vercel تتجه إلى API Render المشتركة وفق apps/web/vercel.json. لم يظهر خادم اختبار مستقل في جرد Render، لذلك تجربة الاستضافة معلقة حتى توفر بيئة معزولة معتمدة. الأمر التالي gh pr checks 348 --repo nasef6464/almeaago. مهارات الرحلة والترحيلات وإدارة PR، ومحاور B/C/D/E/G/H.

## 2 ديسمبر — تسوية رقم ترحيل تغطية الأهداف

- بعد دخول الفصل الذكي إلى main عند 328c96f0df887d54110d36781f1c75c6ba7c50c3، رفض مشغّل Go الرقم المكرر 000073 قبل الاتصال بالقاعدة. بقي 000073 للفصل الذكي. نُقل ترحيل التغطية غير المدمج إلى 000074 ضمن [#346](https://github.com/nasef6464/almeaago/pull/346) عند 828bb5bd3900eb3c9f34b0bb882a5f6a36235c98 مع الحفاظ على SQL نفسه.
- PASS في قاعدة PostgreSQL فارغة ومعزولة. تطبيق كل الترحيلات الـ72، ثم التراجع عنها وإعادة تطبيقها. نجحت اختبارات التغطية والهدف المنشور والدليل المعزول وقراءة الجاهزية الأربع. أدلة migration-074-red.log وmigration-074-up.log وmigration-074-down-complete.log وmigration-074-reapply.log وmigration-074-scope-tests.log. أول أمر متابعة gh pr checks 346 --repo nasef6464/almeaago. لم يُطبق الترحيل على الإنتاج. المحاور E/G/H ومهارة ترحيلات قاعدة البيانات.

## 2 ديسمبر — إتمام ودمج R2-A (أدوات المعلم والتقارير والجلسات التفاعلية في الفصل الذكي) / PARTIAL

- دُمج **[PR #349](https://github.com/nasef6464/almeaago/pull/349)** (دمج Squash Commit `b6edce2983f234af1d8a35674acbb7d456e32471` على `origin/main` بتاريخ `2026-12-02T16:15:49Z` من فرع `feat/tw-m4-classroom` / Worktree `tw-m4-classroom` عند `e1dab6f795383aa60a27dcd3653b510ee4c253b7` مع الحفاظ التام على `#335` و`#336`):
  1. **التخزين والترحيل (`000073_m4_classroom_tools`):** إضافة جداول `classroom_whiteboards` و`classroom_polls` و`classroom_poll_votes` و`classroom_hand_raises` و`classroom_remedial_schedules` و`classroom_report_snapshots` في PostgreSQL مع التحقق الكامل لدورة الترحيل `71/71` (`up -> up -> down -> up`).
  2. **إغلاق مكونات M4 المتبقية (`CLASSROOM-TEACHER-TOOLS`):** ربط المكونات التسعة غير الموصولة (`ClassroomSessionHeader` مع ARIA لحوار QR، و`ClassroomRosterDrawer`، و`ClassroomPushQuestionsDrawer`، و`ClassroomChallengeController`، و`ClassroomTeacherMobileRemote`، و`ClassroomPostSessionReport` + `SkillMasteryBreakdown` مع `skillIds` وأسماء المهارات، و`RemedialSchedulerModal`، و`XapiAuditLogViewer` مع استخلاص xAPI من الخادم وإزالة التكرار الدلالي)، وإصلاح مخالفة Hook في `StepSolutionPlayer`، وتحصين مزامنة السبورة الذكية (`wbPendingRef`/`wbInFlightRef`/`wbDirtySeqRef`) وقبول أدواتها الـ 11 مع رفض المدخلات غير الصالحة (`[null]`/`400`)، وإنفاذ انتهاء مهلة التصويت (`time_limit_seconds` -> `409`) وإغلاقه عند إنهاء الحصة، والتحقق من عضويات الطلاب والمهارات في الخطط العلاجية وتطبيق تفويض `SCHOOL_SMART_CLASSROOM_VIEW` على قوائم مدير المدرسة.
  3. **نتائج التحقق والمراجعة المستقلة (`PASS`):**
     - `reviewer_r2a_gen8`: **APPROVE** (`gofmt`/`go vet` **PASS**، وترحيل `71/71` على PostgreSQL 18.6 معزول `127.0.0.1:55447` **PASS**، و`go test ./internal/realtime/...` **PASS**، و`typecheck` + `vite build` **PASS**، و`15/15` فحص Parity CI **PASS**، و`27/27` اختبار Playwright + فحص RTL `390/820/1440` **PASS**: `classroom.spec.ts` `7/7`، و`schools-classroom-projector-session-scope.spec.ts` `7/7`، و`schools-classroom-student-session-scope.spec.ts` `10/10`، و`teacher-prepared-templates.spec.ts` `3/3`).
     - `challenger_r2a_gen8`: **CONFIRM_CORRECT** (`0 High / 0 Medium / 4 Low` غير مانعة) — `TestAdversarialR2AGen8Probe` `6/6` **PASS** على PostgreSQL 18.6 معزول `127.0.0.1:55448`.
     - `auditor_r2a_gen8`: **CLEAN** — `30` ملفًا ضمن نطاق R2-A فقط دون أي تعديلات محظورة أو انتهاكات نزاهة، مع اجتياز فحوص PostgreSQL 18.6 (`127.0.0.1:55449`).
     - بوابات GitHub CI على PR #349 (`e1dab6f7`): `backend` **PASS**، `database` **PASS**، `frontend` **PASS**، `e2e (1)` **PASS**، `e2e (2)` **PASS**، `e2e (3)` **PASS**، `overlap` **PASS**، `Vercel Preview Comments` **PASS** (معاينة Vercel غير مطلوبة لحماية الفرع).
- **الحالة العامة والخطوة التالية (`PARTIAL`):** تبقى حالة المنصة العامة **`PARTIAL`** لحين إتمام الدفعات المتبقية ثم اجتياز **بوابة P7** + **شهادة Tier 5** بالأدلة المقترنة (`390/820/1440 RTL`). الخطوات التالية: استكمال **R2-B** و**R1** (وتوثيق مسارات M4 الـ 15 الجديدة في `api/openapi/openapi.yaml` ضمن دفعة مستقلة بعد تسوية ملكيته)، ثم تنفيذ **Gate P7 + Tier 5**.

## مزامنة مراجع التشغيل وتسليم أدلة القياس

- النسخة المعتمدة للتشغيل اليومي تُقرأ من main. إلى حين اعتماد #347، تُقرأ وثائقها من فرع التوثيق المعزول، ويظل #346 في فرع القياس. صالحت هذه الدفعة تعديل AGENTS المحلي وسجل الأدلة مع المراجع القائمة، وحفظت النسخ المحلية الخام. GitHub لا يستقبل نسخ قاعدة البيانات أو بنك الأسئلة الخام.
- تغطية هدف تجريبي للهندسة الكمية على PostgreSQL معزول: 3/8 (37.5%) من الفروع الثمانية مقابل 3/3 في مقام سجلات التقدم الحالية؛ بلا أدلة 0/8. الطالب والأسئلة والأوزان والنافذة تجريبية. [دليل التغطية والتصحيح على #346](https://github.com/nasef6464/almeaago/actions/runs/46814278264). في اللقطتين التاريخيتين، عدد الأسئلة الموسومة بكل فرع على الترتيب 72، 20، 5، 94، 1، 4، 0، 18. جميعها بوسم الفرع وأبيه. توجد 136 مادة سؤال تحت عنوان «المثلثات» وحده لمراجعة أهلية الربط. صلاحية البنك الحديث لإعادة قياس مستقلة ما زالت تحتاج عينة مصرحًا بها.
- رحلة نتيجة الطالب في #345: تحققت محليًا قراءة المحاولة واستخدام معرّف المهارة المخزن لفتح «تقاريري»، ورابط موضوع التأسيس، وحفظ سؤال للمراجعة، ورفض المعرّف غير الصالح. مقارنة شاشة تحليل المهارة المقترنة جزئية، واعتماد الرحلة كاملة يحتاج تطابق الدور والبيانات والواجهة. [#345](https://github.com/nasef6464/almeaago/pull/345) عند دمج 23e9be8d6d7c3195b6e314a0c69c8c6c664d9d39. تفاصيل الحالة في gap-register.json.
- أول أمر للتشغيل: `gh pr view 347 --repo nasef6464/almeaago --json headRefOid,isDraft,mergeable`، ثم `gh pr checks 347 --repo nasef6464/almeaago`. ثم تُراجع اختبارات قبول G1 في #346 وأهلية بنك الاختبار الحديث. محاور B/E/G/H لهذه الدفعة.

## 2 ديسمبر — نقطة استئناف توحيد المرجع (قراءة GitHub، لا اختبارات محلية)
- لقطة الأساس: main 23e9be8d6d7c3195b6e314a0c69c8c6c664d9d39، [PR #346](https://github.com/nasef6464/almeaago/pull/346) مفتوح Draft عند 5764bfb0f2d38cb342b75f6931b4bb61d7f2a0a2، mergeable_state: unstable، ست check-runs مرصودة ناجحة (frontend/database/review-saved/backend/overlap/Vercel Preview Comments) من فحص الجلسة السابقة؛ ليست كل البوابات ولا اختبارًا محليًا لهذه الدفعة. وصف PR يذكر رأسًا أقدم. main ظهر protected:false. أعد التحقق من الحالة الحية.
- دفعة توثيق فقط على فرع مستقل، لا تعديل كود أو CI أو إنتاج/Legacy. AGENTS.md يوجّه إلى plan03 وهذا checkpoint وProduct Blueprint وLearning Intelligence؛ البروتوكول §10 للحوكمة والتوكنز؛ Masterplan §18 وFirst Slice وADR-0008 للقياس؛ Blueprint 01/06/07 للإدارة والمدارس والمكافآت. لا ميزة جديدة منفذة. التغييرات تحتاج مراجعة/دمج قبل main.
- **Codex:** أول أمر gh pr view 346 --json state,isDraft,headRefOid,mergeStateStatus,mergeable ثم gh pr checks 346 وgh pr diff 346 --name-only؛ افحص الفرع والعمل المحلي، استكمل Coverage Foundation في Shadow على exact HEAD، اختبارات all-wrong/full coverage وتوافق mastery_goals بنطاق صحيح؛ سجل المتبقي G1 دون تضخيم PR. لا تفعيل للطالب.
- **دليل G1 المقدم من التنفيذ:** على رأس #346 المذكور نجح بناء Go واختبار PostgreSQL في تمييز {مهارة فرعية + أب مباشر} من روابط الفروع المتعددة. أثبتت العينة المحلية ذات المهارات الثماني 3/8 مقابل 3/3، وحالة بلا أدلة 0/8. في لقطتي بنك تاريخيتين من 1 نوفمبر ظهر 214 سؤالًا مرتبطًا بسبع مهارات، وصفر لمساحة المثلث وسؤال واحد للمثلثات الخاصة. هذا جرد تاريخي؛ تحقق من نسخة اختبار حديثة ومحتوى وصور الأسئلة قبل اعتماد الهدف. راجع الأسئلة الموسومة بالمثلثات فقط لسد الفجوتين. لا تغير وسوم البنك الحي. اختبارات التغطية لا تثبت إتقانًا أو جاهزية للعرض.
- **Antigravity:** أول أمر git status --short ثم gh pr list --state open؛ راجع دفعة التوثيق والملكية، استكمل P0 المتبقي (lockfile/npm ci وsecret scan/config/rulesets حسب تفويض) ثم أصغر فجوة مثبتة من ترتيب 28 نوفمبر. لا يلمس ملفات #346 أو يكرر المرجع. حسابات GitHub/Render/Vercel/Neon والأسرار تحتاج تفويضًا منفصلًا. لا أسرار في الملفات أو المحادثة.
- عند إغلاق دفعة أضف بندًا موجزًا فوق التاريخ: scope/owner/worktree/source & target SHA/PR/CI/PASS-FAIL-SKIP/evidence/blocker/next command. حافظ على التاريخ ولا تعيد قراءته كاملًا. DOCUMENTATION ONLY / PARTIAL؛ لا اعتماد إنتاج أو تشغيل وكيل أو scheduler.


## 1 ديسمبر — التحقق من حزمة صفحة الخطأ في بناء Vercel

- المرجع `ed28102d7084899856de0371dc2c93a3d602d518` في `almeaacodax/vercel.json`. أساس [#342](https://github.com/nasef6464/almeaago/pull/342) هو `a795d988f4e63fb554ed8ed17a7896406a486712` وكود الشريحة `6311a5225d813274a491b7287af0479bec39afb0`. لا تداخل مع #343. آخر إصدار إنتاج Vercel عند القراءة كان `c9b452be026bab28b2111008c2964488c87e4e2d`.
- الإصدار المرشح ← بناء Vite ← تغليف رسمي محلي بـVercel CLI 50.3.1 ← مخرج Build Output API. قبل الإصلاح ولّد Vercel قاعدة `status: 404` تشير إلى `/404.html` والملف غائب. أُضيف المستند العربي الثابت إلى `apps/web/public` مع عنوان الخطأ ووسم `noindex, follow` والعودة للرئيسية. مخرجات التغليف بعد الإصلاح تحمل الملف نفسه بايتًا ببايت فيما بقيت قواعد التوجيه كما هي. المستند لا يحمّل JavaScript أو موارد شبكة، ولا يحتاج Go أو قاعدة البيانات.
- **RED:** رابط الوثيقة حمّل عنوان الرئيسية، وملف هدف قاعدة الخطأ غاب من حزمة Vercel السابقة. **GREEN:** بناء Vite وTypeScript، ستة اختبارات Playwright، ولقطات RTL عند 390 و820 و1440 مع تعطيل JavaScript. تحقق ملف `static/404.html` وحالة 404 في `config.json` الحقيقي في `C:/almeaago/tmp-evidence/p7-public-20261201/routing-validation/vercel-output-404.log`. تغليف CLI محلي بإعدادات اختبار وملفات البناء الفعلية، ولم تطلب هذه العملية نشرًا أو بيانات اعتماد إنتاج. دليل الاستجابة من نطاق Vercel الفعلي وفهرسة Google **PARTIAL**.
- المحاور A وD وG وH ومهارات مطابقة ALMEAA ونشر Vercel وإدارة الإصدار. [فحوص #342](https://github.com/nasef6464/almeaago/pull/342/checks). يبدأ الاستئناف بـ `gh pr checks 342`. التالي بعد تفويض الدمج والنشر هو طلب مباشر لرابط مفقود والتحقق من HTTP 404 ومحتوى الصفحة، ثم فحص روابط صحيحة ونطاق فهرسة الحساب والنتائج. يلزم تنسيق تحديث Render لحقول Go الافتراضية المضمّنة في الدفعة؛ لا ترحيل PostgreSQL لهذه الدفعة.

## 1 ديسمبر — توجيه الروابط العميقة وحالة HTTP 404

- المصدر `ed28102d7084899856de0371dc2c93a3d602d518` ومرجع الاستضافة `almeaacodax/vercel.json`. أساس [#342](https://github.com/nasef6464/almeaago/pull/342) هو `b5464f91e1b634046dc921ba922be45f0f40838a` وكود هذه الشريحة `243d2735071d5aa1c2ecb4f318ae493606afac85`. تأكد عدم تداخل ملفات #343 مع إعدادات الاستضافة أو إثباتها.
- طلب المتصفح ← Vercel ← ملفات البناء الثابتة ووكيل Go الحالي أو إعادة كتابة أضيق إلى `/index.html` لما يطابق مسارات React. عند عدم التطابق يظل رد 404 الافتراضي للاستضافة. يبقى عرض صفحة الخطأ العربية عند التنقل داخل React. هذا النطاق يثبت أخطاء المسار، بينما معرّف كيان مفقود على مسار صحيح يبقى تابعًا لسلوك Go وصفحته.
- **RED:** وجد الاختبار إعادة كتابة عامة تقبل الرابط المفقود. **GREEN:** بناء Vite وTypeScript، خمسة اختبارات Playwright ولقطات RTL، ومحوّل Vercel `@vercel/routing-utils@6.6.1` غطى 97 مسارًا غير الجذر بعيّنات مباشرة ومع شرطة ختامية، وأثبت رفض عيّنات مفقودة. خادم الاختبار المحلي قدّم ملفات `dist` واستخدم النمط الناتج لاختبار 32 طلب GET وHEAD، وميّز 200 للمسارات المعروفة و404 للمسارات والملفات المفقودة. الأدلة في `C:/almeaago/tmp-evidence/p7-public-20261201/routing-validation/compiled-spa-*.log` و`static-404-final`. التحقق من Vercel الفعلي **PARTIAL** حتى النشر.
- المحاور D وG وH ومهارتا مطابقة ALMEAA ونشر Vercel. [فحوص النسخة المرفوعة](https://github.com/nasef6464/almeaago/pull/342/checks). يبدأ الاستئناف بـ `gh pr checks 342`. بعد دفعة النشر تُعاد طلبات GET وHEAD إلى المسارات المفقودة والمعروفة مع ترويسات الفهرسة، ثم التحقق في Google Search Console. لا تغيير Go أو قاعدة البيانات أو تشغيل نشر لهذه الشريحة.

## 1 ديسمبر — ترويسات فهرسة صفحات الحساب والنتائج

- مرجع المصدر `ed28102d7084899856de0371dc2c93a3d602d518` في `almeaacodax/vercel.json`. أساس [#342](https://github.com/nasef6464/almeaago/pull/342) هو `bb3eefcb54063345227920d079a1a519df6d868e` وكود هذه الشريحة `dff42419404c96cdd5646b25eb15c897c68a6da9`. افتقد الموقع الحي ترويسة منع الفهرسة في عينتَي `/dashboard` و`/assessment-results`. راجعنا المسارات الحالية وتداخل #343، الذي يخص المعلم الذكي والنتائج ولا يغيّر قواعد الاستضافة.
- محرك البحث ← طلب مباشر لمسار الحساب أو الإدارة أو الاختبارات والنتائج ← `X-Robots-Tag: noindex, nofollow` من ترويسات Vercel. تشمل القاعدة الروابط الفرعية والشرطة الختامية. الصفحات العامة وAPI تبقى خارج القاعدة. ترويسة الشهادات وسياسة الإحالة وقاعدة canonical للرئيسية باقية. أزيلت قواعد Disallow المتداخلة حتى يقرأ الزاحف الترويسة وفق [إرشادات Google](https://developers.google.com/search/docs/crawling-indexing/block-indexing). لا تغيير في Go أو PostgreSQL أو عقد الدخول أو صلاحياته.
- **RED:** لم توجد قاعدة الاستضافة. **GREEN:** أربعة اختبارات Playwright وفحص صيغ Vercel الفعلية محليًا بواسطة `@vercel/routing-utils@6.6.1`. قارن خادم اختبار محلي الترويسات في 28 طلب GET وHEAD. السجل في `C:/almeaago/tmp-evidence/p7-public-20261201/routing-validation/compiled-headers-http.log` ولقطات اختبار المستند في `non-index-final`. هذا يثبت التكوين وسلوك المحاكاة، ويظل التنفيذ على Vercel وفحص Google الفعلي **PARTIAL** حتى النشر.
- المحاور D وF وG وH ومهارتا مطابقة ALMEAA ونشر Vercel. [فحوص #342](https://github.com/nasef6464/almeaago/pull/342/checks). يبدأ الاستئناف بـ `gh pr checks 342` ثم معالجة HTTP 404 الحقيقي مع اختبار الروابط العميقة. لا تشغيل لمعاينات أو دمج خلال هذه الدفعة.

## 1 ديسمبر — منع فهرسة صفحة الرابط غير الموجود

- المصدر `ed28102d7084899856de0371dc2c93a3d602d518` ومرجع إعدادات الاستضافة في `almeaacodax/vercel.json`. أساس #342 هو `6a7e943ebf35b3ee3b8346cee20c3e34ca9db971` وكود هذه الشريحة `7c086c4f3effc7879b2c73662553f010982b5943`. فُحص [#343](https://github.com/nasef6464/almeaago/pull/343) وتبين أن تعديلاته تخص المعلم الذكي والنتائج.
- طلب رابط عام غير موجود أعاد HTTP 200 في الإنتاج. بعد عرض شاشة React كانت الصفحة تحمل أمر الفهرسة نفسه الموجود في قالب الرئيسية. يغيّر مسار الخطأ عنوان الصفحة ووسم الروبوت إلى `noindex, follow` عند العرض، ويستعيد قيم المستند عند الخروج إلى الرئيسية. لا تضاف علامة ثانية، ولا تغيير لـGo أو PostgreSQL أو مسارات الزيارة الموجودة. هذا هو [خيار JavaScript الموثق من Google](https://developers.google.com/search/docs/crawling-indexing/javascript/fix-search-javascript).
- **RED:** كان وسم الخطأ `index, follow`. **GREEN:** ثلاثة اختبارات Playwright، منها الدخول المباشر للرابط المفقود والعودة الفعلية إلى الرئيسية على 390 و820 و1440. الصور في `C:/almeaago/tmp-evidence/p7-public-20261201/not-found-green`. تختبر هذه الدفعة المستند بعد العرض. حالة HTTP 404 نفسها وفحص Google Search Console والمؤشرات البصرية الشاملة تظل **PARTIAL**. أبقينا إعادة كتابة SPA الحالية لتفادي قطع فتح الروابط العميقة.
- المحاور D وG وH ومهارة المطابقة. [فحوص #342](https://github.com/nasef6464/almeaago/pull/342/checks). يبدأ الاستئناف بـ `gh pr checks 342` ثم تدقيق ترويسة منع الفهرسة لمسارات الحساب وإرجاع 404 من الاستضافة مع اختبار الروابط العميقة. لا دمج أو نشر في هذه الدفعة.

## 30 نوفمبر — مصدر الآراء ونصوص الثقة الافتراضية

- المصدر `ed28102d7084899856de0371dc2c93a3d602d518` في `server/src/modules/content/presentation/platformPresentationDefaults.ts` و`pages/Landing.tsx`. أساس Go `b18ca5fdec9aedd0c2853b6a9f09793e95956df2` وكود هذه الشريحة `8702dbd58e52ead17f0fbbe663cc798b858a198f` في [#342](https://github.com/nasef6464/almeaago/pull/342). قراءة عامة للإنتاج أثبتت أن الآراء الثلاثة تطابق جميع حقول القالب المضمّن في Go، وأن الرد مطابق للقيم الافتراضية في نصوص الثقة ولا يحمل `updatedAt` الذي تضيفه قراءة السجل المحفوظ. هذا يصحّح استنتاج الإدخال السابق بشأن مصدرها.
- الزائر ← الرئيسية ← `GET /api/v1/content/homepage-settings` ← Go ← PostgreSQL أو القيم المضمّنة عند غياب السجل. أُفرغت قائمة الآراء الافتراضية، وعُدّلت أربعة نصوص افتراضية لتصف التدريب والشرح والاختبارات والمراجعة. يستخدم محرر المدير والواجهة النصوص نفسها عند غياب الإعداد. اختبار `PATCH` أكد أن أول حفظ جزئي لا يضيف آراء أمثلة. تبقى القيمة المحفوظة هي المرجع عند وجودها. لا ترحيل أو كتابة إنتاج أو مسح كاش. مدة كاش الإعدادات الحالية تصل إلى 15 دقيقة بعد استبدال الخادم بحسب وقت آخر قراءة.
- **PASS محليًا:** فشل اختبار Go أولًا بسبب وجود آراء القالب، ثم نجحت اختبارات الدومين والتطبيق وHTTP وستة فحوص Node والتكامل مع PostgreSQL المعزول. فحص المتصفح يغطي صور RTL و503 للقيم الاحتياطية وظهور الرأي المحفوظ. بوابة Database CI تتضمن كتابة وصف مخصص من محرر المدير واسترجاعه للزائر. تبقى مطابقة الموقع كاملة **PARTIAL**. عُدلت توقعات الحقول الأربعة وقائمة الآراء فقط في عقد الاختبار مع بقاء مرجع المصدر الأصلي.
- المحاور A وD وF وG وH ومهارات المطابقة وعقد API وRTL. [فحوص #342](https://github.com/nasef6464/almeaago/pull/342/checks). يبدأ الاستئناف بـ `gh pr checks 342`. استمر التدقيق السابق في حدود P7، وفهرسة Google وإعادة قراءة النسخة العامة تنتظران النشر المجمّع. لم يُحدث هذا الفرع نشرًا.

## 30 نوفمبر — آراء الطلاب المنشورة في الرئيسية

- المرجع `ed28102d7084899856de0371dc2c93a3d602d518` في `pages/Landing.tsx`. أساس الفرع `e85971975c474d022b7ce5c26248615dc73b04cb` وكود الشريحة `f8dc03a9c76982bcb6edb670bfae01056b16a28b` في [#342](https://github.com/nasef6464/almeaago/pull/342). حُذفت قائمة الآراء الاحتياطية من الواجهة والمحرر. تعرض الصفحة الآراء المحفوظة كما هي والدرجة عند إدخالها، ورسالة فارغة عند غياب الآراء. أزيلت علامة التحقق والنجوم الخمس الجاهزة لأن عقد الرأي لا يحمل حقولًا للتحقق أو التقييم بالنجوم.
- المدير ← «إدارة الصفحة الرئيسية» ← «آراء الطلاب» ← `PATCH /api/v1/content/homepage-settings` مع CSRF والحقول `testimonials[].id/name/text/degree/image` ← Go وPostgreSQL في `content_homepage_settings` ← استرجاع المحرر وقراءة الزائر بعد إعادة التحميل. اختبار الحفظ الحقيقي مدمج في بوابة Database CI. لا تغيير عقد أو ترحيل. ظهر في قراءة عامة للإنتاج ثلاثة آراء محفوظة سلفًا. يطابق نص أحدها قالبًا تاريخيًا. مصدر الآراء المحفوظة **UNKNOWN**، وبقيت بيانات الإنتاج كما هي.
- **PASS محليًا:** اختبارا Chromium لرحلة الآراء ورابطها، وفحوص عقد الإعدادات الستة. أثبتت بيانات HTTP الاختبارية القائمة الفارغة والرأي المحفوظ وغياب شارات التحقق. لقطات RTL للبطاقات عند 390 و820 و1440 في `C:/almeaago/tmp-evidence/p7-public-20261130/reviews-green`. المطابقة البصرية الكاملة **PARTIAL**.
- المحاور A وD وF وG وH ومهارات المطابقة وRTL. [فحوص النسخة المرفوعة](https://github.com/nasef6464/almeaago/pull/342/checks). أول أمر للاستئناف `gh pr checks 342`. مراجعة مصدر الآراء الثلاثة والنصوص التسويقية الأخرى تظل مفتوحة. لا دمج إلى `main` أو معاينة Vercel لهذا الفرع.

## 30 نوفمبر — لوحة المساعد داخل الرئيسية

- المصدر `ed28102d7084899856de0371dc2c93a3d602d518` في `components/ChatWidget.tsx`. أساس الشريحة `09818d482382899e596576954ffeea8c130ae47d` وكودها `a131481887758690c4b780d515be3d5f46bf3528` في [#342](https://github.com/nasef6464/almeaago/pull/342). عاد رأس المساعد الأخضر ووسم «مرشد الطالب» وترتيب الإملاء والقراءة والصورة والإرسال في الرئيسية. أزيلت نسبة رسالة الترحيب الجاهزة إلى مزود. الزائر يقدر يكتب السؤال التالي أثناء انتظار الرد ويحفظه الحقل. حارس الإرسال يمنع تداخل الطلبات من الزر أو Enter أو الاقتراحات.
- الزائر ← زر المساعد ← كتابة/إرسال ← `POST /api/v1/ai/chat` من عميل AI نفسه بحقول `message/tutorSessionId/history` و`image` عند إرفاقها ← `studentChat` وعقد `StudentChat` في Go. اختبارات المتصفح استخدمت نجاحًا وفشلًا HTTP صناعيين، وأثبتت طلبًا واحدًا أثناء الانتظار ونجاح الإرسال بعد الفشل باستخدام معرّف الجلسة ذاته. لم تتغير الصلاحيات أو تسجيل الاستخدام أو التخزين، ولم يُتصل بمزود حي أو قاعدة إنتاج.
- **PASS محليًا:** أربعة اختبارات Chromium وTypeScript وحزمتا Go للمساعد. تشمل لقطات RTL عند 390 و820 و1440، وفحص الأزرار والقراءة الصوتية من حيث التفعيل والإلغاء، دون اختبار أجهزة الميكروفون أو النطق. صور الهدف في `C:/almeaago/tmp-evidence/p7-public-20261130/panel-final` وصور المصدر السابقة في `assistant-paired` ضمن مجلد الأدلة نفسه. اعتماد شكل اللوحة الكاملة والرئيسية ما زال **PARTIAL**.
- المحاور A وD وG وH ومهارات المطابقة وRTL وحوكمة المساعد. [فحوص الرأس](https://github.com/nasef6464/almeaago/pull/342/checks). أول أمر للاستئناف `gh pr checks 342`. تبقى نصوص الثقة التي تتضمن ادعاءات رقمية في المصدر بحاجة لمصدر بيانات قبل إعادتها. لم تدخل هذه الشريحة إلى `main`، ومعاينة Vercel معطلة للفرع.

## 30 نوفمبر — زر المساعد العام ورابط تقييم الطلاب

- مرجع المصدر `ed28102d7084899856de0371dc2c93a3d602d518` في `components/ChatWidget.tsx` و`pages/Landing.tsx`. الفرع [#342](https://github.com/nasef6464/almeaago/pull/342) فوق `e88a473fde3f428492cebfe68af047a581cfc413` وكود هذه الشريحة `a70f8796ef9c9cae6e5723753d1e9ca351fff85e`. عاد زر المساعد الأخضر وأيقونته وموضعه في الرئيسية وصفة الفتح والإغلاق وحجم العرض المتجاوب. تستخدم الصفحات الأخرى زرها الحالي ويظل مسار الإرسال `POST /api/v1/ai/chat` تابعًا للعميل نفسه. الفتح والإغلاق لا يرسلان طلبًا. لم يُختبر مزود AI حي لهذا التغيير.
- الزائر ← بطاقة «تقييم الطلاب» ← `#testimonials` ← عرض الآراء الواردة من `GET /api/v1/content/homepage-settings` عبر العقد القائم. أُزيلت نسب 99/98/97 الثابتة، ولم تُستنسخ قيمة 4.9 الثابتة من المصدر. تظل البطاقة مثبتة أثناء الانتقال وتتحرك أيقونتها فقط. لا تغيير في تخزين الإعدادات أو Go أو PostgreSQL في هذه الشريحة.
- **PASS محليًا:** TypeScript وثلاثة اختبارات Chromium. أُثبت فتح اللوحة وإغلاقها وحدودها عند 390 و820 و1440، والتنقل إلى قسم الآراء المحفوظة بردود اختبارية، وغياب طلب AI عند الفتح والإغلاق. فشل الضغط قبل تثبيت البطاقة بسبب حركة الرابط المستمرة ثم نجح بعد تثبيته. توجد 12 لقطة للزائر في `C:/almeaago/tmp-evidence/p7-public-20261130/assistant-paired` من المصدر المنشور والهدف المحلي. تطابق موضع المشغّل ووظيفته مؤيد، وشكل محتوى اللوحة والبطاقات والثقة الكاملة للرئيسية **PARTIAL**. البيانات بين الموقعين مختلفة.
- المحاور A وD وG وH ومهارات المطابقة وRTL وعقد المساعد. [فحوص الرأس](https://github.com/nasef6464/almeaago/pull/342/checks). استئناف التحقق عبر `gh pr checks 342` ثم جرد الفروق المتبقية في نصوص الثقة ومحتوى لوحة المساعد. لا دمج إلى `main` أو تشغيل معاينة Vercel لهذه المسودة. تظل الفهرسة الحية بعد النشر المجمّع مفتوحة.

## 30 نوفمبر — استعادة العدادات من محرر الرئيسية إلى الزائر

- مرجع السلوك `almeaacodax/main` عند `ed28102d7084899856de0371dc2c93a3d602d518` في `pages/Landing.tsx`. أساس Go هو `c9b452be026bab28b2111008c2964488c87e4e2d`، وكود هذه الشريحة `657ecf59056c71bc0c5ae68499f2baf91474496d` في [#342](https://github.com/nasef6464/almeaago/pull/342). كانت أدوات العدادات معطلة في محرر المدير، وكانت الصفحة العامة تعرض أربع بطاقات ثابتة. عاد ترتيب البطاقات وتسمياتها وقيمها اليدوية إلى الإعداد المحفوظ، مع استخدام البطاقات الأصلية الافتراضية عند خلو القائمة.
- المدير ← «إدارة الصفحة الرئيسية» ← «العدادات والأرقام» ← `PATCH /api/v1/content/homepage-settings` بالحقل `stats` وعناصر `id/label/mode/source/manualValue` ← Go يتحقق من المدير وCSRF والعقد ← PostgreSQL في `content_homepage_settings` ← طلب زائر مستقل `GET` للمسار نفسه ← البطاقات بعد إعادة التحميل. يقرأ العدد التلقائي للدورات كتالوج `GET /api/v1/courses/public?limit=100` الموجود بالفعل. يقتصر على الدورات المنشورة العامة وتظهر `100+` عند بلوغ الحد. عدادات الطلاب والمواد والتقييم تظهر «غير متاح» عند غياب قيمة يدوية موثقة ومصدر عام معتمد. تعذّر تحميل الكتالوج يختلف عن العدد صفر.
- **PASS محليًا:** TypeScript، ستة فحوص لعقد الإعدادات، واختبارات المتصفح للعدادات والدورات والفهرسة. أثبت Chrome على 390 مع Go وPostgreSQL المعزول حفظ عداد من محرر المدير وإعادة قراءته في المحرر ثم ظهوره للزائر بعد حذف الجلسة. أثبت فحص PostgreSQL أيضًا عزل كتالوج الدورات المنشورة. فحص واجهة الحالات السلبية استخدم ردود HTTP اختبارية ولقطات RTL على 390 و820 و1440. صور الشريحة في `C:/almeaago/tmp-evidence/p7-public-20261130`. المطابقة البصرية الكاملة مع المصدر **PARTIAL**. الخادم المعزول لم يتضمن نقطة الخطوط ولا جميع خدمات الموقع.
- المحاور A وB وD وG وH ومهارات المطابقة وعقد الإعدادات والتحقق من قاعدة البيانات وRTL. رفع واحد إلى مسودة #342 مع تعطيل معاينة هذا الفرع على Vercel. مرجع فحوص الرأس هو [فحوص #342](https://github.com/nasef6464/almeaago/pull/342/checks). لم يدخل التغيير إلى `main`. ابدأ الاستئناف بـ `gh pr checks 342`، ثم قارن زر المحادثة العامة وبطاقات الثقة مع المصدر. فهرسة Google الفعلية وترويسة الاستضافة تنتظران دفعة النشر.

## 30 نوفمبر — فهرسة الموقع العام وفحص الصفحة الرئيسية المنشورة

- المصدر Legacy `ed28102d7084899856de0371dc2c93a3d602d518` والهدف المنشور `c9b452be026bab28b2111008c2964488c87e4e2d`. أثبتت طلبات HTTP أن خريطة Go تعرض نطاق Codax وأن robots لا يعلنها، وأثبت المتصفح أن صور المشاركة تشير لنطاق Codax. تحقق نطاق Go الوحيد الموثق للإنتاج من إعدادات Vercel.
- مسار القبول للزائر ومحرك البحث: `GET /` يعيد إعدادات المشاركة وصورة Go العامة وعنوان الصفحة الرئيسي عبر ترويسة `Link` الخاصة بالجذر، و`GET /robots.txt` يعلن `GET /sitemap.xml` التي تدرج الرئيسية العامة وحدها. وثائق HTTP وقالب Vite وملفات public هي طبقة هذه الرحلة. لا كتابة API أو PostgreSQL فيها.
- RED في اختبار المتصفح بسبب غياب إعلان الخريطة، وGREEN لفحوص مستند الصفحة والـPWA والصورة والخريطة وترويسة الاستضافة في التكوين. الترويسة نفسها تنتظر تأكيد HTTP بعد نشر دفعة مجمعة. فهرسة Google الفعلية والحالات الكاملة لسياسة عناوين الصفحات العامة لم تُختبر.
- لقطات أصل وجديد للزائر عند 390×844 و820×1180 و1440×900 في `C:/almeaago/tmp-evidence/p7-public-20261130`. بقيت فروق مثل دعوة الدورات مقابل مساحة التعلم، ونص بطاقات الهيرو والإحصاءات، وزر التواصل الظاهر في الأصل. البيانات المعروضة بين النشرين غير متطابقة، لذلك نتيجة P7 البصرية PARTIAL. أعاد Go الفعلي عبر `GET /api/v1/content/homepage-settings` النص «تصفح الدورات» والرابط `/courses` بعد اكتمال الاستجابة. ظهر الفرق أثناء تأخر الطلب أو فشله، لذلك وحّدنا القيمة الاحتياطية مع محرر الرئيسية. RED لغياب زر الدورات أثناء انتظار الإعدادات، ثم PASS لحركة الزر على 390/820/1440، واستمرار الوجهة بعد 503، والانتقال الفعلي إلى الدورات، واتباع إعداد المدير عند وصوله. اختبار الوصول للصفحة بقي ضمن الزائر. الباقي تتبع إعدادات التواصل وبطاقات الثقة وإعادة الصور على بيانات متطابقة.
- المحاور D وG وH، بمهارتي مطابقة ALMEAA وRTL. الفرع `codex/p7-public-indexing` معد لفحوص GitHub من دون تشغيل معاينة Vercel.

## 30 نوفمبر — دمج الدفعات الآمنة من طابور Antigravity / PARTIAL

- دُمجت ثمانية طلبات في main بالترتيب #332 ثم #316 ثم #339 ثم #340 ثم #337 ثم #306 ثم #314 ثم #329. رأس main المتحقق بعد #329 هو `379e56a80ac89b16b21cc152c4f445ce5990b56f`. مرجع Legacy هو `ed28102d7084899856de0371dc2c93a3d602d518`. نجحت فحوص الرؤوس النهائية، ونجحت إعادة [E2E #329](https://github.com/nasef6464/almeaago/actions/runs/46355228217) بعد مهلة في اختبار الانتقال بين الدورات عند 390.
- تحديثات الفروع المتبقية شملت مصالحة سجل الاستئناف على #330 و#333 و#334 وتهيئة السلسلة #335/#336، ومصالحة #338 بعد دمج الأب #337. سجل الوحدات وسلوكها محفوظان في إدخالات الفروع أدناه. إثبات صور المقارنة الكاملة لا يزال PARTIAL؛ فحوص الطالب المعزولة أثبتت تحديد التبويب في 390 و820 و1440، والمراجعة والنتيجة بعد تسليم الاختبار المدرسي على PostgreSQL محلي.
- بقيت #324/#331 و#330 و#333 و#334/#335/#336 و#338. الواجهة المنشورة على Vercel تتصل بخادم Render الحي `358d4bf0`. القراءة من كتالوج Neon لقاعدة `neondb` في فرع الإنتاج أظهرت غياب عناصر المخطط 065–068 و070 و072. أُثبتت محليًا ترقية 64 ثم الترحيلات الستة مع حفظ عضوية طالب اصطناعي وإعادة تشغيل دون تغييرات. [فرع التجربة وفحوصه](https://github.com/nasef6464/almeaago/tree/276b5f6fb2ff1e4d2c6cb3dae30d5e18e0c88641). لا اعتماد إطلاق لهذه الدفعة قبل التحقق من نسخة استرجاع، واختبار اتصال إصدار Go المرشح بقاعدة معزولة، وتنسيق نشر الخادم قبل الواجهة المعتمدة عليه.
- المحاور A وB وD وG وH، ومهارات إدارة الفروع وفحص Vercel وRender وNeon. لم تُشغّل ترحيلات أو نشر Go على الإنتاج. أول أمر للاستئناف `gh pr list -R nasef6464/almeaago` ثم تثبيت الرؤوس وتجهيز دفعة Go/PostgreSQL.

## 29 نوفمبر — تجربة دمج طلبات تقرير Antigravity / PARTIAL

- نقطة البداية `0e807a4a1acdc2cfc22201a192cf8600182fcedd` والمرجع الأصلي `ed28102d7084899856de0371dc2c93a3d602d518`. السلسلة تجمع #332 ثم #324/#331 ثم #329/#330 ثم #333 و#334–#336 و#337/#338 و#339/#340 و#316 و#306 و#314.
- حُلّ تداخل ترقيم الفصول مع نقل الطالب في عميل المدارس، وحُفظت اختبارات رادار المهارات وكشف نور والحصص الذكية. جُمعت تقسيمة التنقل في #314 مع بيانات النشاط الفعلية وتوجيه الأدوار المدمجين في #315.
- PASS لأول تطبيق لـ70 ترحيلًا ولإعادة التشغيل دون تطبيق مكرر، ولفحص TypeScript وبناء Vite على الشجرة المجمعة قبل #314. محليًا، قاست PostgreSQL استعلام عضوية المدرسة على 10000 سجل اصطناعي: 434 مقابل 190 صفحة في الذاكرة و7.730 مقابل 8.525 مللي ثانية عند مقارنة عمود UUID دون تحويل العمود لنص. الأدلة لا تبرر نشر تغيير أداء أو إضافة فهرس بعد. انتهاء مهلة التحقق المحلي لبعض اختبارات P7 وPostgreSQL سُجّل كإخفاق تحقق وتلزم إعادة مستقلة.
- معاينات Vercel لـ15 رأسًا سابقة READY من Vercel مباشرة رغم Pending في GitHub. أحدث نشر إنتاج من `main`، بينما نشر Render التلقائي مغلق وظهر خادم API واحد على main في مساحة المشروع. لا دليل Staging مستقل لمزودي Google/WhatsApp/Tap/R2/AI أو تجربة الرجوع السحابي. المقارنة البصرية الكاملة واختبار 1000/10000 مستخدم متزامن ما زالا مفتوحين.
- فُحصت المحاور A وD وG وH باستعمال مهارات إدارة الفروع وتحقق رحلة الطالب وVercel وRender. نجاح المعاينة أو الدمج في فرع التجربة لا يغير حالة الطلبات على GitHub. يبدأ الاستئناف بفحوص #314 والفرع المجمّع.

## 29 نوفمبر — مراجعة طابور الدمج وتجربة محلية

- بتاريخ الفحص، GitHub يسجل 16 طلبًا مفتوحًا منها 15 مسودة. آخر دمج في `main` هو #328 في 26 نوفمبر عند `0e807a4a1acdc2cfc22201a192cf8600182fcedd`.
- الاختبار المحلي جمع #332 على رأس `6468f6868d6a2d55491ea7af9c460d5a45c9451c` ثم #324 على رأس `58a86f570633738201cf917668d22eb50a584c99` دون تعارض، في فرع محلي `codex/foundation-integration-review` عند `cc5410b096b3433da94e51f87d6c78da5829a9d6`. فحوص GitHub Actions نجحت لرأسي الطلبين منفردين، وحالة Vercel في #332 معلقة وقت الفحص.
- في محاكاة الدمج التراكمي واجه #329 تعارضًا في نقطة الاستئناف، و#331 تعارضًا في `organizations-client.ts` ونقطة الاستئناف. #314 يتعارض في لوحة الطالب واختبارها ونقطة الاستئناف، و#316 يتعارض في نقطة الاستئناف وحدها مع `main` الحالي. تتصالح الفروع حسب الترتيب وتعاد فحوص كل رأس قبل الدمج. تطابق البصريات وتشغيل الموفرين يظلان جزئيين.
- **PASS على النسخة المجمّعة محليًا:** تطبيق 68 ترحيلًا، تشغيل ثانٍ دون تغيير، تراجع 68 وإعادة تطبيق 68 في قاعدة PostgreSQL المؤقتة `almeaa_merge_rehearsal_24948`. اختبارات `cmd/migrate` و`reporting` ناجحة. نجح اختبارا `TestScopedLearningEvidencePostgres` و`TestTeacherWorkspaceSchoolAndAssignmentIsolationPostgres`، بما فيهما عزل مدرسة المعلم ورفض الطالب والزائر. تشغيل المزودين والبصريات والفحوص السحابية للدمج الفعلي تبقى أدلة منفصلة.
- الخطوة الأولى عند الاستئناف `gh pr checks 332` مع مراجعة بوابة النشر والموافقات. بعد اعتماد #332 تُراجع #324 على رأس `main` الجديد. حالة تجربة الدمج محلية فقط.
## 28 نوفمبر — توحيد تشغيل الترحيلات المحلية وDatabase CI

- هدف التنفيذ `0e807a4a1acdc2cfc22201a192cf8600182fcedd`، ومرجع المنتج للقراءة `ed28102d7084899856de0371dc2c93a3d602d518`. الكود `dad639d22fea8bbff3d93883e7857d02dd4fae8a` في `codex/or-foundation-audit`. استُخدمت مهارتا ترحيلات PostgreSQL والتحقق من الأدلة. المحاور A/B/C/G/H.
- `make migrate-up` وDatabase CI ← `cmd/migrate` ← SQL المرتب وقيود PostgreSQL ← سجل محلي لكل معاملة ناجحة. يُرفض التاريخ غير المكتمل أو المتغير وقواعد البيانات غير المتتبعة، وتُمنع عمليات التراجع دون تفعيل صريح. مقصود للتطوير وCI بعناوين loopback. لا تغير في ملفات هجرات المنتج.
- **PASS محليًا:** 68 تطبيقًا، 0 في التشغيل الثاني، 68 تراجعًا وتطبيقًا جديدًا، واختبار Go لنقل طالب وحفظ علاقته وعزل المدرسة على المخطط الناتج. اختبار الفشل والاستئناف وبصمة التاريخ وحماية القاعدة السابقة ورفض التراجع دون التفعيل ناجح. سجل الجولة `C:/almeaago/tmp-evidence/migration_final_6840.log`. التحقق البصري **SKIPPED** لأن الدفعة تشغيلية.
- عُثر على عمل محلي نشط في `tw-r2b-profile-commerce` يمس `CertificatePage.tsx`، ولم تُكتب هذه الصفحة في دفعة الترحيلات. الخطوة التالية مراجعة طلب الترحيلات وفحوص رأسه، ثم إثبات تكامل تقرير المدرسة في #324 وتحديد تعارضاته مع #329–#331. أول أمر `gh pr list --head codex/or-foundation-audit`. لا دمج أو نشر إنتاجي.

## 28 نوفمبر — تنظيف الأساس قبل التطوير / PARTIAL

- توجيه المالك هو تثبيت المنتج الحالي، مع تأجيل بحوث العمليات والميزات وإجراءات الباسورد والتسليم. الأولويات ومعايير القبول في بداية [الخطة النشطة](../../03_EXECUTION_AND_HANDOFF_PLAN_AR.md).
- الهدف المفحوص `0e807a4a1acdc2cfc22201a192cf8600182fcedd`، والمصدر المرجعي `ed28102d7084899856de0371dc2c93a3d602d518`. **VERIFIED بقراءة الملفات**: Makefile يغطي 8 ترحيلات من 68 زوجًا موجودًا، ومهلات HTTP موجودة، والواجهة تعرض شهادة موثقة بمجرد وجود رمز. **VERIFIED بطلبات عامة**: sitemap المنشورة على Go تشير لنطاق Codax، وrobots لا تعلنها، والمسار العام غير الموجود أرجع HTTP 200. Search Console وسلامة كامل المنتج **UNKNOWN**.
- وثائق المطور استُخدمت للجرد. تنطبق مهارات عقود API، وترحيلات PostgreSQL، وتنظيف الكود، وكتابة الخطط. غطّى الجرد المحاور A–H. الجولة توثيقية، واختبارات السلوك ولقطات RTL وCI لتغييرات التطبيق **SKIPPED**. حالة دمج #324 و#329–#331 تُقرأ مجددًا عند استئناف الإصلاحات المرتبطة.
- أول أمر هو `git diff origin/main -- Makefile .github/workflows/database.yml`. قارن مسار الترحيل المحلي ومسار CI، ثم أعد إنتاج الفرق على قاعدة فارغة معزولة قبل تعديل الأمر. لا تغييرات تطبيق أو إعدادات إنتاج في هذه الجولة.
## 27 نوفمبر — الحصص الذكية في لوحة مدير المدرسة

- مرجع Legacy `ed28102d7084899856de0371dc2c93a3d602d518` و`SchoolDirectorAcademicCenter.tsx` لقراءة حصص المدرسة من الخادم. التنفيذ `fix/director-smart-classrooms` فوق [#329](https://github.com/nasef6464/almeaago/pull/329) عند `7065a03520add7af6c3910ede4fb919657379d3c` لتفادي تداخل تعديلات لوحة المدير. نجحت فحوص Backend وDatabase وFrontend وOverlap وشرائح المتصفح الثلاث على #329، وتظل مسودة.
- مدير المدرسة ← تبويب الحصص الذكية عند تفعيل الوحدة ووجود التفويض ← `GET /api/v1/classroom/teacher/sessions?schoolId=` ← `realtime.TeacherSessions` يتحقق من نطاق المدرسة ← `ListSchoolAdminSessions` في PostgreSQL ← بطاقات الحالات المسجلة. زر فتح شاشة العرض للحصة المباشرة، وتُعاد قراءة القائمة عند التحديث. أُزيلت الجلسات وأرقام المشاركة ورموز PIN الثابتة. مسار العرض الحالي يتحقق من تفويض الجلسة وعقد المدرسة. أسماء الفصل والمادة والمعلم تستخدم التعريفات المتاحة للمدير في اللوحة.
- المحاور A/B/D/F/G/H، ومهارتا تشغيل المدارس وعقد HTTP. اختبرنا حالات الخطأ وإعادة المحاولة وعزل المدرسة وتصفية الرد في الواجهة، وفحص TypeScript ناجح. دليل المقارنة الشاملة مع القديم **PARTIAL**. لا تغيير في Go وPostgreSQL. يبدأ الاستئناف بـ `gh pr list --head fix/director-smart-classrooms` ثم `gh pr checks` قبل اعتماد الدفعة. رادار المهارات ما زال الشريحة التالية، وبحوث العمليات مؤجلة.
- **PASS على Go وPostgreSQL معزولين:** مدرسة جديدة بلا حصص عرضت حالة الفراغ، وأظهر الخادم حصتين فعليتين مسجلتين في الاختبار بعد التحديث، ورفض قراءة مدرسة أخرى 403، وفتح عقد العرض للحصة المباشرة 200، وبقيت الحصتان بعد إعادة تحميل الصفحة. صور 390/820/1440 ودليل `director-smart-real-sha.log` في `C:/almeaago/tmp-evidence/supervisor-transfer-stack`. تحقق اللقطات يخص Go، والمطابقة البصرية المقترنة جزئية. لا نشر إنتاجي.
- [#330](https://github.com/nasef6464/almeaago/pull/330) مسودة فوق #329. تابع حالة الفحوص بـ `gh pr checks 330`. عولج تداخل الأزرار العائمة على الجوال بإبقاء حالة الحصة ورابط شاشة العرض قرب بداية البطاقة باتجاه RTL.

## 27 نوفمبر — الحصص الذكية في لوحة مدير المدرسة

- مرجع Legacy `ed28102d7084899856de0371dc2c93a3d602d518` و`SchoolDirectorAcademicCenter.tsx` لقراءة حصص المدرسة من الخادم. التنفيذ `fix/director-smart-classrooms` فوق [#329](https://github.com/nasef6464/almeaago/pull/329) عند `7065a03520add7af6c3910ede4fb919657379d3c` لتفادي تداخل تعديلات لوحة المدير. نجحت فحوص Backend وDatabase وFrontend وOverlap وشرائح المتصفح الثلاث على #329، وتظل مسودة.
- مدير المدرسة ← تبويب الحصص الذكية عند تفعيل الوحدة ووجود التفويض ← `GET /api/v1/classroom/teacher/sessions?schoolId=` ← `realtime.TeacherSessions` يتحقق من نطاق المدرسة ← `ListSchoolAdminSessions` في PostgreSQL ← بطاقات الحالات المسجلة. زر فتح شاشة العرض للحصة المباشرة، وتُعاد قراءة القائمة عند التحديث. أُزيلت الجلسات وأرقام المشاركة ورموز PIN الثابتة. مسار العرض الحالي يتحقق من تفويض الجلسة وعقد المدرسة. أسماء الفصل والمادة والمعلم تستخدم التعريفات المتاحة للمدير في اللوحة.
- المحاور A/B/D/F/G/H، ومهارتا تشغيل المدارس وعقد HTTP. اختبرنا حالات الخطأ وإعادة المحاولة وعزل المدرسة وتصفية الرد في الواجهة، وفحص TypeScript ناجح. دليل المقارنة الشاملة مع القديم **PARTIAL**. لا تغيير في Go وPostgreSQL. يبدأ الاستئناف بـ `gh pr list --head fix/director-smart-classrooms` ثم `gh pr checks` قبل اعتماد الدفعة. رادار المهارات ما زال الشريحة التالية، وبحوث العمليات مؤجلة.
- **PASS على Go وPostgreSQL معزولين:** مدرسة جديدة بلا حصص عرضت حالة الفراغ، وأظهر الخادم حصتين فعليتين مسجلتين في الاختبار بعد التحديث، ورفض قراءة مدرسة أخرى 403، وفتح عقد العرض للحصة المباشرة 200، وبقيت الحصتان بعد إعادة تحميل الصفحة. صور 390/820/1440 ودليل `director-smart-real-sha.log` في `C:/almeaago/tmp-evidence/supervisor-transfer-stack`. تحقق اللقطات يخص Go، والمطابقة البصرية المقترنة جزئية. لا نشر إنتاجي.
- [#330](https://github.com/nasef6464/almeaago/pull/330) مسودة فوق #329. تابع حالة الفحوص بـ `gh pr checks 330`. عولج تداخل الأزرار العائمة على الجوال بإبقاء حالة الحصة ورابط شاشة العرض قرب بداية البطاقة باتجاه RTL.
## 26 نوفمبر — صدق استيراد كشف نور من حساب مدير المدرسة

- المصدر `ed28102d7084899856de0371dc2c93a3d602d518` في `dashboards/admin/SchoolsManager.tsx` يعرض ملخص وبيانات الدخول من الخادم. Go الأساسي `0e807a4a1acdc2cfc22201a192cf8600182fcedd`. فرع `fix/director-noor-import-truth` يعالج `SchoolDirectorDashboardPage` و`SchoolImportPanel`. كان رفض أي طلب يُخفى ويُحسب الصف مستوردًا وتُصدّر له كلمة مرور.
- مدير المدرسة ← استيراد كشف نور ← `GET /api/v1/schools/{schoolId}/classes` بترقيم الصفحات، ثم إنشاء الفصل عند الحاجة و`POST /api/school-access/director/schools/{schoolId}/students` مع CSRF و`name/email/password/classId` ← `DirectorAddStudent` يحفظ الحساب والعضوية والفصل في معاملة PostgreSQL. يؤكد العميل الحساب والفصل من الرد. تُصدّر بيانات الدخول فقط للحساب الجديد إذا أكد الخادم `created: true`، وتُعاد محاولة المتعثر دون إعادة إرسال الصفوف المثبتة. ملف Excel يُحفظ بصيغة CSV أولًا. لم يتغير Go أو المخطط.
- المحاور A/B/D/F/G/H والمهارات `almeaa-school-director-validator` و`almeaa-api-contract-validator` و`almeaa-rtl-browser-verifier`. RED في Playwright على كشف مختلط. التجربة الفعلية مع نسخة Go المنشورة محليًا وPostgreSQL معزول أثبتت تنزيل الحساب الجديد وحده، استمرار كلمة مرور الحساب الموجود، واسترجاع العضويات بعد المحاولة وتحديث الصفحة. صور Go المحلية 390/820/1440 في `C:/almeaago/tmp-evidence/supervisor-transfer-stack/noor-*.png`. المطابقة البصرية مع شاشة الأصل **PARTIAL**.
- متابعة الفحوص تبدأ بـ `gh pr list --head fix/director-noor-import-truth`. لا دمج أو نشر جديد بهذه الجولة. يبقى ربط الحصص الذكية ورادار مهارات المدير ببيانات المدرسة من الخادم. بحوث العمليات مؤجلة.

## 26 نوفمبر — نشر تأسيس المدرسة ونقل طلاب المشرف ومراجعة لوحة المدير

- دُمج #322 عند `6ca523fa60ed74754ee750acad7971dc2225d457` و#326 عند `ee6269b0a1a596d9a7a98cb61dc6e59c2ada9d62` و#323 عند `5a4313b81a0d52aea0d52fc9cdd12b3b04f83880` و[#328](https://github.com/nasef6464/almeaago/pull/328) عند `0e807a4a1acdc2cfc22201a192cf8600182fcedd`. اجتاز رأس #328 `c9d8bfcbc191b0a1a09592e9b0d600355dc53f18` Backend وDatabase وFrontend وOverlap وشرائح E2E الثلاث. Vercel `dpl_55eQN4uAWFdC259qi6W7wNcSYJYn` READY موجه إلى `almeaago.vercel.app` عند نسخة الدمج.
- Render خادم Go `358d4bf0115f48b762808cb5648241d6f3bde72e` في `dep-dc44n459el5s73a7eftg` LIVE. التغيير مقتصر على عقد كشف الطلاب ونقل المشرف فوق النسخة العاملة `9909b550ca1a72d797d752f2426897179bd20887` دون ترحيل. التراجع إلى `dep-dc3lu2uc6qcc73b6fhdg` ممكن. أُخذت نسخة احتياطية وأُعيدت إلى PostgreSQL محلي بعد استبعاد بيانات تعريف تخص مزود القاعدة فقط. PASS بناء Go والفحوص والرحلة الفعلية المعزولة وقراءة صحة الخدمة واستجابة مسار النقل 401 دون جلسة. لم تُجر كتابة اختبارية في الإنتاج.
- مراجعة لوحة مدير المدرسة: ستة اختبارات Playwright على main شملت الطلاب والفصول وتكليف المعلم وإنشاء اختبار خاص بالفصل والتقارير والقوائم. طابقت تجربة فعلية على مدرسة جديدة معزولة أن «الحصص الذكية المدرسية» و«رادار مهارات المدرسة» يعرضان سجلات نموذجية من `SchoolDirectorDashboardPage.tsx` بلا نشاط حقيقي، وأن استيراد كشف نور عرض تنزيل بيانات الدخول بعد رفض طلب إنشاء الطالب. دليل `director-audit.log` بجانب لقطات RTL في `C:/almeaago/tmp-evidence/supervisor-transfer-stack`. تقرير الجاهزية #324 خارج الإصدار مع FAIL في E2E 2.
- بحوث العمليات مؤجلة بتوجيه المالك. أول إجراء عند استئناف إصلاح لوحة المدير هو إعادة تشغيل `node C:/almeaago/tmp-evidence/supervisor-transfer-stack/director-audit.cjs` على Go وPostgreSQL معزولين لتوثيق RED لاستيراد نور، ثم تتبع نتائج الحفظ وقراءات الحصص والرادار من الخادم. نطاق المطابقة البصرية الشاملة **PARTIAL**.
## 29 نوفمبر — تحديات أسئلة الحزمة في الفصل الذكي / VERIFIED وظيفيًا محليًا

- المرجع هو مجدول Legacy في `components/classroom/SmartClassroomSessionSchedulerModal.tsx` عند `ed28102d7084899856de0371dc2c93a3d602d518`. أساس Go هو [#335](https://github.com/nasef6464/almeaago/pull/335) عند `e488f282c705aabe9fa2dea0862b904a80bcac8d`، واجتاز Backend وDatabase وFrontend وOverlap وشرائح Playwright الثلاث. كود التحديات `ef4062de7919692994469980167974db04174077` في `codex/prepared-question-challenges`.
- المعلم ← حفظ حزمة بعلامة تحدٍ ← اختيار المدة في المجدول ← `POST /api/v1/classroom/sessions` بحقلَي `challengeQuestionIds` و`challengeDurationSeconds` ← خدمة الفصل الذكي تتحقق من التكليف ومن انتماء الأسئلة للحزمة ← الترحيل `000072` يحفظ المدة للسؤال ← أول نشر يحدد الموعد ← `GET …/current` يعرض الموعد للطالب و`PUT …/answers/{ordinal}` يمنع التعديل بعده داخل معاملة الحفظ. يبقى السؤال العادي متاحًا بحسب حالة الحصة.
- **PASS محليًا:** Go للوحدة، TypeScript، تحقق OpenAPI، ثلاثة اختبارات Playwright للحزم واختبار ساعة الطالب، وتطبيق/تراجع/إعادة تطبيق الترحيل في PostgreSQL التجريبي. Chrome مع Go وPostgreSQL أثبت الرفض عند انتهاء وقت التحدي، حفظ إجابة الطالب الأولى وبقاء السؤال العادي متاحًا بعد التحديث، رفض معرّف سؤال خارج الحزمة ومدة غير صالحة، وعدم تمديد الوقت بإعادة النشر. لقطات المعلم والطالب عند 390 و820 و1440 في `C:/almeaago/tmp-evidence/r1-challenges-*.png` وسجل `r1-question-challenges-real.log`. المطابقة البصرية المقترنة مع Legacy **PARTIAL**.
- المحاور B/D/E/G/H ومهارات عقود API، ترحيلات PostgreSQL، عزل الصلاحيات وRTL. يراجع الوكيل فحوص الرأس من `gh pr list --head codex/prepared-question-challenges` ويصالح ملف الطالب عند استلام أعمال `tw-m4-classroom`. بقي الدمج والنشر خارج هذه الدفعة. بدأ بند التعريب في خطة تنظيف [#332](https://github.com/nasef6464/almeaago/pull/332) بشاشة الخطط العلاجية في فرع مستقل `codex/school-interventions-arabic`.
## 28 نوفمبر — إطلاق الفصل الذكي بأسئلة حزمة المعلم / PARTIAL

- مصدر القديم `ed28102d7084899856de0371dc2c93a3d602d518` في `components/classroom/SmartClassroomSessionSchedulerModal.tsx`. أساس العمل [#334](https://github.com/nasef6464/almeaago/pull/334) عند `07e89e4ca0785e5c7fb28abc5df3d2b3998ccc79`، والكود `3146ec4a919ea7773b1c338a0120e3aef665af8f` في `codex/launch-prepared-classroom`. #334 اجتاز Backend وDatabase وFrontend وOverlap وشرائح Playwright الثلاث، ومعاينة Vercel كانت معلقة.
- معلم المدرسة ← تحديد أسئلة الحزمة ← المجدول المفوض للتكليف نفسه ← `POST /api/v1/classroom/sessions` بترتيب `questionIds` و`publishedMode=batch` ← `realtime.Create` وصلاحية المعلم والفصل والمادة ← تثبيت السؤال وإصداره وترتيبه في `classroom_questions` ← `POST …/start` ← لوحة الفصل على `sessionId` نفسه. إذا كان الإنشاء قد تأكد وتعثر البدء، تُعاد محاولة البدء على المعرّف نفسه أو تفتح الحصة الموجودة.
- **PASS محليًا:** TypeScript والاختبارات الثلاثة للحزم، ومنها رد فشل البدء ثم إعادة الطلب دون إنشاء ثانٍ. متصفح مع جلسات فعلية على Go وPostgreSQL أثبت ترتيب سؤالين، الحالة live، الاسترجاع بعد إعادة التحميل ورفض بدء الحصة من معلم آخر. أدلة RTL 390/820/1440 في `C:/almeaago/tmp-evidence/r1-launch-real-*.png` و`r1-launch-browser-final.log`. المقارنة البصرية مع القديم **PARTIAL**. المحاور B/D/E/G/H ومهارتا عقود API وعزل الصلاحيات.
- عقد الحصة الحالي يستقبل قائمة الأسئلة، وتعيين تحديات مستقلة لكل سؤال كما في الأصل يظل فجوة. الأسئلة التي تحمل علامة تحدٍ تدخل ضمن العرض الجماعي. لا ترحيل جديد. عند الاستئناف ابدأ بـ `gh pr list --head codex/launch-prepared-classroom` وتحقق من فحوص رأس الطلب، ثم مصالحة `ClassroomTeacherPage.tsx` مع العمل المحلي `tw-m4-classroom` عند استلامه. لا نشر إنتاجي.

## 28 نوفمبر — التحقق من شهادات إتمام الدورات / PARTIAL

- استُخرجت ملفات الشهادة من عمل Antigravity المحلي في `tw-r2b-profile-commerce` إلى فرع مستقل، مع بقاء بقية تعديلاته في موضعها. المصدر `ed28102d7084899856de0371dc2c93a3d602d518`، وسلوك الأصل في `server/src/routes/certificates.routes.ts`. أساس Go `0e807a4a1acdc2cfc22201a192cf8600182fcedd`، ورأس الوظيفة `8a1bd7f41357a63ffd1d73d560e18e789f125a63`.
- زائر يحمل رابط الشهادة ← صفحة الشهادة ← `GET /api/v1/learning-progress/certificates/{verificationCode}` ← `LessonProgressService.CertificateByCode` ← قراءة `course_certificates` في PostgreSQL. يعرض الخادم حقول الشهادة المطبوعة ويحجب المعرّفات الداخلية ويمنع التخزين المؤقت. قائمة شهادات الحساب تتطلب تسجيل الطالب. روابط التحقق العامة تقبل الرموز الصالحة القديمة، وتولد الإصدارات الجديدة رمزًا أطول. أكواد الروابط محجوبة من سجل طلبات Go، وأضيفت ترويسات منع الفهرسة والإحالة لمسارات الشهادات في إعداد الواجهة.
- **PASS محليًا:** PostgreSQL وHTTP للرمز الصحيح والمجهول وحدود الرد، TypeScript وPlaywright لحالات خطأ الخدمة، وتطابق الرمز، ومنع الطباعة عند الفشل، وفشل نسخ الرابط. ثبتت إعادة القراءة في المتصفح مع Go وPostgreSQL وRTL عند 390/820/1440 ببيانات اختبار. الصور و`foundation-certificate-real.log` في `C:/almeaago/tmp-evidence`. المطابقة البصرية المقترنة مع الأصل **PARTIAL**. المحاور B/C/D/F/G/H ومهارات عقد API والصلاحيات والتحقق.
- ترحيلات التطوير في [#332](https://github.com/nasef6464/almeaago/pull/332) اجتازت Backend وDatabase وFrontend وOverlap وأجزاء E2E على `6468f6868d6a2d55491ea7af9c460d5a45c9451c`. اختبارا التخزين والعزل في #324 اجتازا القاعدة الناتجة. تبقى معاينات Vercel والإطلاق منفصلين عن هذه الأدلة. يبدأ الاستئناف بـ `gh pr list --head codex/certificate-verification`. شهادة تقدير المعلم المطبوعة مسار مستقل عن شهادة الدورة؛ يلزم فحص رابطها التجريبي قبل اعتمادها. بحوث العمليات مؤجلة.
## 29 نوفمبر — تحديات أسئلة الحزمة في الفصل الذكي / VERIFIED وظيفيًا محليًا

- المرجع هو مجدول Legacy في `components/classroom/SmartClassroomSessionSchedulerModal.tsx` عند `ed28102d7084899856de0371dc2c93a3d602d518`. أساس Go هو [#335](https://github.com/nasef6464/almeaago/pull/335) عند `e488f282c705aabe9fa2dea0862b904a80bcac8d`، واجتاز Backend وDatabase وFrontend وOverlap وشرائح Playwright الثلاث. كود التحديات `ef4062de7919692994469980167974db04174077` في `codex/prepared-question-challenges`.
- المعلم ← حفظ حزمة بعلامة تحدٍ ← اختيار المدة في المجدول ← `POST /api/v1/classroom/sessions` بحقلَي `challengeQuestionIds` و`challengeDurationSeconds` ← خدمة الفصل الذكي تتحقق من التكليف ومن انتماء الأسئلة للحزمة ← الترحيل `000072` يحفظ المدة للسؤال ← أول نشر يحدد الموعد ← `GET …/current` يعرض الموعد للطالب و`PUT …/answers/{ordinal}` يمنع التعديل بعده داخل معاملة الحفظ. يبقى السؤال العادي متاحًا بحسب حالة الحصة.
- **PASS محليًا:** Go للوحدة، TypeScript، تحقق OpenAPI، ثلاثة اختبارات Playwright للحزم واختبار ساعة الطالب، وتطبيق/تراجع/إعادة تطبيق الترحيل في PostgreSQL التجريبي. Chrome مع Go وPostgreSQL أثبت الرفض عند انتهاء وقت التحدي، حفظ إجابة الطالب الأولى وبقاء السؤال العادي متاحًا بعد التحديث، رفض معرّف سؤال خارج الحزمة ومدة غير صالحة، وعدم تمديد الوقت بإعادة النشر. لقطات المعلم والطالب عند 390 و820 و1440 في `C:/almeaago/tmp-evidence/r1-challenges-*.png` وسجل `r1-question-challenges-real.log`. المطابقة البصرية المقترنة مع Legacy **PARTIAL**.
- المحاور B/D/E/G/H ومهارات عقود API، ترحيلات PostgreSQL، عزل الصلاحيات وRTL. يراجع الوكيل فحوص الرأس من `gh pr list --head codex/prepared-question-challenges` ويصالح ملف الطالب عند استلام أعمال `tw-m4-classroom`. بقي الدمج والنشر خارج هذه الدفعة. بدأ بند التعريب في خطة تنظيف [#332](https://github.com/nasef6464/almeaago/pull/332) بشاشة الخطط العلاجية في فرع مستقل `codex/school-interventions-arabic`.

## 28 نوفمبر — إطلاق الفصل الذكي بأسئلة حزمة المعلم / PARTIAL

- مصدر القديم `ed28102d7084899856de0371dc2c93a3d602d518` في `components/classroom/SmartClassroomSessionSchedulerModal.tsx`. أساس العمل [#334](https://github.com/nasef6464/almeaago/pull/334) عند `07e89e4ca0785e5c7fb28abc5df3d2b3998ccc79`، والكود `3146ec4a919ea7773b1c338a0120e3aef665af8f` في `codex/launch-prepared-classroom`. #334 اجتاز Backend وDatabase وFrontend وOverlap وشرائح Playwright الثلاث، ومعاينة Vercel كانت معلقة.
- معلم المدرسة ← تحديد أسئلة الحزمة ← المجدول المفوض للتكليف نفسه ← `POST /api/v1/classroom/sessions` بترتيب `questionIds` و`publishedMode=batch` ← `realtime.Create` وصلاحية المعلم والفصل والمادة ← تثبيت السؤال وإصداره وترتيبه في `classroom_questions` ← `POST …/start` ← لوحة الفصل على `sessionId` نفسه. إذا كان الإنشاء قد تأكد وتعثر البدء، تُعاد محاولة البدء على المعرّف نفسه أو تفتح الحصة الموجودة.
- **PASS محليًا:** TypeScript والاختبارات الثلاثة للحزم، ومنها رد فشل البدء ثم إعادة الطلب دون إنشاء ثانٍ. متصفح مع جلسات فعلية على Go وPostgreSQL أثبت ترتيب سؤالين، الحالة live، الاسترجاع بعد إعادة التحميل ورفض بدء الحصة من معلم آخر. أدلة RTL 390/820/1440 في `C:/almeaago/tmp-evidence/r1-launch-real-*.png` و`r1-launch-browser-final.log`. المقارنة البصرية مع القديم **PARTIAL**. المحاور B/D/E/G/H ومهارتا عقود API وعزل الصلاحيات.
- عقد الحصة الحالي يستقبل قائمة الأسئلة، وتعيين تحديات مستقلة لكل سؤال كما في الأصل يظل فجوة. الأسئلة التي تحمل علامة تحدٍ تدخل ضمن العرض الجماعي. لا ترحيل جديد. عند الاستئناف ابدأ بـ `gh pr list --head codex/launch-prepared-classroom` وتحقق من فحوص رأس الطلب، ثم مصالحة `ClassroomTeacherPage.tsx` مع العمل المحلي `tw-m4-classroom` عند استلامه. لا نشر إنتاجي.
## 28 نوفمبر — حزم تحضير المعلم / PARTIAL

- المصدر `ed28102d7084899856de0371dc2c93a3d602d518` و`components/classroom/ClassroomPreparedTemplatesManager.tsx`. فصّلت دفعة الحزم من عمل Antigravity المحلي في `feat/tw-r1-role-mocks` إلى `codex/teacher-prepared-templates` عند `3cbb610611dd29766213be663d8ed2ea6e105d2f` فوق `0e807a4a1acdc2cfc22201a192cf8600182fcedd`. تعديلات الاختبارات والمدرب وبقية وحدات الفرع الأصلي بقيت في شجرته.
- المعلم المسند ← بنك التحضير ← `GET/POST /api/v1/questions/classroom-templates` و`DELETE /api/v1/questions/classroom-templates/{id}` مع CSRF عند الكتابة ← `questionbank` وعضوية المدرسة وتكليف المعلم ← `classroom_prepared_templates` في PostgreSQL بالترحيل `000070` ← إعادة قراءة الحزمة ومراجعة الأسئلة وحذفها وتسجيل التدقيق. استُخدم عميل بنك الأسئلة المشترك، وأُلغي تأكيد نجاح النسخ قبل اكتمال عملية الحافظة.
- **PASS محليًا:** TypeScript، اختبارا Playwright، اختبار نطاق الحزمة في Go، واختبار حفظ واسترجاع وحذف وعزل على PostgreSQL. أثبتت تجربة المتصفح بخادم Go وحسابين حقيقيين محليًا رفض المدرسة الخارجية وحذف المعلم الآخر، ومقاسات 390/820/1440. الأدلة في `C:/almeaago/tmp-evidence/r1-template-*-real.log` والصور المناظرة. المقارنة البصرية المقترنة مع الأصل **PARTIAL**. المحاور B/D/F/G/H ومهارات الصلاحيات وعقود API وRTL.
- عُطّل زر إطلاق الحزمة المباشر في الدفعة لأن المسار السابق كان يفتح المجدول ويتجاهل معرّفات الحزمة والتحديات. البدء من مسار الفصل الذكي القائم مستقل. مصالحة الشجرة اجتازت #324 و#329 و#330 و#332 محليًا قبل إضافة المستند. يبقى حل تعارض #331 مع عميل المدارس ونقطة الاستئناف، ثم تنفيذ نقل معرّفات الحزمة إلى مجدول الفصل بعقد واختبار مستقلين. يبدأ الاستئناف بـ `gh pr list --head codex/teacher-prepared-templates`. لا نشر إنتاجي.
## 29 نوفمبر — فتح خطة علاج المدرسة من «خططي» لدى الطالب

- البند 3 من خطة تنظيف [#332](https://github.com/nasef6464/almeaago/pull/332)، فوق تعريب لوحة المدرسة [#337](https://github.com/nasef6464/almeaago/pull/337) عند `aa4b21281b58ae361f153dc57168a6b964f0fe3f`. مصدر سلوك الخطة وتسميتها `pages/Plan.tsx` و`server/src/modules/content/http/contentStudyPlanRoutes.ts` في Legacy `ed28102d7084899856de0371dc2c93a3d602d518`. كود Go/React عند `7e556faaed2e31de3d9e2bdd58c78e6bf091cd9f`.
- الطالب ← «خططي» ← `GET /api/v1/interventions/mine?status=active&page=1&limit=20` من `learning` إلى `school_interventions` وصف المهارة في نفس المادة ← عرض الاسم والقياس وموعد المتابعة ← رابط مع `planId` ← `GET /api/v1/study-plans/{id}` وقراءة PostgreSQL بنطاق الطالب نفسه. فتح الرابط يُعيد نفس الخطة حتى مع وجود خطة شخصية أحدث وبعد تحديث الصفحة. `study_plan.go` يثبّت شكل المصفوفات الفارغة، ويقبل محول React الردود المحلية السابقة التي أرسلت `null`. لا ترحيل.
- **PASS محليًا:** `go test ./internal/learning/...` وTypeScript والبناء وOpenAPI و8 اختبارات Playwright، منها حماية النطاق، إعادة التحميل، وحالة الخطة الفارغة. اختُبرت الرحلة بمتصفح وGo وPostgreSQL منعزل، مع رفض رابط يخص حسابًا آخر وعدم تحميل التصنيف الكامل. اللقطات عند 390/820/1440 في `C:/almeaago/tmp-evidence/student-school-plan-real-*.png` وسجل المتصفح `student-school-plan-browser-final.log`. تحقق الوظيفة محليًا **VERIFIED**، والمقارنة البصرية المقترنة مع القديم **PARTIAL**.
- المحاور A/B/D/E/G/H، ومهارات عقود API وRTL وفحص صلاحيات القراءة. يبدأ الاستئناف بـ `gh pr list --head codex/student-school-study-plan` ثم فحص الرأس واتساقه مع #337، ومتابعة عينة تعريب أخطاء وحقول إدارة المسارات والأسئلة وفق الأولوية 3. الدفعة مستقلة عن النشر؛ بقي الدمج بانتظار الاعتماد.

## 26 نوفمبر — نقل طالب بواسطة المشرف / PARTIAL

- المصدر Legacy `ed28102d7084899856de0371dc2c93a3d602d518`، `dashboards/admin/SupervisorDashboard.tsx` في تبويب الطلاب. الاختيار والتأكيد موجودان في الأصل. الفرع `feat/supervisor-student-transfer` فوق إصلاح عقد كشف الطلاب في [#323](https://github.com/nasef6464/almeaago/pull/323) عند `478a549c6468d6747525c5a3bf3485f5e14a880b`. عند بدء الدفعة كان `origin/main` على `dfc35ec0a429e862a174e5bc586142ddd972fefd`.
- المشرف ← كشف «تعلم الطلاب وجاهزيتهم» ← اختيار الفصل وتأكيده ← `PUT /api/v1/schools/{schoolId}/supervisor/students/{studentId}/class` مع `fromClassId` و`classId` وCSRF ← `organizations` ← عضوية مشرف فعالة ونطاق مفوض للفصلين داخل المدرسة نفسها ← نقل ذري في `class_memberships` مع سجل `audit_logs` ← إعادة قراءة كشف الطلاب. الطلب المتكرر آمن، والحساب غير المخول أو الفصل خارج النطاق أو اختلاف المدرسة يُرفض، وتعدد الفصول النشطة يتطلب تصحيح التوزيع أولًا. لا هجرة جديدة.
- المحاور المستخدمة A (ترقيم الفصول)، B (الدور والنطاق وحماية الكتابة)، D/F (التأكيد والخطأ وRTL وسجل التدقيق)، G/H (عقد OpenAPI وإثبات قابل للإعادة). المهارات `almeaa-api-contract-validator` و`almeaa-rbac-audit` و`almeaa-school-director-validator` و`almeaa-db-migrator` و`almeaa-rtl-browser-verifier`. بدأ اختبار النقل HTTP بـRED 404. رابط فحوص معالج التأسيس السابق [#326](https://github.com/nasef6464/almeaago/pull/326/checks) نجح في Backend وDatabase وFrontend وأجزاء E2E الثلاثة عند `09b2efc15fdaebf834ff2e1ba72bd4cd655475f8`، ومعاينة Vercel معلقة عند الفحص. لا دمج أو نشر لهذه الدفعات.
- **PASS محليًا:** اختبار PostgreSQL لطلبين متزامنين، عضوية نهائية واحدة، تدقيق واحد، رفض التداخل بين المدارس والنطاقات وسحب التكليف أو عضوية المدرسة. تجربة المتصفح مع Go وPostgreSQL عبر جلسة مشرف أثبتت النقل والاسترجاع بعد التحديث ورفض الفصل الخارجي والمحلي غير المفوض. لقطات Go في `C:/almeaago/tmp-evidence/supervisor-transfer-stack/rtl` عند 390/820/1440. تمت مراجعة كود الشكل الأصلي، وتبقى مقارنة صور المصدر والهدف **PARTIAL**. أظهر تشغيل محلي مكرر للباقة الأوسع عيب تكرار بيانات fixture اختبار `TestListSchoolsIncludesRealStatsPostgres` في القاعدة المعاد استخدامها، ونجح اختبار النقل الخاص بعده.
- توجيه المالك للدفعة اللاحقة هو تطوير لوحات المعلم والمشرف ومدير المدرسة وتوسيع إمكاناتها عند دمج بحوث العمليات. يبدأ التطوير بجرد كل إجراء حالي ومصدر بياناته ضمن الخطة 03. المعلم يرى أدلة جاهزية طلاب فصله ومادته ويقترح أو يعتمد حصة تقوية. المشرف ينسق التدخلات والمواعيد داخل نطاق تفويضه. المدير يرى احتياجات وسعة المدارس المفوضة ونتائج التدخلات. تُبنى التوصيات على أدلة `learning` ونتائج `assessment`، وتعرضها `reporting` بعد تحقق `organizations`. تبقى القدرات والتحصيلي منفصلين وتظهر «أدلة غير كافية» عند غياب القياس. أول تجربة لاحقة توزع حصص التقوية وفق الاحتياج وسعة المعلم وتعارض الوقت، مع اعتماد بشري وقياس لاحق قبل التعميم. هذا بند متابعة ضمن الخطة القائمة.
- طلب النقل [#328](https://github.com/nasef6464/almeaago/pull/328) مسودة فوق #323، وكود الوظيفة `6e12a3ae1eb6b5cd387b65a605f9230662e42173`. أُدرج اختبار PostgreSQL في Database CI كي ينفذ مع قاعدة فعلية. الاستئناف يبدأ بـ `gh pr checks 328` لمطابقة فحوص الرأس وحالة #323، ثم تتبع الجدول المدرسي وربط الأدوار من المصدر. المطابقة البصرية الشاملة وسريان هذه الدفعة على الموقع الحي غير مثبتين.

## 29 نوفمبر — توضيح حالة صورة السؤال ومنع ارتباط الصورة السابقة

- أولويات التنظيف [#332](https://github.com/nasef6464/almeaago/pull/332)، البند 3. الفرع `codex/question-image-arabic` فوق [#339](https://github.com/nasef6464/almeaago/pull/339) عند `d47375c3fac3c0ce98a6c1b7dae41bd3bf01df04`، وكود الدفعة `18fab06cb25cf098520fc2f969ea244c8904246d`. مرجع المعاينة والإزالة في `dashboards/admin/QuestionBankManager.tsx` من Legacy `ed28102d7084899856de0371dc2c93a3d602d518`.
- المؤلف ← صورة السؤال ومعاينتها ← `POST /api/v1/media/uploads/presign` مع CSRF ← رفع مباشر ← `POST /api/v1/media/uploads/{id}/complete` ← تأكيد `active` قبل إرسال `version.imageAssetId` إلى `POST /api/v1/questions/`. اختيار صورة بديلة يلغي الارتباط القديم، والإزالة أثناء انتظار التحقق تمنع رجوع رد قديم وربطه. تُعرض الحالات بالعربية وتُحرر ذاكرة المعاينة عند تبديلها.
- **PASS محليًا:** TypeScript، Go للوسائط وبنك الأسئلة و4 اختبارات Playwright بما فيها تحميل PUT وCloudinary POST بالمحاكاة، رفض رد التحقق غير المكتمل ثم إعادة المحاولة، وحجب الحفظ بعد الاستبدال، ولقطات RTL 390/820/1440 في `C:/almeaago/tmp-evidence/question-image-ar-final`. HTTP وGo وPostgreSQL معزولة أثبتت حفظ ارتباط صورة صناعية مؤكد مسبقًا وقراءته في المسودة، بالسجل `C:/almeaago/tmp-evidence/question-image-ar-api-readback.log`. نقل الملف إلى مزود حي والمقارنة البصرية المقترنة **PARTIAL**.
- المحاور A/B/D/F/G/H ومهارتا عقود API وRTL. تبقى أولويات التنظيف على الفروع الحالية بانتظار الدمج. أمر الاستئناف `gh pr list --head codex/question-image-arabic` ثم جرد عينة إدارة المسارات والمواد قبل قبول البند 3.

## 29 نوفمبر — تعريب نتيجة فحص دفعة استيراد الأسئلة

- بند التعريب والوضوح في خطة تنظيف [#332](https://github.com/nasef6464/almeaago/pull/332)، بعد شريحة [#338](https://github.com/nasef6464/almeaago/pull/338). فرع مستقل `codex/question-import-arabic` فوق Go main `0e807a4a1acdc2cfc22201a192cf8600182fcedd`، والكود `c856cc9eb6485970523b453cf4cf530dae73b620`. عقد الأصل المقروء هو `server/src/modules/quizzes/http/questionImportRoutes.ts` في Legacy `ed28102d7084899856de0371dc2c93a3d602d518`.
- مدير المنصة ← «استيراد الأسئلة» ← `POST /api/v1/questions/import-batches` مع CSRF و`batchId` و`dryRun` و`items` ← محلل Go وملكية المدير و`ImportService` ← بيانات Media/Taxonomy و`question_import_batches` و`questions` في PostgreSQL ← التقرير بالعربية. تُعرض كل ملاحظات رد 400 وتعارضات 409، ويُعاد الفحص عند تغيير أي مدخل. الفحص يسجل نتيجة مستقلة، والكتابة المطابقة تحفظ مسودات. أعيد تحميل قائمة البنك بعد الحفظ.
- **PASS محليًا:** Go لـ`internal/questionbank/...` وTypeScript والبناء وOpenAPI وثلاثة اختبارات Playwright. المتصفح مع Go/PostgreSQL المعزول أثبت عرض مشكلتين بالعربية، صفر أسئلة بعد الفحص، حفظ مسودة واحدة، وإعادة قراءة سجل الدفعة بعد التحديث، ورفض التكرار والمعلم. تحقق HTTP مستقل أثبت رفض الكتابة بمحتوى معدّل بعد الفحص. استُخدمت بيانات وسائط صناعية في PostgreSQL. سجلات `C:/almeaago/tmp-evidence/question-import-ar-chromium-real.log` و`question-import-ar-api-real.log`، ولقطات `question-import-ar-success-*.png` عند 390/820/1440. التحقق الوظيفي **VERIFIED** محليًا والمقارنة البصرية المقترنة مع الأصل **PARTIAL**.
- المحاور B/D/G/H ومهارتا عقود API وRTL. الملفات `QuestionImportPanel.tsx` و`QuestionBankAdminPage.tsx` و`questionbank-client.ts` مع OpenAPI واختبار البنك. يبدأ الاستئناف بـ `gh pr list --head codex/question-import-arabic` لفحص الرأس وحالة الدمج، ثم عينة نصوص رفع صورة السؤال وحالة تحققها. لا تغييرات مخطط ولا نشر إنتاجي.

## 26 نوفمبر — فحص M5 / P7 (حزمة المطابقة الكاملة والـ RTL والبصريات) على main / PARTIAL

- Go main `c55d558c` (فوق M1–M4 المدمجة في [PR #313](https://github.com/nasef6464/almeaago/pull/313) و[PR #315](https://github.com/nasef6464/almeaago/pull/315) و[PR #318](https://github.com/nasef6464/almeaago/pull/318)–[PR #321](https://github.com/nasef6464/almeaago/pull/321) و[PR #325](https://github.com/nasef6464/almeaago/pull/325)):
  1. **حزمة فحوصات Frontend CI الكاملة (`node scripts/parity/run-ci-checks.mjs`):** **15/15 PASS** (شاملةً `public-footer`, `platform-fonts`, `homepage-ui`, `header-brand`, `admin-skills-separation`, `header-navigation`, `StudentNavigationProvider`, `studentPathScope`, `learning-route-selection`, `screen-inventory`, `route-inventory` (`55/55`, `legacyOnly: []`), `api-mount-inventory`, `identity-login-digits`, `learning-golden`, `adaptive-ranking`, `adaptive-selection-golden`).
  2. **فحص P7 البصري والـ RTL (`390/820/1440`):** **30/30 PASS** عبر `codax-parity-master.spec.ts` و`header-breakpoint-parity.spec.ts` و`public-static-info-parity.spec.ts` و`enrollment-visual-parity.spec.ts`، إضافةً إلى **6/6 PASS** لاختبارات البصريات الحية للعلامة التجارية (`TestHomepageSettingsHTTPPostgres` / `header-brand-live.spec.ts` لـ `admin` و`guest` على `390/820/1440` ضد Go + PostgreSQL 18.6 حية معزولة).
  3. **التحقق الحي على PostgreSQL 18.6 محلي معزول (`almeaa_test`):** تطبيق جميع المهاجرات الـ **67** (`136 جدولاً`) واجتياز اختبارات التكامل الحية على PostgreSQL (`internal/learning/repository/postgres`، `internal/organizations/repository/postgres`، `internal/assessment/repository/postgres`، `internal/commerce/repository/postgres`، و`internal/parents/application` وحزم HTTP/Application المرتبطة) بنسبة **100% PASS**.
- **الحالة العامة (`PARTIAL`):**
  - **بوابة P6 (مُغلقة بقرار المالك — `PASS`):** أكّد المالك عدم وجود بيانات تشغيلية أخرى مطلوبة للترحيل من MongoDB وأن الأسئلة والتصنيفات المستوردة مسبقاً إلى PostgreSQL هي البيانات المعتمدة. وبذلك تُغلق **P6** بعد نجاح تطبيق المهاجرات الـ `67` والتراجع عنها وإعادة تطبيقها، وتمرين `pg_dump`/`psql` في `Database CI`، واختبارات التكامل الحية على PostgreSQL 18.6 (`136 جدولاً`).
  - **بوابة P7:** اختبارات الواجهة والـ RTL (`30/30` بدون خادم حي + `6/6` في `header-brand-live.spec.ts` على Go/PG حي) وحزمة `run-ci-checks.mjs` (`15/15`) ناجحة؛ وعند تشغيل `TestOriginalHeaderHTTPPostgresBrowser` على `PostgreSQL 18.6` تبيّن أن سبب فرق البكسل في قائمة الجوال (`HEADER-VISUAL-EXACT-001`, `guest/390/mobile`, `y=644..788`) هو إضافة رابط `شراكة المدارس` (`/for-schools`) المقصودة في `navigation.ts` والمستثناة صراحةً في `header-navigation.test.mjs` (`INTENTIONAL_ADDITIONS`).

## 26 نوفمبر — إتمام M4 (الفصل الذكي وعقود OpenAPI) فوق M3 / PARTIAL

- Go main `16562a4b` بعد دمج **[PR #325](https://github.com/nasef6464/almeaago/pull/325)** (`16562a4b`, حزمة **M4**):
  1. **تسوية عقود OpenAPI (`CLASSROOM-OPENAPI-COVERAGE` + مسارات M3):** توثيق **17 مسارًا** مفقودًا للفصل الذكي (`/api/v1/classroom/*` الخاصة بالحضور والمنافسة والدفعات والـ aggregate والـ aliases) وتوثيق مسارات M3 (`/api/v1/learning/evidence` و`/api/v1/parents/*`) في `api/openapi/openapi.yaml`.
  2. **أدوات المعلم في الفصل الذكي (`CLASSROOM-TEACHER-TOOLS`):** ربط السبورة الذكية التفاعلية (`SmartWhiteboardCanvas`) والتصويت السريع (`ClassroomLivePollModal`) في `ClassroomTeacherPage.tsx` أثناء الحصة المباشرة دون المساس بثوابت الخادم.
  3. **التحقق:** PASS `go test ./internal/realtime/... ./internal/media/...`، و`api-mount-inventory.test.mjs` + `route-inventory.test.mjs` (`7/7`)، و`tsc -b`، و`20/20` اختبار Playwright (`classroom.spec.ts` `4/4`، `schools-classroom-projector-session-scope.spec.ts`، `schools-classroom-student-session-scope.spec.ts`)، واجتياز جميع بوابات GitHub Actions (`frontend`, `overlap`, `e2e 1-3`).
- **حالة البوابات المتبقية (`PARTIAL`):** تبقى مطابقة `MongoDB -> PostgreSQL` في **P6** **`BLOCKED`** محليًا لحين توفير أرشيف معزول من MongoDB، والمطابقة البصرية المتقابلة بالصور في **P7** + إغلاق أي فجوات متبقية في **M5**.

## 26 نوفمبر — إصلاح مسار إضافة المدرسة والتحقق من نشر #317

- أزرار إتاحة بطاقات المادة من [#317](https://github.com/nasef6464/almeaago/pull/317) دُمجت عند `7f906a879e15ae00ff3678c331c351953b8c26f1`. ثبت تفعيل الواجهة على نطاق ALMEAA Go من نشر Vercel `dpl_EqXBAPCSmSNvVDKVvuJzSp1bij22`. شغّل Render نسخة Go `9909b550ca1a72d797d752f2426897179bd20887` في `dep-dc3lu2uc6qcc73b6fhdg` مع PASS لبوابتي Backend وDatabase وقراءة صحة الخدمة. فرع الخدمة مبني على النسخة المنشورة السابقة `3469085d93096dbd3c0dab7bc37648440d5d87b9` مع عقد #317 فقط، ومن ثم ظل تراجع الخادم ممكنًا إلى `dep-dc3c53om7kps73drbeug`.
- إصلاح المدارس مستقل في فرع `fix/school-create-routing` على أساس `cd3f11b6`. نقل نموذج الإضافة إلى `SchoolCreateDialog.tsx`، وأعاد مساري القائمة والإنشاء في `organizations-client.ts` إلى `/api/v1/schools`، وأضاف رسالة خطأ قابلة للإصلاح وحفظ المسودة. المشاهدة الفعلية على Vercel قبل الإصلاح: الطلب القديم 405، والمسار الموثق 401 JSON من Go دون الجلسة. اختبار Playwright RED 405 ثم PASS 409/201، ونجح التحقق الحقيقي المحلي في إعادة فتح المدرسة ومنع الطالب 403.
- قاعدة اختبار منعزلة مع Go الأحدث أثبتت إنشاء فصلين، ربط طالب، نقله إلى الثاني بمدير مفوض، رفض مدرسة أخرى، وتخزين منح وإزالة وحدة الاختبارات. Render ما زال يعيد 404 لمسار إضافة الطالب الذي دخل في #313. هذا فرق إصدار مثبت. لم تُكتب بيانات المدارس المنشورة ولم تُطبق هجرات في هذه الدفعة.
- راجعنا معالج Legacy عند `ed28102d7084899856de0371dc2c93a3d602d518` وسجلنا أين تنتمي الفصول والجدول، العقود، تكليفات المعلم، تفويض المشرف والمدير، الاختبارات والتدخلات والجاهزية. الدليل [مصفوفة المدارس](../../SCHOOLS_INTEGRATION_MATRIX_20261114_AR.md). المحاور B/D/E/G/H، ومهارتا تدقيق الأزرار وعقود المدارس. صور نافذة الخطأ محليًا بعروض 390/820/1440، ومقارنة صفحة المدارس كاملة **PARTIAL**. استئناف الدفعة التالية يبدأ بمعالج التأسيس الفعلي وعقوده ومراجعة إعداد نشر Go، بعد إثبات الفحوص على رأس PR.


### متابعة معالج التأسيس في 26 نوفمبر

- الروح الوظيفية من `NewSchoolWizardModal.tsx` و`useSchoolWizardProvisioning.ts` في Legacy `ed28102d7084899856de0371dc2c93a3d602d518`. الفرع `feat/school-setup-wizard` مبني على الرأس `be8dd43b8da73a96fee4c5d80976ace172fedbca` لطلب #322 ويُراجع بعده. أحدث `main` وقت بدء الدفعة `c55d558ce0eb3776a271480cfb5f26d2d80c73b5`.
- الواجهة في `SchoolCreateDialog.tsx`، وتحقيق كل خطوة في `utils/provisionSchool.ts` وعقود القائمة والفصول في `organizations-client.ts`. استخدم React المسارات المخولة نفسها لإنشاء المدرسة والعقد والفصول وتفويض مدير موجود. الاستئناف يحفظ المسودة في التبويب حسب حساب المدير ويطابق معرّف الطلب قبل استخدام سجل موجود. لا ترحيل جديد.
- التحقق المحلي على Go وPostgreSQL منعزل أثبت الحفظ والاستئناف بعد رفض الفصل الثاني، ورفض إنشاء مدرسة أو فصل بحساب الطالب. اختبار المتصفح بمحاكاة HTTP غطى فقد رد المدرسة رغم حفظها، والرمز المكرر لسجل مختلف، وإكمال الفصل مع مدير وربط رحلة الاختبار المدرسي. صور خطوة العقد على 390/820/1440. إنهاء التكافؤ البصري للمعالج بالكامل **PARTIAL**.
- محور الصلاحيات B، تجربة التأسيس D، العقود G، والتسليم H. استُخدمت مهارة تدقيق المدارس وعقود API. لا نشر لهذه الدفعة، ولا ترحيلات على الإنتاج. يبدأ الاستئناف بـ `gh pr list --head feat/school-setup-wizard` ثم مراجعة الفرع الأب وفحوص الرأس. الخطوة الوظيفية التالية تفويض المشرف للنقل داخل فصوله والتحقق من المصدر والوجهة.
- [PR #326](https://github.com/nasef6464/almeaago/pull/326) مسودة تعتمد على #322. اجتازت النسخة الأولى `630f16d11ca5ad6ab2fb1adfd947443cd7bbbdbf` بوابات Go وPostgreSQL والواجهة وأقسام E2E الثلاثة. أضافت المتابعة اختبار ضغط زر «التالي» عند 390px بعد كشف تعارض مع زر المساعد العائم، وأبقت رأس النافذة وأزرارها ظاهرة بينما يتمرر محتوى الخطوة. أمر التحقق من الرأس المرفوع `gh pr checks 326`.
- كود معالج الجوال المرفوع `3f701d39c981e53f82c9a7cbe39870b6c5f1e585`. **PASS** للواجهة وGo وPostgreSQL في CI ولرحلة الجوال الفعلية المعزولة، بما في ذلك فقد رد الإنشاء وتعطل الفصل الثاني ثم التحديث والاستئناف. سجل الاختبار المحلي بالمحاكاة مهلة في انتظار حدث `load` بعد التحديث، ومهلة منفصلة عند اختيار سؤال في الرحلة الممتدة. اختبار الاستئناف ينتظر بدء التنقل ثم ظهور عناصر المعالج ويترك لنتائج CI التحقق من الرحلة الممتدة. الشاشات المتقابلة تخص خطوة العقد، وتبقى المطابقة الكاملة **PARTIAL**.

## 27 نوفمبر — رادار مهارات مدير المدرسة

- مرجع الأصل `ed28102d7084899856de0371dc2c93a3d602d518` و`dashboards/SchoolDirectorAcademicCenter.tsx`. الكود `4290c1ef7a62e11754f52224e61c37d1ffbc0592` على `codex/director-skills-radar` فوق [#324](https://github.com/nasef6464/almeaago/pull/324) عند `58a86f570633738201cf917668d22eb50a584c99`. الملفات `DirectorSkillsRadar.tsx` و`SchoolDirectorDashboardPage.tsx` وعميل فصول المدرسة واختبار `organizations-director.spec.ts`.
- مدير المدرسة المفوّض وتفعيل `SCHOOL_INTELLIGENCE` ← اختيار مسار ومادة وفصل اختياري وحالة/اسم الطالب ← `GET /api/v1/learning/evidence?source=school_assessment&schoolId=…&pathId=…&subjectId=…` ← خدمة أدلة التعلم ← صلاحية تقارير المدير ووحدة العقد وعضوية المدرسة والفصل ← PostgreSQL `mastery_evidence` و`mastery_evidence_skills` واختبارات المدرسة المالكة. الفصل يُضيّق قائمة الطلاب الحاليين، والمصدر اختبارات المدرسة. تظهر نسبة الإجابات الصحيحة وعددها وعدد الأسئلة والاختبارات، مع حالة غياب القياس. أزيل زر إنشاء التدريب ذي رسالة النجاح المصطنعة؛ مسار التدخل العلاجي غير مغلق.
- **PASS محليًا:** TypeScript وثلاثة سيناريوهات Playwright للمدير تشمل خطأ القراءة وإعادة المحاولة واختفاء الرادار عند تبديل المدرسة إلى نطاق غير مفوض. `TestScopedLearningEvidencePostgres` ناجح على PostgreSQL معزول. تجربة المتصفح مع Go وPostgreSQL فعليين أثبتت 0% مقابل غياب الإجابات، و403 لمدرسة خارج التفويض، وبقاء الدليل بعد تحديث الصفحة وإعادة اختيار المادة، وRTL عند 390/820/1440. الصور و`director-radar-real-pass.log` في `C:/almeaago/tmp-evidence/supervisor-transfer-stack`. المقارنة البصرية المقترنة مع المصدر **PARTIAL**.
- المحاور A/B/D/E/F/G/H، والمهارات `almeaa-api-contract-validator` و`almeaa-rbac-audit` و`almeaa-school-director-validator` و`almeaa-rtl-browser-verifier`. طلب الرادار مسودة فوق #324، وأُعيد تشغيل شريحة E2E التي تعثرت في اختبار صفحة مقرر الطالب في #324. عند اعتماد الأساس، يتطلب التحديث إلى main استعمال عميل الفصول المرقّم الموجود فيه وحفظ تعديلات صفحة المدير واختباراتها في #329 و#330. يبدأ الاستئناف بـ `gh pr list --head codex/director-skills-radar` ثم فحص الطلب و#324. لا دمج أو نشر لهذه الدفعة. بحوث العمليات مؤجلة.

## 29 نوفمبر — بدء تعريب الواجهة ضمن تنظيف الأساس / VERIFIED لشاشة التدخلات

- البند 3 من خطة تنظيف [#332](https://github.com/nasef6464/almeaago/pull/332). مرجع الواجهة `dashboards/admin/SmartClassroomInterventionPanel.tsx` في Legacy `ed28102d7084899856de0371dc2c93a3d602d518`. أساس Go `0e807a4a1acdc2cfc22201a192cf8600182fcedd`، وكود العرض `8e5c10c085a1737d953e5f5807665adf9eb70e75` في `codex/school-interventions-arabic`.
- المشرف والمدير ← شاشة الخطط العلاجية ← `GET /api/v1/interventions/staff` بمدرسة وفصل وحالة ← `learning` وتفويض `organizations` ← PostgreSQL `school_interventions`. تُربط أسماء المهارات ببيانات `GET /api/v1/taxonomy/bootstrap?phase=full` المحمّلة للصفحة. حالات التدخل والقياس السابق وأسماء المهارات تعرض بالعربية، وتبقى معرّفات وقيم التصفية الأصلية في عقد HTTP. ملفات التغيير صفحة `SchoolInterventionsPage.tsx` واختبار `learning-school-interventions.spec.ts`.
- **PASS محليًا:** TypeScript، البناء، ثلاثة اختبارات Playwright وثلاثة اختبارات جرد المسارات. كشف الاختبار قبل الإصلاح غياب اسم المهارة بالعربية. متصفح مع Go وPostgreSQL أثبت التصفية الفعلية بين «قيد المتابعة» و«مكتملة»، وقراءة الدقة من الصف الصحيح بعد إعادة التحميل ورفض المدرسة الأخرى. ثبت التركيز بلوحة المفاتيح وRTL دون تمرير أفقي عند 390/820/1440. الصور والسجل في `C:/almeaago/tmp-evidence/foundation-interventions-real-*`. التكافؤ البصري الكامل مع المصدر **PARTIAL**.
- المحاور D/G/H ومهارات RTL وعقود API والتحقق. قياس البناء للملف الرئيسي 1,828.51 kB و462.50 kB بعد gzip. يظهر تحذير قائم عن تحميل `SharedVideoPlayer`. يحتاج زمن الزيارة الحقيقي إلى قياس مستقل. يبدأ الاستئناف بـ `gh pr list --head codex/school-interventions-arabic` قبل عينة التعريب والتحميل التالية في لوحة الطالب. لا دمج أو نشر.

## 26 نوفمبر — إتمام حزمة M3 (ولي الأمر والمعلم والمدرب والمدير والمشرف) وتحديث P6/P7 / PARTIAL

- Go main `56bcf2dd` بعد دمج حزم M3 الأربع:
  - **M3-A (ولي الأمر):** [PR #318](https://github.com/nasef6464/almeaago/pull/318) (`a0b3869c`) — المهاجرة `000067_m3_parent_parity` (`parent_approval_status`, `parent_approved_by`, `parent_approved_at` على `commerce_payment_requests`)، وتفعيل إرسال التقرير الأسبوعي وموافقات الدفع وفك الارتباط في `internal/parents` و`ParentDashboardPage.tsx`. التحقق: PASS `go test ./internal/parents/...` (7/7)، و`tsc -b`، و`parents-action-truth.spec.ts` (5/5)، وبوابات CI (`backend`, `database`, `frontend`, `overlap`, `e2e 1-3`).
  - **M3-B (معلم المدرسة):** [PR #319](https://github.com/nasef6464/almeaago/pull/319) (`fb9e3c1f`) — إضافة نقطة `GET /api/v1/learning/evidence` بسياسة الحالات الخمس (`unmeasured`, `insufficient`, `support`, `developing`, `ready`) وتبديل المصدر (`school_assessment` / `platform_self_study`)، واستبدال المسودات المحلية والمهارات الثابتة في `TeacherWorkspacePage.tsx` ببيانات الخادم. التحقق: PASS `go test ./internal/learning/...`، و`tsc -b`، و`organizations-teacher-school-scope.spec.ts` (11/11)، و`learning-school-interventions.spec.ts` (3/3)، وجميع بوابات CI الثماني.
  - **M3-C (مدرب المنصة):** [PR #320](https://github.com/nasef6464/almeaago/pull/320) (`3eace13d`) — ربط `PlatformTrainerDashboardPage.tsx` بنقاط `/api/v1/assessments` و`/api/v1/questions` ومنع الاعتماد الذاتي للمدرب (`draft`/`rejected` ↔ `pending_review` فقط). التحقق: PASS `tsc -b`، و`trainer-discussion-entry.spec.ts` (3/3)، وجميع بوابات CI.
  - **M3-D (مدير المدرسة والمشرف):** [PR #321](https://github.com/nasef6464/almeaago/pull/321) (`56bcf2dd`) — توسيع صلاحيات `internal/assessment` عبر `SchoolAuthorizer` (`CanManageSchool`) لتمكين مدير المدرسة والمشرف ضمن مدرستهما فقط دون إضعاف قيود المعلم أو العزل بين المدارس، وتفعيل استطلاع المراقبة الحية كل 10 ثوانٍ وإرسال تنبيهات الطلاب عبر `/api/v1/notifications/admin/send` في `SupervisorDashboardPage.tsx`. التحقق: PASS `go test ./internal/assessment/application/...` (بما فيها `TestSchoolAdminAndSupervisorSchoolAssessmentRBAC`)، و`tsc -b`، و45/45 اختبار Playwright عبر `organizations-director.spec.ts` و`organizations-supervisor-roster-parity.spec.ts` و`supervisor-assignment-isolated.spec.ts`، وجميع بوابات CI السبع.
- **حالة بوابة P6:** تم التحقق في `Database CI` على كل من `PR #318` و`PR #319` و`PR #321` من تطبيق المهاجرات الـ `67` (`000001..000067`) والتراجع عنها وإعادة تطبيقها، إضافةً إلى تمرين `pg_dump`/`psql` المثبت في `PR #309`؛ وتبقى مطابقة `MongoDB -> PostgreSQL` **`BLOCKED`** محليًا دون تصدير معزول من MongoDB.
- **حالة بوابة P7 والخطوة التالية:** اجتازت مسارات M3 اختبارات RTL (`390/820/1440`) في Playwright وفحص `route-inventory.mjs` (`55/55` مسار Legacy، `legacyOnly: []`). المتبقي: حزم M4–M5 (الفصل الذكي، عقود OpenAPI، والمطابقة البصرية بالصور Legacy مقابل Go). تبقى حالة المنصة العامة **`PARTIAL`**.

## 26 نوفمبر — دمج M1 (الإدارة والعمليات والمدارس) و M2 (رحلة الطالب والتقارير والمسارات) وتحديث P6/P7 / PARTIAL

- Go main `9cca0bce` بعد دمج [PR #313](https://github.com/nasef6464/almeaago/pull/313) (`26419df9`) و[PR #315](https://github.com/nasef6464/almeaago/pull/315) (`9cca0bce`).
- **إنجازات PR #313 (حزمة M1 — الإدارة والعمليات والذكاء الاصطناعي والمدارس):**
  1. تطبيق المهاجرة `000065_m1_admin_ops_ai` وربط حصص الذكاء الاصطناعي للمدارس (`internal/ai`)، وتصدير النسخ الاحتياطية لـ 10 جداول وإعدادات التكامل/SEO (`internal/operations`)، وإحصائيات وعقود المدارس (`internal/organizations`)، وصلاحيات التجارة (`internal/commerce`)، و`api/openapi/openapi.yaml`.
  2. تحديث واجهات `AiAdminPage` و`BackupAdminPage` (حالة فارغة صادقة وفحص ملفات JSON للقراءة فقط دون استعادة وهمية) و`PlatformIntegrationsAdminPage` و`SchoolsAdminPage` و`AdminDashboardShell` (تفعيل `ThemeToggle` و`SearchModal` ورابط السلة والإشعارات).
  3. **التحقق:** PASS `go vet` واختبارات Go/PG، و`tsc -b`، و`admin-skills-separation.test.mjs` (11/11)، وPlaywright `m1-admin-ops-parity.spec.ts` (4/4)، واجتياز جميع بوابات GitHub Actions السبع (`backend`, `database`, `frontend`, `overlap`, `e2e 1-3`).
- **إنجازات PR #315 (حزمة M2 — الطالب والتقارير والمسارات والسياسات):**
  1. تطبيق المهاجرة `000066_m2_student_parity` وإضافة مسارات وخدمات Go/PG لحجز الحصص (`/api/v1/session-bookings`)، وملخص إنجازات ودورات المتعلم (`/api/v1/learning-progress/achievements` و`courses/summary`)، وسؤال وجواب واللقاءات المباشرة (`/api/v1/learning-spaces/qa`)، وسياسة أدلة التقارير (`internal/reporting`).
  2. إضافة صفحات `BookSessionPage` و`LiveSessionsPage` و`LiveSessionLobbyPage` و`MyRequestsPage` و`QAPage` و`QuizGeneratorPage`، واستكمال تطابق `StudentDashboardPage` و`ReportsPage` و`CoursesPage` و`CourseOverview` و`AssessmentFollowUpSkills`.
  3. **التحقق:** PASS `go vet` واختبارات Go/PG، و`tsc -b`، و`student-dashboard-parity.spec.ts` (2/2)، و`student-report-skill-focus.spec.ts` (4/4)، و`m2-student-parity.spec.ts` (6/6 شاملة `390/820/1440` RTL)، و`course-system-parity.spec.ts`، وفحص `route-inventory.mjs` (`55/55` مسار Legacy، `legacyOnly: []`)، واجتياز جميع بوابات GitHub Actions الثماني (`backend`, `database`, `frontend`, `overlap`, `review-saved`, `e2e 1-3`).
- **حالة بوابة P6:**
  - تم التحقق آليًا في `Database CI` على `PR #313` و`PR #315` من تطبيق المهاجرات الـ `66` (`000001..000066`) كاملةً والتراجع عنها وإعادة تطبيقها، إضافةً إلى تمرين `pg_dump`/`psql` المثبت في `PR #309`.
  - **مطابقة البيانات الفعلية (`MongoDB -> PostgreSQL`):** تظل **`BLOCKED`** محليًا لعدم توفر نسخة تصدير معزولة من MongoDB (`*.bson`/`*.archive`) أو أدوات `mongod`/`mongorestore` محليًا، مع الالتزام التام بعدم الاتصال بالإنتاج.
- **حالة بوابة P7 والخطوة التالية:**
  - تم اجتياز اختبارات Playwright RTL (`390/820/1440`) لفحوص M1 وM2، وتبقى حزم M3–M5 (أدوار المعلم/المدرب/المدير/المشرف، الفصل الذكي وعقود OpenAPI، والمطابقة البصرية المتقابلة بالصور Legacy مقابل Go `HEADER-VISUAL-EXACT-001`) وبقية فجوات `gap-register.json` المفتوحة. تبقى حالة المنصة العامة **`PARTIAL`**.

## 25 نوفمبر — مراجعة إدارة المسار والمرحلة والمادة وإتاحة ساحة التعلم / PARTIAL

- أصل Codax `ed28102d7084899856de0371dc2c93a3d602d518`، وقاعدة Go `26419df93cc3398d1da435745df78074a18c383f`. إصلاح الحذف `e03f9ae69eab0b5bcf901e42780858c32b99fc73` في [مسودة #316](https://github.com/nasef6464/almeaago/pull/316) و[فحوصها](https://github.com/nasef6464/almeaago/pull/316/checks).
- PASS رحلة متصفح محلية بحساب مدير اختباري على Go وPostgreSQL 18 وRedis. أنشأ المدير المسار والمرحلة والمادة، وعدّل أسماءها، وأخفاها وأظهرها بعد التحديث. عاد وصول الطالب لساحة المادة برمز 200 بعد الإظهار، ورُفض الوصول عند الإخفاء برمز 404. رفض الخادم حذف العناصر المرتبطة برمز 409، ونجح حذف العناصر التجريبية غير المرتبطة ابتداءً بالمادة. PASS عبر HTTP للرفض من حساب الطالب وللأرشفة والاسترجاع على المستويات الثلاثة.
- المدير ← إدارة المسارات ← `POST/PATCH/DELETE /api/v1/taxonomy/admin/{paths,levels,subjects}` ← تحقق الدور وCSRF ومعاملة PostgreSQL وسجل الحذف ← إخلاء نسختي التصنيف العام في Redis بعد نجاح المعاملة ← `GET /api/v1/taxonomy/bootstrap?phase=core` وقراءة ساحة المادة عند الطالب. RED مثبت لبقاء المحذوف في قائمتين محملتين مسبقًا. GREEN بعد إخلاء Redis على النجاح. PASS حزم Go للتصنيف ودليل إتاحة المادة والتجارة على PostgreSQL معزول.
- VERIFIED على مستوى المحتوى. ظهر موضوع مجاني وموضوع مقفول من إعداد كل عنصر للطالب. PARTIAL على مستوى المادة. حفظ المدير `lockSkillsForNonSubscribers:true` وبقي الموضوع المجاني مفتوحًا في استجابة ساحة التعلم. مفاتيح القفل المناظرة موجودة في واجهة المدير ويلزم إثبات أثر كل منها منفردًا. تبويب مكتبة المادة يتيح الإضافة والفتح، وتوجد واجهة API لتحديث الملف يلزم ربط أدواتها من نفس السياق. إنشاء المحاكي السريع يعيّن `accessType: free` حاليًا.
- لقطات Go للمدير عند 390/820/1440 في `C:/almeaago/tmp-evidence/taxonomy-workspace-audit/screenshots`. هذه لقطات Go من حساب معزول. التطابق البصري الشامل مع القديم ما زال PARTIAL. اختبار واجهة إضافي بمحاكاة HTTP أعطى 35 PASS و5 FAIL في حالات الأرشفة وإعادة المحاولة وبعض مهل التحميل. إثباتات المتصفح المتصل وفحوص المستودع مسجلة كلٌ على حدة.
- المحاور المتأثرة هي الأداء ودقة الظهور، سلامة العلاقات والصلاحيات، وتجربة المدير وجودة الإثبات. طُبقت مطابقة الأصل وعقود API وحماية تصنيف المحتوى. الإجراء التالي بعد مراجعة #316 هو تدقيق سياسة قفل المادة حسب النوع، ثم ربط إدارة المكتبة من مساحة المادة بخدماتها الحالية. أول أمر للاستئناف `gh pr checks 316`.

- **إعادة المطابقة في 29 نوفمبر:** حُلّ تعارض التوثيق مع `main` عند `0e807a4a1acdc2cfc22201a192cf8600182fcedd` وحُفظت إدخالات الطرفين. فرق #316 عن `main` محصور في إصلاح الإخلاء بعد الحذف `e03f9ae6` واختباره والتوثيق. **PASS** لحزم التصنيف مع 68 ترحيلًا على PostgreSQL محلي وRedis مخصص، بما فيه `deleted_taxonomy_disappears_from_the_warmed_public_cache` ونطاق الظهور والصلاحيات. سجل `C:/almeaago/tmp-evidence/taxonomy-316-reconcile-migrated.log`. بوابات الاختبارات التي تحتاج خصائص تشغيل مستقلة تظهر SKIP في السجل. لا تغيير واجهة في مصالحة الفرع، وإثبات البصريات السابق PARTIAL. التحقق التالي `gh pr checks 316` على الرأس المرفوع ثم مراجعة تعارض #314. مصالحة المصدر لا تعني الدمج إلى `main`.

## 25 نوفمبر — تقسيمة لوحة الطالب وإزالة التكرار / PARTIAL

- الأصل `ed28102d7084899856de0371dc2c93a3d602d518` من `almeaacodax/main`، وقاعدة Go `9e15d9f6bf56bd6725674e0a19fcc65f965e02f9`، وكود الواجهة `9cd9871b01873d9fcb54b064a9080a250be967f5`. [مسودة PR #314](https://github.com/nasef6464/almeaago/pull/314) · [فحوص GitHub](https://github.com/nasef6464/almeaago/pull/314/checks).
- عادت أقسام التعلم والرحلة والاختبارات والأدوات والدعم بترتيب القائمة المرجعية. «تقاريري» داخل الرحلة. «الاختبارات السابقة» و«الاختبارات المدرسية» و«الاختبارات المحاكية» تبويبات مستقلة، والتدريب العام رابط اختياري داخل السجل. بقيت عناوين الروابط السابقة صالحة عبر التحويل الداخلي للتبويب. أزيل تكرار المراجعة والاختبارات والتقارير من الاختصارات، وبقي اقتراح واحد في النظرة العامة يعتمد على التكليف القابل للبدء أو ينقل إلى المسار الذكي. أزيلت بطاقات السرعة والإحالة من النظرة العامة لمطابقة القائمة المرجعية وتقليل التشتت. وُضع زر القائمة أعلى المساعد الصوتي على الجوال.
- مسار الإثبات: الطالب ← تبويب الاختبارات المدرسية ← `GET /api/v1/assessment-assignments/mine` و`POST /api/v1/assessment-assignments/{id}/start` ← خدمة التكليف والمحاولات في Go ← PostgreSQL ← الاختبارات السابقة تقرأ `GET /api/v1/assessment-attempts/results`. المحاكيات تستعمل كتالوج المحاكيات القائم. «تقاريري» تستعمل `ReportsPage` ← `GET /api/v1/reports/overview` و`GET /api/v1/reports/results` ← خدمة التقارير ونطاق الطالب.
- PASS `TestPreparedQuizLiveBrowser` مع خيار `PREPARED_SCHOOL_ASSIGNMENT=1` على PostgreSQL 18 محلي معزول. بدأ الطالب تكليفه من اللوحة، وسلّمه، وفتح مراجعته، ثم عاد إلى تبويب الاختبارات السابقة ووجد النتيجة المخزنة. تأكد الاختبار أيضًا من رفض طلب مراجعة المحاولة من طالب آخر.
- PASS بناء الواجهة وTypeScript و`git diff --check` و`go build ./cmd/api` وحزم HTTP للاختبارات والتقارير. PASS 13 حالة Playwright محلية ببيانات اختبار، تشمل المقاسات 390×844 و820×1180 و1440×900 RTL والرجوع وإعادة التحميل وتركيز المهارة وحالة عدم وجود أدلة. FAIL متوقع قبل الإصلاح عند اختلاف تسميات الاختبارات وعند تداخل زر القائمة مع المساعد الصوتي. جرت إعادة الاختبار بعد تصحيح فشل إعداد بيانات الواجهة ومحدد العنصر المخفي على الجوال.
- صور الأصل وGo من متصفح محلي وبنفس الدور والمقاسات، مع بيانات محتوى وتكليفات مختلفة بين العرضين. تثبت الصور المقارنة لترتيب القائمة، وتبقى مطابقة النظرة العامة والهيدر ومحتوى التقرير كاملةً PARTIAL. [390 الأصل](../../evidence/student-dashboard-navigation-2026-11-25/legacy-390.png) · [390 Go](../../evidence/student-dashboard-navigation-2026-11-25/go-390.png) · [820 الأصل](../../evidence/student-dashboard-navigation-2026-11-25/legacy-820.png) · [820 Go](../../evidence/student-dashboard-navigation-2026-11-25/go-820.png) · [1440 الأصل](../../evidence/student-dashboard-navigation-2026-11-25/legacy-1440.png) · [1440 Go](../../evidence/student-dashboard-navigation-2026-11-25/go-1440.png).
- المحاور المتأثرة: تجربة الطالب، دقة عرض الأدلة التعليمية، صيانة مسارات التنقل، والتحقق. طُبقت مهارات مطابقة الأصل، رحلة التعلم، RTL ومراجعة الفروع. تبقى مطابقة عناصر النظرة العامة المعتمدة مثل آخر الإنجازات واستمرارية النشاط ببيانات فعلية، والتقسيم الداخلي للتقارير. عند الاستئناف يبدأ التحقق بـ `gh pr checks 314`. تغيير الإنتاج يتطلب تفويضًا مستقلًا.
- **مصالحة 29 نوفمبر:** جُمعت تقسيمة #314 مع تحديث #315 في قاعدة `0e807a4a`. احتُفظ بالمسارات والنشاط من Go، وتوجيه الأدوار إلى لوحاتهم، والحجز داخل «جلساتي»، وأُبقيت روابط التبويبات السابقة والقائمة من دون اختصارات مكررة. PASS لفحص TypeScript وبناء Go واختبارات HTTP للاختبارات والتقارير. تُراجع نتائج المتصفح وCI على الرأس النهائي في الطلب. الصور السابقة تظل دليلًا جزئيًا.

## 25 نوفمبر — تركيز المهارة عبر URL في التقارير وصدق إجراءات ولي الأمر (PR #311 و PR #312) / PARTIAL

- Go main `035d67ef` بعد دمج [PR #311](https://github.com/nasef6464/almeaago/pull/311) و[PR #312](https://github.com/nasef6464/almeaago/pull/312) (`f2a0bcf9`) فوق [PR #310](https://github.com/nasef6464/almeaago/pull/310) (`3469085d`).
- **إنجازات PR #311 (تركيز `skillId` في `/reports` للطالب):**
  1. تحديث `apps/web/src/features/reporting/pages/ReportsPage.tsx` لقراءة معامل `skillId` من الرابط، وإبراز بطاقة المهارة المستهدفة (`data-testid="focused-skill-card"`) وتقديمها أعلى القائمة مع زر «عرض كل المهارات» لإلغاء التركيز، وإظهار إشعار واضح عند عدم وجود المهارة ضمن المهارات الضعيفة.
  2. PASS 7 اختبارات Playwright في `apps/web/tests/e2e/student-report-skill-focus.spec.ts` و`student-report-scope-failure.spec.ts` عند مقاسات `390 / 820 / 1440` RTL و`tsc -b` واجتياز بوابات CI (`frontend`, `overlap`, `e2e 1-3`).
- **إنجازات PR #312 (صدق تفضيلات وإشعارات ولي الأمر `PARENT-ACTION-TRUTH`):**
  1. تحديث `apps/web/src/features/parents/pages/ParentDashboardPage.tsx` لاستبدال حالة تبديل واتساب المحلية الوهمية بقراءة وحفظ فعليين عبر `GET/PATCH /api/v1/notifications/me/preferences` مع CSRF و`expectedRevision`، وتحويل زر التبديل إلى عنصر `role="switch"` يقبل النقرات ويدعم إظهار أخطاء الخادم (`role="alert"`) دون تغيير كاذب للحالة، وإزالة بيانات الموافقات الوهمية لصالح حالة فارغة صادقة.
  2. PASS 7 اختبارات Playwright في `apps/web/tests/e2e/parents-action-truth.spec.ts` و`parents-dashboard.spec.ts` عند `390 / 820 / 1440` RTL و`tsc -b` واجتياز بوابات CI (`frontend`, `overlap`, `e2e 1-3`).
- **ما تبقى (حالة المنصة العامة `PARTIAL`):** استكمال حزم M1–M5 في الـworktrees المعزولة، وبقية فجوات `gap-register.json`، ومطابقة MongoDB في P6 (محجوبة دون نسخة معزولة)، والاعتماد البصري والرحلات الشاملة P7.

## 25 نوفمبر — تثبيت مهارة نسخة السؤال في الاختبار المنشور

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518`، Go baseline لتجربة RED `b4ad0d1f053b391b9636f42f61a6e829c32c4d6b`، كود الشريحة `45a97cf13e032dfb3c73b75e84d20f8cb5baba02` في [PR #310](https://github.com/nasef6464/almeaago/pull/310). السلوك VERIFIED محليًا للحالة أدناه. حالة المطابقة العامة PARTIAL.
- RED على Go baseline. بعد نشر اختبار يشير إلى السؤال v1، عدّل مدير المنصة مهارة السؤال وإجابته من مسار اعتماد بنك الأسئلة. احتفظ الطالب بدرجة v1 الصحيحة وتسرّب تصنيف v2 إلى تحليل المحاولة ودليل الإتقان. لا يُعد ذلك فرقًا بصريًا مثبتًا عن Legacy.
- المدير ← نشر الاختبار ← `POST /api/v1/assessments/{id}/publication` ← `assessment_version_questions`، ثم `PATCH /api/v1/questions/{id}/workflow` و`POST /api/v1/questions/{id}/versions` ← تحقق Go من الدور وحالة المراجعة و`expectedCurrentVersion` ← `question_version_taxonomy` و`question_version_taxonomy_skills` داخل معاملة تعديل السؤال. الطالب ← التسليم ← `POST /api/v1/assessment-attempts/{id}/submit` بحقل `submissionKey` ← Go يستخدم تصنيف نسخة السؤال المثبّتة ← `mastery_evidence` و`mastery_evidence_skills` ← التحليل والمراجعة و«تقاريري» بعد التحديث.
- PASS تجربة React وGo وPostgreSQL لثبات الدرجة والمهارة ومراجعة السؤال الأصلي بعد تحديث الصفحة. أعاد طلب التسليم بنفس المفتاح النتيجة نفسها ووجد اختبار SQL صف نتيجة واحدًا ودليلًا واحدًا وربطًا واحدًا بالمهارة الأصلية. رُفضت مراجعة المحاولة بحساب طالب آخر. PASS فحص وحدات Go الأربع، وتكامل الاختبار الذاتي والمُعد والمحاكي على PostgreSQL، وتطبيق الترحيل 000064 ثم التراجع عنه وإعادة تطبيقه في قاعدة معزولة.
- الصور `assessment-version-taxonomy-{390,820,1440}.png` من الجديد، مع تحذير عدم تحميل خط المنصة في الخادم التجريبي. لم تُلتقط صور أصل مقترنة. نسخ الأسئلة التي استُبدلت قبل وجود الأرشيف لا تُنسب إليها المهارة الحالية، ولا يُعاد كتابة الأدلة المخزنة سابقًا. لم يُنفّذ نشر.
- إعادة التحقق: اضبط `PREPARED_QUIZ_LIVE_BROWSER=1` و`PREPARED_SKILL_VERSION_TEST=1` و`PREPARED_QUIZ_TEST_FILTER=تصنيف السؤال المنشور` وعنوان PostgreSQL تجريبي معزول في `ASSESSMENT_SELF_SCHEMA_TEST_DATABASE_URL` ثم شغّل `go test ./internal/assessment/repository/postgres -run '^TestPreparedQuizLiveBrowser$' -count=1 -v`. أُضيف الفحص إلى Database CI بعد دمج #309. راجع CI على رأس PR. الخطوة التالية تحقق نتيجة اختبار بمهارات متعددة قبل بدء قياس تغطية الجاهزية.

## 25 نوفمبر — بوابة P6: تمرين النسخ الاحتياطي والاستعادة وتكاملات التجارة على PostgreSQL 18 / PARTIAL

- Go main `7895368bb1c35f0a0beacf52d2a698c845ad0cef` بعد دمج [PR #309](https://github.com/nasef6464/almeaago/pull/309).
- **إنجازات PR #309 (تمرين P6 على `postgres:18` في GitHub Actions `Database CI`):**
  1. تطبيق جميع المهاجرات الـ 63 (`*.up.sql`) ثم التراجع الكامل عنها (`*.down.sql` بترتيب عكسي) وإعادة تطبيقها من الصفر والتحقق من كافة القيود والفهارس والمشغلات.
  2. تنفيذ تمرين `pg_dump --no-owner --no-acl` ثم استعادته إلى قاعدة تحقق مستقلة `almeaa_restore_verify` عبر `psql -v ON_ERROR_STOP=1` مع مطابقة عدد الجداول وسلامة بذور `ai_provider_settings`.
  3. تشغيل اختبارات تكامل التجارة (`internal/commerce/repository/postgres` عبر `COMMERCE_JOURNEY_TEST_DATABASE_URL`) مباشرة على القاعدة المستعادة `almeaa_restore_verify`.
  4. PASS بوابة `database` (3m 53s) و`overlap` (7s) في GitHub Actions دون أي اتصال بقواعد الإنتاج.
- **ما تبقى من P6/P7:** تمرين مطابقة البيانات الفعلي (`MongoDB -> PostgreSQL` reconciliation) ضد نسخة تصدير معزولة من Legacy (إن وُجدت بيانات إنتاجية مستهدفة للترحيل)، ثم الاعتماد البصري المتقابل P7 على المقاسات الثلاثة (`390 / 820 / 1440`). حالة المنصة العامة تبقى **`PARTIAL`**.

## 25 نوفمبر — إصلاح تعدد نطاقات WEB_ORIGIN في OAuth واستعادة حالة الدفع عبر Tap paymentReturn / PARTIAL

- Go main `d02fa27884a2838cb3600d618c97db2f357e3127` بعد دمج [PR #307](https://github.com/nasef6464/almeaago/pull/307) و[PR #308](https://github.com/nasef6464/almeaago/pull/308).
- **إنجازات PR #307 (إصلاح `WEB_ORIGIN` متعدد النطاقات في OAuth):**
  1. إصلاح `internal/identity/transport/http/handler.go` بحيث يتم تحليل `WEB_ORIGIN` المفصول بفواصل إلى قائمة نطاقات `http/https` معتمدة (مع رفض `*` وبيانات الدخول في الرابط)، بدلاً من دمج النطاقات مع بعضها في رابط إعادة التوجيه.
  2. حفظ النطاق المطابق عند بدء `/google/start` في كوكي `almeaa_google_oauth_origin` (HttpOnly) وإعادة التوجيه إليه عند العودة أو الخطأ مع الرجوع الآمن للنطاق الأساسي عند التلاعب.
  3. PASS جميع اختبارات `internal/identity/...` بما فيها `TestParseAllowedWebOriginsFiltersInvalidAndPreservesOrder` و`TestMultiOriginWebOriginOAuthRedirectsUseSingleAllowlistedOrigin` واجتياز بوابتي `backend` و`overlap` في GitHub Actions.
- **إنجازات PR #308 (استعادة حالة الدفع عند العودة من Tap `paymentReturn=1`):**
  1. تحديث `apps/web/src/features/commerce/pages/CheckoutPage.tsx` لاسترجاع طلب الدفع المطابق عبر `requestId` من معاملات الرابط عند العودة من بوابة Tap (`?productId=...&requestId=...&paymentReturn=1`) حتى في حال غياب مفتاح الاستعادة المحلي أو تحول الطلب بالفعل عبر Webhook إلى `paid`/`failed`/`cancelled`.
  2. إضافة تغذية راجعة صادقة لحالة السداد دون أي منح صلاحيات وصول من الواجهة.
  3. PASS جميع اختبارات Playwright الـ 12 في `apps/web/tests/e2e/commerce-checkout.spec.ts` وفحص `tsc -b` واجتياز بوابات `frontend` و`overlap` و`e2e (1-3)` في GitHub Actions بنسبة 100%.
- حالة المنصة العامة تظل **`PARTIAL`** حتى استكمال بوابات P5–P7 المتبقية.

## 25 نوفمبر — دمج ثبات مسودات ودورات المدرب وإثبات تبويبات المشرف السبعة ومساحة المعلم / PARTIAL

- Go main `57bec0def4d20f8ab08600a3cff4b3239cb2b70f` بعد دمج [PR #305](https://github.com/nasef6464/almeaago/pull/305) و [PR #304](https://github.com/nasef6464/almeaago/pull/304). الفحوصات الآلية في GitHub Actions (`frontend`, `overlap`, `e2e 1-3`) اجتازت 100% أخضر على رأسي الدمج.
- **إنجازات PR #304 (مساحة المعلم):**
  1. حفظ مسودات التكليفات والاختبارات محلياً في `localStorage` مفتاح (`almeaa_teacher_assessment_drafts_${schoolId}`) لضمان استمرارها وبقائها بعد إعادة التحميل (Reload) دون ادعاء نجاح خادم زائف.
  2. إضافة واجهة إدارة المسودات في التبويب السادس مع عداد وأزرار حذف المسودة وتغذية راجعة صادقة.
  3. استبدال قائمة الطلاب الوهمية الثابتة بقائمة طلاب حقيقية ديناميكية مسترجعة من الخادم عبر `organizationsClient.students(schoolId, classId)`.
  4. اختبار Playwright مخصص في `apps/web/tests/e2e/organizations-teacher-school-scope.spec.ts` أثبت استمرار المسودة واختفاءها فقط عند الحذف وحصر الطلاب في الفصل والمدرسة.
- **إنجازات PR #305 (مساحة المدرب وتبويبات المشرف السبعة):**
  1. حفظ مسودات الدورات التدريبية للمدرب محلياً في `localStorage` (`almeaa_trainer_course_drafts_${userId}`) مع إمكانية حذفها وواجهة مخصصة بالتبويب الثاني وزر «إنشاء مسودة دورة جديدة».
  2. حفظ مواعيد اللقاءات التدريبية المباشرة المجدولة محلياً في `localStorage` (`almeaa_trainer_live_sessions_${userId}`) مع عناصر إلغاء اللقاء وإصدار رمز PIN صادق.
  3. إثبات عمل واجهات التبويبات السبعة للمشرف في اختبار Playwright شامل `organizations-supervisor-roster-parity.spec.ts`:
     - التبويب 1 (overview): مؤشرات الأداء والبطاقات الإحصائية (85%, 2, 90%).
     - التبويب 2 (students): جدول الطلاب وملف ذكاء الطالب (`StudentIntelligenceProfile`).
     - التبويب 3 (live-sessions): مكون `LiveSessionsManager` مع إظهار حالة عدم وجود حصص صادقة أو حالة الخطأ والتراجع.
     - التبويب 4 (tests): مكون `SupervisorTestsManager` مع فلترة الاختبارات المحاكية والرسمية.
     - التبويب 5 (live-monitoring): شاشة المراقبة اللحظية مع مؤشر `متصل (0 نشط)`.
     - التبويب 6 (skills): خريطة مهارات الفصل (`ClassSkillsMapPanel`).
     - التبويب 7 (reports): تقارير أداء الفصل وجدول التوزيع وتصدير CSV.
     - عزل المدارس: التأكد من اختفاء طلاب المدرسة 1 عند اختيار المدرسة 2.
  4. اختبار Playwright مخصص في `apps/web/tests/e2e/public-user-workspaces-parity.spec.ts` أثبت استمرار مسودة الدورة واللقاء المباشر للمدرب بعد إعادة التحميل.
- حالة المنصة العامة: **`PARTIAL`**، ولا يتم الإعلان عن الاكتمال إلا بعد استيفاء كافة بوابات الجودة P0–P7.

## 24 نوفمبر — حفظ نطاق المسار والمادة عند فتح التقرير / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518`، Go main `a63d543aa752bc574e4a2569cf51dfc2feb83d05` بعد دمج #300 محليًا، كود الشريحة `a44992109028acb0226a8039cce32f4ddd9711fd` على فرع [PR #301](https://github.com/nasef6464/almeaago/pull/301). لا تعارض مع ملفات #300. يلزم فحص CI للرأس المرفوع.
- الطالب ← النتيجة ← «تابع الخطة» ← رابط يحمل المسار والمادة والمهارة ← صفحة `/reports` تحتفظ بالمسار والمادة عند تحميل التصنيف ← `GET /api/v1/reports/overview` و`GET /api/v1/reports/results` ضمن صلاحية الطالب ومرشحات المسار والمادة ← PostgreSQL ← عرض نتيجة الطالب. معرّف المهارة يُمرر في الرابط لكن صفحة التقارير لا تعرض تركيز مهارة محددة بعد.
- PASS `report-link-live.log` على Go/PostgreSQL ومتصفح لفتح التقرير من النتيجة مع اختيار المسار والمادة وظهور المحاولة والعودة للمراجعة. PASS ثلاث حالات متصفح ببيانات معزولة لتغيير النطاق وفشل القراءة والتعافي عند 390/820/1440 في `report-link-web.log`. PASS TypeScript وGo للحزم المتأثرة بعد دمج main و`git diff --check`.
- لم تُثبت مطابقة التقارير الكاملة أو اختيار المهارة نفسها أو حجز المتابعة. لقطات جديدة مقترنة مع Legacy غير متاحة لهذه الشريحة. حالة Vercel السابقة PENDING ولا تعني نشرًا.
- الاستئناف: تتبع عرض المهارة المحددة في التقرير وعقد حجز المتابعة، وفحص CI بعد رفع الرأس. أول أمر: `rg -n "skillId|selectedSkill|buildSkillReportActionLink|book-session" C:/almeaago/almeaacodax/pages/Reports.tsx apps/web/src/features/reporting`.

## 24 نوفمبر — بطاقات إجراءات النتيجة / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518` وGo main `d0afc757a41e42e7f7e9159a1fe273262e5784cd`. الكود `b57358254bdcd12037391c411de14c7586510581` على فرع [PR #301](https://github.com/nasef6464/almeaago/pull/301).
- أضيفت بطاقات فتح الشرح وتدريب الموضوع وملف الدعم في ملخص نتيجة المهارة. الروابط تستخدم موضوع التأسيس المثبت وتبقى الأذونات في الوجهة. PASS `action-cards-live.log` لطلب النتيجة من Go/PostgreSQL والتحقق من روابط الشرح والملف والتدريب وفتح وجهاتها في رحلة الطالب. PASS TypeScript و`git diff --check`.
- لا توجد وجهة `/book-session` أو بديل مثبت في كود Go بحسب البحث المحلي، لذلك بطاقة حجز المتابعة من Legacy لم تُستعد. يلزم تتبع عقد الحجز وملكيته قبل تنفيذها. لا توجد صور مقترنة لهذه البطاقات، ومطابقة القسم كله غير مثبتة.
- الاستئناف: تحقق من وجهة الحجز وإجراءات التقرير المرتبطة بنطاق المهارة وحالات عدم توفر الأدلة، ثم صور Legacy/Go ومراجعة CI النهائي. أول أمر: `rg -n "book-session|bookSessionLink|buildSkillReportActionLink" C:/almeaago/almeaacodax apps/web/src internal`.

## 24 نوفمبر — مسار ما بعد الاختبار / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518`، Go main `d0afc757a41e42e7f7e9159a1fe273262e5784cd`، كود الشريحة `5c1db45bea3caf087928a68cbe4d38839159112f` على فرع [PR #301](https://github.com/nasef6464/almeaago/pull/301).
- أضيفت خطوات المراجعة والشرح وتدريب الموضوع والتقرير في ملخص النتيجة مع حالة لا توجد فيها مهارة ضعيفة. رابط التدريب يستخدم موضوع التأسيس المرتبط صراحة عندما يتوفر. PASS ست حالات متصفح معزولة في `journey-steps-final.log` وفحص TypeScript. PASS `journey-steps-live-final.log` لرحلة Go/PostgreSQL شملت رابط تدريب الموضوع، والتقرير والمساعد والمراجعة. فشل التشغيل الأول بسبب تعدد ظهور اسم الموضوع في محدد الاختبار وصُحح المحدد.
- التصنيف PARTIAL: تختلف بنية وأيقونات القسم عن Legacy، ولم تُستعد بطاقات الإجراءات المباشرة وحجز المتابعة أو رابط التقرير بنطاق المهارة. حالات عدم وجود الأدلة وكل المهارات المتقنة لم تُثبت بصور متقابلة. فحص CI مطلوب على الرأس بعد الرفع.
- الاستئناف: أكمل بطاقات الإجراءات المتبقية وفق الأصل وتتبع توفر وجهة حجز المتابعة، ثم صور RTL متقابلة وفحص كافة الحالات. أول أمر: `rg -n "nextActionCards|bookSessionLink|postResultJourney" C:/almeaago/almeaacodax/pages/Results.tsx`.

## 24 نوفمبر — رحلة طالب في تكليف مدرسة / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518`، Go main `d0afc757a41e42e7f7e9159a1fe273262e5784cd`، كود الاختبار `cba4a3c5bdff30e882b36edf20fc7e48dcbd6b2a` في [PR #301](https://github.com/nasef6464/almeaago/pull/301). المسودة مرفوعة وتحتاج فحص CI على الرأس النهائي.
- PASS `school-live-2.log` في Go/PostgreSQL معزولين: تكليف اختبار منشور لمدرسة، فتح الطالب للتكليف من واجهته، الإجابة والتسليم، ظهور النتيجة في السجل ومراجعة الإجابة الصحيحة، ورفض طالب آخر قراءة المحاولة. أُنشئت بيانات المدرسة والتكليف مباشرة في قاعدة الاختبار، لذا لا يثبت ذلك إنشاء مدير المدرسة للتكليف عبر واجهته أو اختبارًا محاكيًا مدرسيًا. فشل تجهيز الاختبار الأول بسبب جمع عبارات SQL ذات المعاملات، ثم صُححت بيانات الاختبار.
- PASS `school-audience.log` لعزل جمهور المدرسة، و`school-assessment-browser-final.log` لخمس حالات واجهة باستجابات معزولة، و`mock-browser-final.log` للمحاكي المنشور بمادتين. لقطات Legacy/Go المقترنة للحالة المدرسية والاعتماد البصري الكامل غير متاحة في هذه الدفعة.
- الاستئناف: راجع طلب الدمج والفحوص على رأسه النهائي، واستكمل فروق النتيجة والتقارير وطرق المدرسة والمحاكي في واجهات الإنشاء والأدوار. أول أمر: `gh pr view 301 --json headRefOid,statusCheckRollup,mergeable,isDraft`.

## 24 نوفمبر — متابعة المحاكي والمدرسة ورفع المسودة / PARTIAL

- [PR #301](https://github.com/nasef6464/almeaago/pull/301) مسودة مرفوعة. الرأس `298398554e7b0f80ce109c4c4600898d92e1c1c5` نجحت عليه فحوص backend وdatabase وfrontend وoverlap وأقسام e2e الثلاثة. حالة Vercel كانت PENDING عند الفحص. الوثائق التالية تغير الرأس وتستلزم إعادة التحقق.
- PASS `.tmp/student-review-notes/mock-browser-final.log` رحلة محاكي صارم بمادتين على Go/PostgreSQL معزولين. PASS `school-audience.log` لاختبار جمهور المدرسة عبر قاعدة محلية ومهاجرات فعلية. PASS خمس حالات واجهة باستجابات معزولة في `school-assessment-browser-final.log` للتكليفات والجلسات. تجاوز اختبار التكليف في التشغيل الأول مهلة 30 ثانية ثم نجح عند زيادة المهلة في إعادة التشغيل.
- لا تثبت هذه الأدلة رحلة اختبار مدرسي كاملة من إنشاء المدرسة حتى استلام الطالب نتيجته على Go/PostgreSQL، أو تطابق جميع حالات شاشة الطالب مع Legacy. لا دمج أو نشر حتى استكمالها وفحص الرأس النهائي. الاختبار الذاتي الحقيقي ونتيجته في التقرير موثقان في الإدخال التالي.
- الاستئناف: إعداد رحلة تكليف مدرسي حقيقية من مستخدم مخول إلى الطالب والنتيجة وتقاريره، وفحص بقية حالات واجهة الطالب مقارنة بالأصل. أول أمر: `rg -n "TestSchoolWideAssignmentLearnerAudiencePostgres|NewAssignments|StartAssigned" internal/assessment`.

## 24 نوفمبر — استعادة اختبار متصفح الاختبار الذاتي / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518`، Go main `d0afc757a41e42e7f7e9159a1fe273262e5784cd`، كود الاختبار `afd12c0a5e8f7a980efac7a7bde711cd523eeb71` على `fix/student-review-notes`. الفرع مرفوع وPR مسودة [#301](https://github.com/nasef6464/almeaago/pull/301)، وفحوص الرأس السابق جارية.
- استعيد `self-quiz-live.spec.ts` ومشغل Go يستخدم إعداد Playwright محليًا ويهيئ خدمات التقارير وبيانات اختبار معزولة. PASS في `.tmp/student-review-notes/self-browser-live-2.log` لإنشاء اختبار ذاتي من الواجهة وتسليمه ووجوده في سجل المحاولات وفتح النتيجة من «تقاريري» ثم إظهار الإجابة الصحيحة. فشل الاختبار الأول في توقع HTTP 201 بينما الاستجابة الفعلية 200 وصُحح توقع الاختبار.
- اختبارات المحاكي والمدرسي، صور Legacy/Go المتقابلة والـCI على الرأس النهائي لم تثبت بعد. المسودة ليست جاهزة للدمج أو شهادة اكتمال الرحلة.
- الاستئناف: تحقق من المحاكي والمدرسي ومن استمرار CI بعد رفع هذا الرأس، ثم أكمل حالات النتيجة وواجهة التقارير. أول أمر: `rg -n "^test\\(" apps/web/tests/e2e/prepared-quiz-live.spec.ts`.

## 24 نوفمبر — نتيجة الاختبار الذاتي في تقارير الطالب / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518` وGo main `d0afc757a41e42e7f7e9159a1fe273262e5784cd`. الكود المحلي `31594bc57eeff9b02f2ab0bd7e810f5a156eea59` في `fix/student-review-notes`؛ لا PR أو دمج أو نشر وCI SKIPPED.
- الاختبار الذاتي كان موجودًا في `assessment_results` و«اختباراتي»، لكنه يغيب من استعلام التقارير بسبب اشتراط نسخة اختبار منشور. يصلح `reportAttemptVersionJoin` مصدر نطاق واسم المحاولة الذاتية من `self_quiz_settings` في نطاق الطالب، بما يشمل قائمة النتائج وأعداد المحاولات وملخص أدلة المهارات. بقيت نطاقات بقية الأدوار كما هي. العنوان المعروض «اختبار ذاتي».
- RED في `self-report-red.log` على غياب النتيجة. PASS `self-report-http.log` على PostgreSQL معزول لتسليم نتيجة ذاتية وإرجاعها عبر HTTP للتقارير وترشيح مسار ومادة في المستودع ومنع ظهورها لطالب آخر ودخولها الإجماليات. PASS `prepared-after-self.log` لرحلة اختبار منشور وإظهار نتيجته في صفحة التقارير وتصفية المسار والمادة والمساعد والمراجعة وحفظ السؤال. PASS حزم التقارير و`git diff --check`.
- لم تُثبت بعد واجهة الاختبار الذاتي إلى صفحة التقارير في متصفح حقيقي. مشغل اختبارها المحلي `self_quiz_live_browser_test.go` يشير إلى ملف `apps/web/tests/e2e/self-quiz-live.spec.ts` المفقود. لا صور Legacy/Go مقترنة لهذه الحالة، والمحاكي والمدرسي والـCI ما زالوا مطلوبين.
- الاستئناف: إعادة إنشاء اختبار المتصفح المفقود باستخدام واجهة الإنشاء الفعلية وخادم معزول، وإثبات التسليم وظهور النتيجة في «اختباراتي» و«تقاريري»، ثم اختبار المحاكي والمدرسي. أول أمر: `rg -n "createSelf|currentSelf|self-quiz-live|اختبار ذاتي" apps/web/src/features/assessment apps/web/src/features/learning internal/assessment/repository/postgres/self_quiz_live_browser_test.go`.

## 24 نوفمبر — اختبار ترابط تقارير الطالب ومساعد السؤال / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518` وGo main `d0afc757a41e42e7f7e9159a1fe273262e5784cd`، رأس الاختبارات المحلي `d4f7331937370db45674ab623fbf1865ca6ff158` على `fix/student-review-notes`. لا رفع أو PR أو دمج وCI SKIPPED.
- PASS `.tmp/student-review-notes/ai-result-final.log` على Go وPostgreSQL: تسليم اختبار ثم اختيار المسار والمادة في `/reports` وظهور المحاولة والعودة للنتيجة، ومراجعة الإجابة وحفظ السؤال، وطلب مساعد السؤال والحصول على شرح احتياطي، ورفض سؤال المساعد عن محاولة طالب آخر، وفتح تبويبات موضوع المهارة والتدريب، وعدم ظهور المحاولة في تقرير طالب آخر. استخدمت معرّفات عينة سليمة لتفعيل ترشيح الخادم، وحدّثت المرجع في fixture المصاحب.
- اختبار زر PDF أثبت استدعاء أمر طباعة المتصفح عبر بديل اختباري، ولم يتحقق من ملف مطبوع فعلي. اختبار AI محلي بلا مزود خارجي وأثبت الاستجابة الاحتياطية وحدها. تحذير إعداد الخط ظاهر في بيئة الاختبار.
- صور شاشة التقارير عند 390 و820 و1440 في `apps/web/test-results/student-report-live-*.png`؛ صورة 390 تُظهر نتيجة الاختبار والتصفية ولا تُثبت المطابقة مع شاشة Legacy الكاملة. يظهر أن قائمة المهارات الضعيفة في التقرير تشترط حد الأدلة الموجود، ولا تُعد نتيجة سؤال واحد ضعفًا مؤكدًا.
- المكوّن `StudentReportsView.tsx` لا يوجد مستهلك له في البحث الحالي، وتستخدم الصفحة ولوحة الطالب `ReportsPage.tsx`. يلزم مقارنة المحتوى المستعاد في التقارير بالأصل وبيان وظائف المكوّن غير المدمج قبل أي دمج. تظل الأنواع الذاتية والمدرسية والمحاكية والطباعة الفعلية ومقدمو AI غير مثبتة في هذه الرحلة.
- الاستئناف: اختبر تكامل نتيجة الاختبار الذاتي مع اختباراتي وتقاريري والمهارات، ثم المحاكي والمدرسي وفق دليل المصدر. أول أمر: `rg -n "self_quiz|assessment_results|reports/results|self/current" internal/assessment/repository/postgres internal/reporting/repository/postgres apps/web/tests/e2e`.

## 24 نوفمبر — امتداد رحلة الطالب إلى التقارير والمراجعة / PARTIAL

- طلب المالك تأجيل بحوث العمليات على مستوى المنصة. المهمة الجارية إكمال رحلة الاختبار والتحليل والمراجعة وسجل الطالب والتقارير وفق القديم.
- Legacy `ed28102d7084899856de0371dc2c93a3d602d518`، Go main `d0afc757a41e42e7f7e9159a1fe273262e5784cd`، كود واختبارات محلية `1859ffac` على `fix/student-review-notes`. لا PR أو دمج أو نشر وCI SKIPPED.
- PASS `.tmp/student-review-notes/student-whole-saved-verified.log` لرحلة على Go وPostgreSQL معزولين: تسليم اختبار، ظهور محاولته في API اختباراتي والتقارير العامة، ظهور المهارة في API تقدم الطالب، عرض الإجابة الصحيحة، حفظ السؤال واسترجاعه من مكتبة المراجعة، فتح شرح وفيديو وملف وتدريب المهارة، ومنع طالب آخر من قراءة المحاولة. أُضيفت مسارات التقارير والمراجعة والإتقان إلى خادم الاختبار فقط. تمت قراءة نتائج التقارير دون مرشحات لأن معرّفات عينة المسار والمادة لا تطابق صيغة UUID المطلوبة للتصفية، لذا التصفية واجهة التقارير لم تُثبت.
- فشل تشغيلان أثناء تطوير الاختبار بسبب إغفال مسار مكتبة المراجعة ثم توقع شكل غير صحيح لحمولتها؛ صُحح الاختبار. PASS ثماني حالات متصفح معزولة في `whole-result-check.log`، وحزم تطبيق AI وواجهته وتطبيق التقارير في `student-ai-report-tests.log`. لا يثبت ذلك تشغيل مزود الذكاء الاصطناعي أو تكافؤ شرح السؤال الفعلي.
- تعديل نص التوصية في `AssessmentFollowUpSkills.tsx` يتبع الحالات المستنتجة من محتوى الموضوع، ويحتاج استكمال مقارنة الحالات مع الأصل. بقيت واجهة «تقاريري» والتصفية، المحاولات الذاتية والمدرسية والمحاكية، الطباعة، شرح AI والمقارنة البصرية للشاشة الكاملة غير مثبتة. لا تعد الرحلة مكتملة.
- أول أمر للاستئناف: `rg -n "QuestionAssistantPanel|InteractiveSmartTeacher|reportingClient.results|learningClient.progress" apps/web/src/features/assessment/pages/AssessmentResultsPage.tsx apps/web/src/features/reporting/student/StudentReportsView.tsx`.

## استئناف طلب المالك — رحلة النتيجة كاملة / PARTIAL

- طلب المالك مطابقة محتوى وسلوك رحلة النتيجة كاملة دفعة واحدة، بما يشمل مراجعة الأسئلة والمحاولات السابقة والتقرير الكامل ونافذة تحليل المهارات، مع السماح بتحسين التنسيق مع الحفاظ على المحتوى والنظام. لا تعد الدفعة مكتملة حتى تثبت الرحلة كاملة.
- Legacy main `ed28102d7084899856de0371dc2c93a3d602d518` وGo main `d0afc757a41e42e7f7e9159a1fe273262e5784cd`، الفرع المحلي `fix/student-review-notes` ورأسه `a5b6ccc2`. لا PR أو CI لهذا الفرع.
- يوجد تعديل غير ملتزم في `AssessmentFollowUpSkills.tsx` يقارب نص توصية المهارة بالأصل وفق المحتوى المتاح. فحص المتصفح للاستجابات المعزولة نجح في ثماني حالات في `.tmp/student-review-notes/whole-result-check.log`. لا يثبت ذلك الرحلة الكاملة أو تكافؤ النص لكل حالة.
- مقارنة المصدر أظهرت أن «الخطوة التالية الموصى بها» وبطاقات الإجراءات المباشرة تحتاج فحصًا شاملًا مقابل الصفحة الحالية. يلزم اختبار الرحلة كاملة بقاعدة محلية ثم مقارنة كل الأزرار والحالات والمقاسات وتصحيح الفروق قبل اعتماد العمل.
- أول أمر للاستئناف: `rg -n "nextActionCards|الخطوة التالية الموصى بها|تفاصيل أكثر|المحاولات السابقة" C:/almeaago/almeaacodax/pages/Results.tsx apps/web/src/features/assessment`.

## 24 نوفمبر — شارتا الشرح والتدريب في بطاقة متابعة المهارة / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518` من `pages/Results.tsx` و`pages/Reports/recommendationViewModel.ts`. Go main `d0afc757a41e42e7f7e9159a1fe273262e5784cd`. كود الدفعة `c30fc4e1a2ae35cb70689371f4d5d6fad64c879e` على `fix/student-review-notes` محليًا. الحالة بلا PR أو دمج أو نشر. GitHub CI للرأس SKIPPED.
- الطالب ← التقرير الكامل ← بطاقة متابعة المهارة ← `GET /api/v1/assessment-attempts/{id}/review` ← سياسة إتاحة التقرير وملكية المحاولة ← موضوع التأسيس المرتبط صراحة بالمهارة. حقل `hasLesson` اختياري ويثبت وجود درس معتمد ظاهر في `topic_lessons`، وحقل `hasPractice` اختياري ويثبت وجود تدريب منشور معتمد ظاهر في `assessment_learning_placements` في نفس نطاق الموضوع والمادة والمسار. الشارتان معلومات عن وجود المحتوى. أذونات قراءته وتشغيله واستنفاد محاولاته باقية في الوجهات الحالية.
- تحافظ الشارتان على نصهما ولونهما وترتيبهما في المرجع. في الأصل يمكن أن تظهر شارة «تدريب قصير» لأن عنوان الموضوع يُستخدم كقيمة بديلة لعنوان التدريب. الشارة في Go تشترط وجود تدريب فعلي كما هو محدد في هذه الدفعة. الروابط إلى تبويبي الشرح والتدريب تبقى وفق ربط المهارة الصريح. لا ترحيل للبيانات.
- الملفات `AssessmentFollowUpSkills.tsx` و`attempt-client.ts` وعقد نتيجة Go واستعلام `result_skill_analysis.go` وOpenAPI واختبارات المستودع والمتصفح. RED مثبت في `followup-badges-red.log` لغياب الشارة، وPASS فحص TypeScript وحزم Go الست و`git diff --check`. PASS في `followup-badges-live.log` للرحلة الحقيقية التي تثبت حقلي HTTP وظهور الشارات بعد التحديث، ولاختباري PostgreSQL للنتيجة والملكية. تغطي حالة النتيجة درس مسودة ودرس مادة أخرى وتدريبًا مخفيًا وموضعًا خارج المادة واختبارًا عاديًا. تعذر بدء الفحص الأول بحساب قاعدة التجربة القديمة، وأعيد بنجاح على قاعدة اختبار مخصصة بهذه الدفعة.
- PASS ثماني حالات متصفح للنتائج والمراجعة باستجابات معزولة في `followup-badges-web.log`، شملت غياب الشارتين عند خلو الموضوع ووجودهما عند توافر المحتوى. تحذيرات إعداد الخط في بيئة الاختبار خارج الإجراء المختبر.
- صور RTL عند 390 و820 و1440 في `.tmp/student-review-notes/legacy-follow-up-*.png` و`.tmp/student-review-notes/followup-badges-go-*.png`. تحقق ترتيب الشارات والتفافها في العينة. تختلف سماكة الخط، والتفاف أزرار الإجراءات عند 390، وعرض غلاف البطاقة على الديسكتوب. تبقى الشاشة بكاملها PARTIAL.

الاستئناف: طابق سطر «الخطوة التالية» وتوزيع أزرار بطاقة المتابعة على الموبايل مقابل المرجع، باستخدام حالات شرح وتدريب وكلاهما وموضوع خالٍ. أول أمر محلي: `rg -n "الخطوة التالية|شاهد الفيديو|تدريب مناسب" C:/almeaago/almeaacodax/pages/Results.tsx apps/web/src/features/assessment/components/AssessmentFollowUpSkills.tsx`.

## 24 نوفمبر — «شاهد الفيديو» من بطاقة متابعة المهارة / PARTIAL

- مرجع Legacy `ed28102d7084899856de0371dc2c93a3d602d518` من `pages/Results.tsx`. Go main `d0afc757a41e42e7f7e9159a1fe273262e5784cd`. كود الدفعة `c54c63c5a5f60f56abba492bf96cd36adc7b4d36` على `fix/student-review-notes` محليًا بعد إعادة التركيب فوق main. الرفع وPR والدمج والنشر غير منفذة. فحص GitHub CI للرأس SKIPPED.
- الطالب ← التقرير الكامل ← «شاهد الفيديو». يعيد `GET /api/v1/assessment-attempts/{id}/review` معرّف أول درس فيديو معتمد وظاهر مرتبط بموضوع التأسيس، ضمن مسار ومادة المهارة في PostgreSQL. عند الضغط يطلب العميل `GET /api/v1/learning-spaces/foundation/{topicId}/lessons/{lessonId}`. يتحقق Go من الارتباط والصلاحية الحالية قبل إرجاع رابط المقطع. يعرض المشغل في التقرير وينتظر ضغط «تشغيل»، ويعيد التركيز إلى الزر بعد الإغلاق. تظهر رسالة في البطاقة إذا تعذر تحميل الدرس. تظهر شارتا «فيديو شرح» و«ملف داعم» بحسب توافرهما.
- الملفات `AssessmentFoundationVideoAction.tsx` و`AssessmentFollowUpSkills.tsx` و`attempt-client.ts` وعقد Go واستعلام موارد التأسيس في `result_skill_analysis.go` وOpenAPI واختبارات Go والمتصفح.
- RED لغياب الزر في `followup-video-red.log`. PASS فحص TypeScript و`git diff --check` وحزم Go للتقييم وتطبيق المحتوى. PASS ثماني حالات متصفح في `followup-video-web.log`، شملت غياب طلب الدرس قبل الضغط وحالة رفضه. PASS رحلة حقيقية مع Go وPostgreSQL في `followup-video-live.log`، شملت إعادة تحميل التقرير وطلب الدرس المصرّح به وتشغيل مقطع WebM يدويًا والإغلاق وعودة التركيز، واختباري PostgreSQL للنتيجة والملكية. ظهرت تحذيرات إعدادات الخط خارج الإجراء المختبَر.
- صور RTL عند 390 و820 و1440 في `.tmp/student-review-notes/legacy-follow-up-video-*.png` و`apps/web/test-results/assessment-live-follow-up-video-*.png`. تطابق إجراء الفتح والإغلاق في العينة. يتبقى اختلاف تحكم المشغل وخلفية النافذة.

الاستئناف: تحقق من شارات «شرح مرتبط» و«تدريب قصير» مقابل محتوى التأسيس الظاهر في نفس نطاق المهارة. أول أمر محلي: `rg -n "شرح مرتبط|تدريب قصير|hasSupport|videoLessonId" C:/almeaago/almeaacodax/pages/Results.tsx apps/web/src/features/assessment/components/AssessmentFollowUpSkills.tsx internal/assessment/repository/postgres/result_skill_analysis.go`.

## 24 نوفمبر — إجراءات «مهارات تحتاج متابعة» في التقرير الكامل / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518` من `pages/Results.tsx` و`pages/Reports/recommendationViewModel.ts`. Go main `2c10ff186b726c2e9f37aad96b55afc0ab9144d6`. كود الدفعة `d424172ffa33da467ff520eca4445132a96d60e2` على `fix/student-review-notes` محليًا. لا رفع أو PR أو نشر وGitHub CI SKIPPED.
- الطالب ← نتيجة المحاولة ← التقرير الكامل ← بطاقة المهارة ← `GET /api/v1/assessment-attempts/{id}/review` بعد تحقق الملكية وسياسة التقرير ← مهارة المحاولة وموضوع التأسيس المثبت عبر `topic_skill_links` ← الشرح والتدريب والدعم في تبويبات الموضوع نفسه. إشارة `hasSupport` تتطلب عنصر مكتبة معتمدًا وظاهرًا في نفس المادة والمسار داخل PostgreSQL، دون إرجاع عنوان الملف في تقرير النتيجة. تبقى قراءة محتواه والأذونات ومشغل الدرس والتدريب في وجهة التأسيس الحالية. لا تغيير في درجات المحاولة أو حفظها.
- الملفات `AssessmentFollowUpSkills.tsx` و`AssessmentResultsPage.tsx` و`resultFoundationPath.ts` و`attempt-client.ts` وملفات Go لعقد النتيجة واستعلام خرائط التأسيس وOpenAPI والاختبارات. RED في `followup-red.log`. PASS فحص TypeScript و`git diff --check` وحزم Go للتقييم وست حالات متصفح في `followup-web.log`. PASS في `followup-live-final.log` لمحاولة حقيقية بعد إعادة التحميل ثم فتح تبويبات ملف الدعم والشرح وبدء التدريب صراحة، ورفض قراءة النتيجة من طالب آخر، واختباري PostgreSQL للمنشور والذاتي. التصحيح بين التشغيلين كان محدد اختبار مهارة متكرر في DOM.
- صور RTL عند 390 و820 و1440 في `.tmp/student-review-notes/legacy-follow-up-*.png` و`apps/web/test-results/assessment-live-follow-up-*.png`. استعدنا الإجراءات الثلاثة وهيكل البطاقة وحالة غياب المهارات. تبقى شارات توافر الأنواع وزر الفيديو المباشر في البطاقة من فروق الأصل. ملف الدعم يفتح تبويبه حتى تُطبق صلاحيات العرض الحالية.

الاستئناف: افحص زر «شاهد الفيديو» في بطاقة المتابعة مع مسار الدرس المصرح به في التأسيس، بما يتيح اختيار الفيديو دون تشغيل تلقائي. أول أمر محلي: `rg -n "شاهد الفيديو|lessonVideoUrl|selectedLesson|LearnerFoundationLesson" C:/almeaago/almeaacodax/pages/Results.tsx apps/web/src/features/learning/components/FoundationTopicDialog.tsx apps/web/src/features/assessment/components/AssessmentFollowUpSkills.tsx`.

## 24 نوفمبر — نافذة تحليل المهارات بعد «تفاصيل أكثر» / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518` من `components/DetailedAnalysisModal.tsx` و`pages/Results.tsx`. أعيد تركيب `fix/student-review-notes` فوق أحدث Go main `2c10ff186b726c2e9f37aad96b55afc0ab9144d6`. كود الدفعة `ddece662ba75a9d8a6d89c96b74c29c92779fd5b`. لا رفع أو PR أو نشر لهذا الرأس وGitHub CI SKIPPED.
- الطالب ← «تفاصيل أكثر» أو «عرض الكل» ← `GET /api/v1/assessment-attempts/{id}/review` ← ملكية المحاولة وإتاحة تقريرها ← مهارات المحاولة وأدلتها في PostgreSQL ← نافذة مرتبة من الأضعف للأقوى مع تصفية بالمادة والمسار. يضاف اسم قسم التصنيف إن كان مرتبطًا بالمهارة أو رئيسيتها في المادة نفسها، وتظهر صفة التدريب على نسخ التقييم العادي ذات وضع practice. تعرض أزرار الفيديو والتدريب موضوع التأسيس المرتبط بالمحتوى المطلوب حسب الخادم، وتظهر غير متاحة إذا غاب الربط. تبقى الأذونات في وجهة التأسيس. لا تغيير لتصحيح المحاولة أو حفظها.
- الملفات `AssessmentSkillAnalysisDialog.tsx` و`AssessmentResultSummary.tsx` و`AssessmentResultsPage.tsx` و`resultFoundationPath.ts` و`attempt-client.ts` وملفات Go لعقد النتيجة وتحليل المهارات المنشور والذاتي وOpenAPI والاختبارات.
- RED في `details-red.log` على النافذة السابقة. PASS فحص TypeScript و`git diff --check` وحزم Go للتقييم وخمس حالات متصفح في `details-web-final.log` بعد تحديد بطاقة النسبة في الاختبار. الحالة الجديدة أثبتت ترتيب الدرجات، والتصفية، وفتح التقرير من الزرين، وعودة التركيز بعد الإغلاق، وإغلاق النافذة والتنقل إلى رابط التأسيس. PASS رحلة محاكي بمادتين من التسليم حتى تحليل المهارات وفيديو المراجعة بعد التحديث واختبارا PostgreSQL للمنشور والذاتي في `details-live.log`.
- صور RTL عند 390 و820 و1440 في `.tmp/student-review-notes/legacy-skill-analysis-*.png` و`apps/web/test-results/assessment-live-skill-analysis-*.png`. النافذة والسلوك يضاهيان المرجع في العينة. تبقى فروق الخط وترتيب المهارات ذات النسب المتساوية وفق ترتيب بيانات التقييم، ولذلك لا شهادة بتطابق شاشة النتيجة كلها.

الاستئناف: فحص إجراءات الشرح والتدريب والدعم لكل مهارة داخل قسم «مهارات تحتاج متابعة» في التقرير الكامل مقابل مسار Legacy قبل تنفيذ أي روابط إضافية. أول أمر محلي: `rg -n "topThreeFocusSkills|مهارات تحتاج متابعة|followUpSkills" C:/almeaago/almeaacodax/pages/Results.tsx apps/web/src/features/assessment/pages/AssessmentResultsPage.tsx`.

## 24 نوفمبر — تفاصيل أقسام المحاكي في نتيجة الطالب / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518` من `components/quiz/QuizSectionResults.tsx` و`quizSubmissionSectionResults.ts`. أعيد تركيب الفرع المحلي `fix/student-review-notes` فوق أحدث Go main `9ea6dd74cab1afb76cf84e688604e5c808e70511` قبل التنفيذ. كود الدفعة `93a2232fb160cfa1c400ce5108598801bf65d38b`. لا رفع أو PR أو نشر لهذا الرأس، وفحص GitHub CI SKIPPED.
- الطالب ← ملخص نتيجة المحاكي ← قسم قابل للفتح أسفل «أداؤك لكل مادة» ← `GET /api/v1/assessment-attempts/{id}/review` ← ملكية المحاولة وإتاحة تقريرها ← أقسام وأسئلة النسخة المسلّمة والإجابات المصححة في PostgreSQL ← `sectionResults` مرتبة بترتيب النسخة. تظهر النسبة غير الموزونة وعدد الصحيح والخطأ والمتروك لكل قسم. يحجب التقرير الجزئي إذا تعذر مطابقة الإجابات والأقسام مع الإجماليات المخزنة. لا تغيير للحساب العام أو تخزين النتائج، ولا تمتد الدفعة إلى تقرير المشرف.
- الملفات `AssessmentSectionResults.tsx` و`AssessmentResultSummary.tsx` و`attempt-client.ts` و`result_review.go` و`result_review_repository.go` و`result_sections.go` وOpenAPI واختبارات النتائج والمحاكي وPostgreSQL.
- RED على المكوّن السابق في `sections-baseline-final.log` بسبب غياب زر التفاصيل. PASS فحص الأنواع و`git diff --check` وحزم Go للتقييم، وأربع حالات متصفح في `sections-web-final.log`. PASS اختبار البيانات في `sections-live-final.log` لتثبيت النسخة، والتمييز بين الخطأ والمتروك، وحجب التقرير المخفي أو الأدلة الناقصة، مع رحلة محاكي بمادتين على Go/PostgreSQL من التسليم حتى فتح التفاصيل بعد إعادة التحميل. أعيد التحقق بعد اكتمال تثبيت تبعيات المتصفح.
- صور بطاقة RTL على 390 و820 و1440 ببيانات متكافئة في `.tmp/student-review-notes/legacy-section-results-*.png` و`apps/web/test-results/assessment-live-section-results-*.png`. السلوك والترتيب مطابقان في العينة، وتظل شاشة النتائج كاملة PARTIAL مع فروق الخط وأغلفة الصفحة. الخادم المحلي وقاعدة الاختبار أُوقفا بعد التحقق.

الاستئناف: راجع زر «تفاصيل أكثر» ومحتوى نافذة تحليل النتيجة مقابل الأصل، بدءًا من البيانات المتاحة في العقد الحالي. أول أمر محلي: `rg -n "DetailedAnalysisModal|تفاصيل أكثر|التقرير الكامل" C:/almeaago/almeaacodax/pages/Results.tsx apps/web/src/features/assessment/components/AssessmentResultSummary.tsx`.

## 24 نوفمبر — المهارات الرئيسية والفرعية في نتيجة الطالب / PARTIAL

- المرجع Legacy `ed28102d7084899856de0371dc2c93a3d602d518` من `components/quiz/QuizSubjectResults.tsx`، وGo main `d57a96db005168a38e2cf90972bfadf1546b3dc4`. الكود المحلي `ed9e04590005f37dab815b828c9843eaa24b8d67` على `fix/student-review-notes`. لا رفع، لا PR، لا دمج، وCI على الرأس SKIPPED.
- الطالب ← «أداؤك لكل مادة» ← «تفاصيل المهارات» ← `GET /api/v1/assessment-attempts/{id}/review` ← تحقق دور الطالب وملكية المحاولة وسياسة إظهار التقرير ← أدلة المحاولة في PostgreSQL مع إضافة `level` و`parentSkillId` من تصنيف المادة الحالي. تعرض الواجهة الفرعية تحت الرئيسية فقط إذا ظهرت الرئيسية نفسها في أدلة نفس المادة والمسار. الفرعية ذات الأب الغائب وبيانات الاستجابة القديمة تظل ظاهرة. لا ترحيل قاعدة بيانات أو تغيير في التصحيح أو حساب الإتقان. اختلاف معروف عن بيانات Legacy المجمدة: نقل المهارة إلى أب آخر في التصنيف الحالي قد يغيّر موضعها، بينما تبقى نسب المحاولة وعدد أسئلتها ثابتين.
- الملفات: `AssessmentSubjectResults.tsx` و`attempt-client.ts` و`result_review.go` و`result_skill_analysis.go` و`self_quiz_skill_analysis.go` وOpenAPI واختبارات النتيجة والمحاكي والذاتي. RED على الواجهة الأصلية في `hierarchy-red.log` بسبب غياب التعشيش. تعثر التشغيل الأول من التقاط الدور الضمني لعنصر تفاصيل المتصفح ثم نجح محدد مجموعة الفرع المسمّاة.
- PASS فحص الأنواع في `hierarchy-types.log` و`git diff --check` وحزم Go للتقييم في `hierarchy-go.log`، وثلاث حالات متصفح في `hierarchy-web-final.log`، واختبارا PostgreSQL للمنشور والذاتي ورحلة محاكي بمادتين بعد إعادة التحميل في `hierarchy-live-final.log`. ثبتت المهارة الفرعية المستقلة عند غياب الرئيسية، وتعشيش «المساحة» تحت «الهندسة» وعدم إرجاع أب من مادة أخرى.
- صور نفس الترتيب والأرقام عند 390 و820 و1440 تحت `.tmp/student-review-notes/legacy-subject-skills-*.png` و`apps/web/test-results/assessment-live-subject-skills-*.png`. بنية البطاقة ومسافة الفرع تضاهيان المرجع في العينة، وتظل فروق الخط والعرض ولقطات الشاشة الكاملة خارج إثبات تطابق هذه البطاقة.

الاستئناف: استعادة «تفاصيل الأقسام» للمحاكي كما تظهر مستقلة بعد تفصيل المواد في القديم. أول أمر محلي: `rg -n "sectionResults|assessment_sections|section_id" internal/assessment/repository/postgres/result_review_repository.go internal/assessment/repository/postgres/result_subjects.go apps/web/src/features/assessment/components/AssessmentResultSummary.tsx`.

## 24 نوفمبر — فيديو الشرح داخل مراجعة الطالب / PARTIAL

- Legacy `ed28102d7084899856de0371dc2c93a3d602d518` من `pages/Results.tsx` و`components/VideoModal.tsx`. Go main `d57a96db005168a38e2cf90972bfadf1546b3dc4` بعد [#293](https://github.com/nasef6464/almeaago/pull/293). كود الدفعة `e2272e598d856155db19a40cb51e8736483df3c8` على الفرع المحلي `fix/student-review-notes` ويشمل دفعة الملاحظات تحته. لا PR لهذا الرأس ولا دمج أو نشر. exact-head CI SKIPPED.
- الطالب ← مراجعة السؤال ← `GET /api/v1/assessment-attempts/{id}/review` ← التحقق من ملكية المحاولة وسياسة نسختها ← رابط فيديو نسخة السؤال من PostgreSQL إن كان الشرح متاحًا ← «تشغيل شرح الفيديو» ← نافذة داخلية تستخدم المشغل المشترك ← الإغلاق والعودة لنفس السؤال. تحميل الفيديو يبدأ عند فتح النافذة والتشغيل يبدأ بطلب الطالب. لا تغيير في API أو التخزين أو سياسة إتاحة الشرح.
- الملفات `AssessmentResultsPage.tsx` و`AssessmentReviewVideo.tsx`، واختبارات المتصفح `assessment-solution-visibility.spec.ts` و`prepared-quiz-live.spec.ts` و`fixtures/review-video.ts` وبيانات اختبار Go في `prepared_quiz_live_browser_test.go`.
- PASS فحص الأنواع و`git diff --check`. PASS حالتا متصفح مع مقطع WebM فعلي محلي للتحقق من التشغيل والإغلاق واستعادة التركيز ومنع طلب المقطع إذا كان الشرح مخفيًا في `.tmp/student-review-notes/video-browser-final.log). PASS رحلة المحاكي بمادتين من التسليم والتحديث إلى المراجعة والفيديو على Go/PostgreSQL معزولين وحالتا سياسة مراجعة في `video-verified-sha.log`. تعثرت تجربة سابقة عندما اختلف امتداد ملف الاختبار بين مسار Go والاعتراض المحلي، ثم نجح الرأس الحالي.
- صور RTL عند 390 و820 و1440 في `.tmp/student-review-notes/legacy-review-video-*.png` و`apps/web/test-results/assessment-review-video-*.png`. حجم النافذة وموضع زر الإغلاق متقاربان. أزرار المشغل واختبار الخلفية مختلفة، لذلك المطابقة البصرية للشاشة الكاملة جزئية. الأدلة لمقطع محلي وليست شهادة تشغيل لكل مزود خارجي.

الاستئناف: طابق ترتيب المهارات الرئيسية والفرعية داخل «أداؤك لكل مادة» من أدلة المحاولة. أثبت وجود معرّف الأب داخل نفس المادة قبل التعشيش، واحتفظ بعرض المهارة التي لا أب مثبت لها. أول أمر محلي: `rg -n "parent_skill_id|ResultSkillAnalysisItem" internal/assessment/domain/result_review.go internal/assessment/repository/postgres/result_skill_analysis.go internal/assessment/repository/postgres/self_quiz_skill_analysis.go migrations/000001_platform_foundation.up.sql`.

## 24 نوفمبر — ملاحظات مراجعة الطالب والعودة من السؤال الأخير / PARTIAL

- القديم `ed28102d7084899856de0371dc2c93a3d602d518` من `pages/Results.tsx`. Go main `d57a96db005168a38e2cf90972bfadf1546b3dc4` يضم [#293](https://github.com/nasef6464/almeaago/pull/293) مع فحوص GitHub ناجحة على رأسه `01c9d0a76c5599a0373abb886c033ac2925d902c`. هذا الدمج استعاد تفصيل المواد وبطاقة المشاركة والرحلة السابقة.
- كود الدفعة المحلية `1e4f2b63fccda54a7629bc2f13126d856823e570` على `fix/student-review-notes` في `C:/almeaago/worktrees/student-review-notes-20261123`. لم يرفع ولم يدمج. CI لهذا الرأس SKIPPED.
- الطالب ← ملخص النتيجة ← مراجعة ← `GET /api/v1/assessment-attempts/{id}/review` ← صلاحيات الطالب ومحاولته في Go وPostgreSQL ← تفاصيل السؤال المتاحة ← إظهار/إخفاء الملاحظات ← الإغلاق عند الانتقال أو تغيير الفلتر ← «إنهاء المراجعة» من آخر سؤال مصفى والعودة للملخص. الزر يغير حالة العرض في React ولا يرسل طلب كتابة. تحت سياسة إخفاء الشرح يظهر نص الحالة فقط. بقيت عقود API والتصحيح كما هي.
- الملفات `AssessmentResultsPage.tsx` و`assessment-image-contract.spec.ts` و`assessment-results.spec.ts` و`prepared-quiz-live.spec.ts`. RED على كود `d57a96db` لأن الشرح ظهر قبل الضغط. PASS فحص TypeScript وGREEN محليًا في `.tmp/student-review-notes/notes-final.log`. المجموعة 16/17 مع تعثر بدء اختبار الصورة مرة، ثم نجاح الحالة منفردة في `recheck.log`. نجحت رحلتا الاختبار الجاهز والمحاكي بمادتين على Go وPostgreSQL معزولين في `live.log`.
- صور RTL 390 و820 و1440 من تشغيل المكوّن الأصلي ببيانات اختبار في `.tmp/student-review-notes/legacy-review-notes-*.png` ومن مكوّن Go في `test-results/assessment-review-notes-*.png`. المقارنة البصرية جزئية لأن سياسات التأليف وبيانات العرض تختلف ولأن لقطة Go للبطاقة. لا تزال مراجعة السؤال تختلف في خيارات الإجابة وموضع الحفظ، ومشغل فيديو الشرح في القديم نافذة داخلية. كما يبقى ترتيب المهارات الرئيسية والفرعية في تقرير المادة.

الاستئناف: افحص عقد تشغيل فيديو الشرح داخل المراجعة مع سياسة العرض، ثم أعد استخدام المشغل المناسب دون تغيير صلاحيات الفيديو. أول أمر محلي: `rg -n "onShowVideo|videoUrl|SharedVideoPlayer" apps/web/src/features/assessment/pages/AssessmentResultsPage.tsx apps/web/src/features/learning/components/SharedVideoPlayer.tsx`.


## 23 نوفمبر — رحلة الطالب بعد التسليم وتكافؤ النتائج والمراجعة / PARTIAL

الأصل المعتمد `ed28102d7084899856de0371dc2c93a3d602d518` (`pages/QuizPage.tsx` و`pages/Results.tsx`). كود Go المحلي على `fix/student-result-legacy-parity` فوق `c57e75cd`.

- الطالب ← تسليم المحاولة ← `POST /api/v1/assessment-attempts/{attemptID}/submit` ← منطق الحفظ والتصحيح وصلاحياته الحالية ← PostgreSQL ← ملخص النتيجة المباشر عند إتاحة التقرير، أو العودة إلى سياق الدرس المحدد إذا كان التقرير مخفيًا. يحتفظ مسار الملخص برابط سياق الدرس بعد إعادة التحميل.
- النتيجة ← مراجعة سؤال واحد مع لوحة الأرقام والتصفية ← `GET /api/v1/assessment-attempts/{attemptID}/review` ← بيانات المحاولة وسياسة كشف الحلول الحالية. النتيجة ← المحاولات السابقة ← `GET /api/v1/assessment-attempts/results?page=…&limit=20` ← محاولات صاحب الجلسة مجمعة حسب عنوان الاختبار. سجل Go يحمل صفحات إضافية عند الطلب. أضيف جزء «مهارات تحتاج متابعة» وملخص قابل للنسخ والمشاركة للتقرير الموسع، مع تفصيل أداء المواد الدراسية (`AssessmentSubjectResults`) وبطاقة المشاركة (`AssessmentShareScorecard`).
- الملفات `AssessmentAttemptPage.tsx` و`AssessmentResultsPage.tsx` و`AssessmentResultSummary.tsx` و`AssessmentPreviousAttempts.tsx` و`AssessmentSubjectResults.tsx` و`AssessmentShareScorecard.tsx`، واختبارات المتصفح في `apps/web/tests/e2e`.
- PASS فحص TypeScript و`git diff --check` وجميع اختبارات نتائج الطالب ومراجعة المحاولات وعودة الدرس وحفظ النطاق (`assessment-results.spec.ts`، `assessment-topic-return.spec.ts`، `student-results-review-scope-save.spec.ts`).

## استلام المنصة كاملة — 23 نوفمبر 2026

نطاق القبول هو جميع الأدوار والوظائف. المرجع التشغيلي [فحص استلام المنصة](PLATFORM_TAKEOVER_STATUS_AR.md) مع [جرد الإجراءات](PLATFORM_ACTION_INVENTORY_AR.md). مثال الاختبارات أدناه يحتفظ بدليله ضمن خدمات الطالب. يبدأ الاستئناف بالموقع العام والدخول وإدارة المسار/المادة وأثره على الطالب وفق الخطة المعتمدة، وتُعالج العوائق المثبتة في أي دور حسب أثرها. رأس Go `c57e75cd` وLegacy `ed28102d7084899856de0371dc2c93a3d602d518`. سجّل نتيجة كل إجراء عند رأسه، ولا تُعلن قبول دور كامل من عيناته.

## لقطة الاستلام السابقة — 23 نوفمبر 2026

**PARTIAL / تحديث توثيقي.** أدلة الفحص في [مراجعة الاستلام](../../reviews/ALMEAA_GO_TAKEOVER_REVIEW_AR_2026-11-23.md). المرجع [خطة التنفيذ](../../03_EXECUTION_AND_HANDOFF_PLAN_AR.md). الفحص: `almeaago/main=f0bbb96bec2f77b409bc6752e713401440f90af3` محليًا وعلى GitHub، و`almeaacodax/main=ed28102d7084899856de0371dc2c93a3d602d518` على GitHub. نسخة Legacy المحلية المفتوحة أقدم، واستُخدمت كائنات Git للرأس المرجعي عند مقارنة الكود. لم تظهر طلبات دمج مفتوحة أثناء الفحص. `supervisor-tabs-20261123` بدأ نظيفًا عند نفس رأس Go. عند إعادة الفحص ظهرت ثلاثة ملفات معدّلة محليًا في `feat/issue-260-supervisor-tabs`، منها الصفحة واختباران، وفي الصفحة أصبحت التبويبات السبعة مفعّلة في كود الفرع. لم يظهر فرع مطابق في GitHub، ويظل أثر كل تبويب وعزله بحاجة للتحقق. مسار `route-splitting-20261123` لم يوجد. استمر في العمل بجوار شريحة المشرف وفق ملكية الملفات، وقارن فروع الاختبارات القديمة بالوظائف قبل إعادة تطبيق أي تغيير.

| النطاق | الحالة والدليل |
|---|---|
| الطالب | #276 و#279 مدمجان. يوجد دليل محلي أقدم على رحلة محددة عبر Go/PostgreSQL، وتظل إعادة الرحلة على الرأس الحالي وقبول المالك معلّقين. |
| المشرف والفصل الذكي | [d59f460f](https://github.com/nasef6464/almeaago/commit/d59f460f) ضمن #280 اختصر الصفحتين. المشرف يتيح الملخص والطلاب، وتبقى خمسة تبويبات معطلة. صفحة المعلم تحتفظ بطلبات الجلسة والحضور والأسئلة والتقرير الأساسي، وتفتقد الربط السابق للسبورة والاستطلاع والريموت والتقرير المتقدم. ملفا المشرف وChatWidget اجتازا قراءة UTF-8 من بايتات Git. |
| نجاح بلا أثر | طلب إرسال تقرير ولي الأمر، الربط والموافقات وتفضيل واتساب تعمل داخل الواجهة في المسارات المفحوصة. بعض إجراءات إنشاء الاختبارات عند المعلم والدورات عند المدرب تعدّل حالة الشاشة فقط. يلزم تتبع واختبار كل إجراء قبل اعتماد النطاق. |
| الأداء والاختبارات | #287 دمج 28 استيرادًا كسولًا. حماية الخطأ الحالية تخص المسارات، والهيدر وChatWidget خارجها. بعض اختبارات E2E تحاكي HTTP، وبعض التغييرات المعزولة في الأدوار أو الفصل أو التجارة أو الدخول لا تقع ضمن مرشحات تشغيل E2E الحالية. |
| الأمان والتشغيل والإطلاق | #286 مدمج، ويظل اعتماد حارس Seed بحاجة لفحص دفاعي محلي على إعدادات اختبار. إعداد Render الموجود للتجربة، وكود Worker موجود دون خدمة في ملف Render. مراجعة Tap والتسوية بين MongoDB وPostgreSQL وتجربة الاستعادة والاعتماد ما زالت ضمن #141. |

**التحقق:** PASS لفحص الواجهة على رأس Go المدمج ولأجزاء E2E الثلاثة على رأس #287 قبل الدمج. فشل فحص TypeScript في النسخة المحلية الأولى بسبب تبعيات منها `lucide-react`. نجح بعد تثبيت التبعيات من ملف القفل في نسخة معزولة، ونجح بناء Vite. نجحت اختبارات Go المستهدفة و14 اختبارًا لأدوات الجرد، وتطبيق 63 هجرة والتراجع عنها وإعادة تطبيقها في PostgreSQL فارغ. SKIPPED في جولة التوثيق: تشغيل Go/PostgreSQL والمتصفح، وصور المقارنة، وفحوص النشر.

**دخول الوكلاء:** أضيفت إلى [AGENTS.md](../../../../AGENTS.md) طريقة مباشرة لتطبيق طلب المالك المختصر. تربط المهمة بالخطة ونقطة الاستئناف، وتحول المحاور المؤثرة إلى فحوص، وتطلب قراءة المهارة وتسجيل أثرها في التسليم. هذا تغيير توثيقي. رحلة الطالب تظل الدفعة الوظيفية التالية.

**أول إجراء في الدفعة التالية:** من جذر Go نفّذ `git status --short --branch`، وطابق الرأس مع GitHub وحدد ملكية الفرع. من `apps/web` في بيئة الاختبار المعزولة، أعد تجهيز التبعيات من ملف القفل بـ `npm ci --no-audit --no-fund` ثم شغّل `npm run typecheck`. جهّز PostgreSQL للاختبار على loopback بمهاجرات الرأس وبيانات صناعية، وشغّل الخادم والواجهة بمتغيرات محلية صريحة. بعدها نفّذ معيار قبول `STUDENT-ATTEMPT-DEMO-20261123` في [سجل الفجوات](gap-register.json)، ووثّق الرابط المحلي والحسابات التجريبية دون أسرار، والنتيجة الفعلية، وأي عائق. السجل المؤرخ أدناه يحفظ الأدلة السابقة.

### إعادة فحص رحلة الاختبار — 23 نوفمبر 2026

- رأس كود المنتج `f0bbb96bec2f77b409bc6752e713401440f90af3`، وفُحص في نسخة الوثائق `28ac0712dba666d6ef07459d2fc34bdcbac4e4c3` التي تطابقه في ملفات التطبيق والاختبارات. Legacy المرجعي `ed28102d7084899856de0371dc2c93a3d602d518`. دمج #276 حمل مكونات الاختبار الذاتي والجاهز، ودمج #279 حمل حفظ واستئناف الطالب. #273 و#274 و#275 مغلقة دون دمج مباشر، وتُقارن دلتا الوظائف قبل نقل أي فرع.
- **PASS (2)، قبول جزئي.** `go test ./internal/assessment/repository/postgres -run '^TestPreparedQuizLiveBrowser$' -count=1 -v` مع PostgreSQL محلي على loopback، وتفعيل `PREPARED_QUIZ_LIVE_BROWSER` و`PREPARED_COURSE_PROGRESS`، وتحديد اختبارَي «رحلة الاختبار الجاهز بين الإدارة والطالب» و«اختبار الدرس والنتيجة والمراجعة والعودة». الأول نشر من محرر الإدارة داخل صفحة اختبار، ثم أتاحه لطالب محدد عبر Go/PostgreSQL، وثبتت الدرجة والمراجعة ورفض طالب آخر. الثاني استخدم ربط درس مهيأ في بيانات الاختبار، وأثبت الحل والنتيجة والمراجعة والعودة لنفس الدرس بعد إعادة التحميل.
- **حدود الإثبات:** الدخول في الفحص تم عبر طلب تسجيل الدخول، وشاشات إدارة الحالة الأولى صفحات اختبار. إنشاء الربط من محرر الدورة الرسمي ثم ظهوره في الدرس يحتاج اختبارًا متصلًا. اختبار محرر الدورة الحالي يحاكي طلبات HTTP حتى عند اختبار التحديث. فحص المتصفح الحي اختياري وغير مفعل بالاسم أو بمتغير التفعيل في ملفات GitHub Actions المفحوصة. ظهرت تحذيرات إعداد الخطوط في خادم الاختبار المصغر. صور Legacy المقترنة، نسخة الموقع التي فتحها المالك وبياناتها، وحالة الحفظ والخروج والاستئناف عبر المسار الرسمي على الرأس الحالي تظل غير مثبتة في هذه الإعادة.
- **التحقق المتبقي لاختبار الدرس:** نفّذ من واجهة الإدارة الرسمية إنشاء الاختبار ونشره، واحفظ الربط بالدرس من محرر الدورة، ثم تحقّق من ظهوره لطالب مستحق ومن الحفظ والنتيجة والعودة. أعد استخدام الأمر أعلاه كمرجع نجاح للحالتين المعروفتين، وأثبت أثر الكتابة بقراءة قاعدة الاختبار وفحص رفض طالب غير مستحق. لم تتغير ملفات التطبيق أو إعدادات GitHub في هذه الجولة.

**توضيح النطاق — 23 نوفمبر 2026:** الدورة هنا تعني الكورس التعليمي ودروسه. الدفعة الوظيفية التالية تبدأ باختبار منصة مستقل من مركز الاختبارات، مع اختيار المسار والمادة ومكان الظهور «اختبارات» والتحقق من إتاحته للطالب والحفظ والنتيجة من الشاشات الرسمية. ربط اختبار بالكورس أو الدرس سياق مستقل في Go ويُفحص في دفعة منفصلة. الاختبار الجاهز الموجّه والتدريب الذاتي والمحاكي والتكليف المدرسي لها مداخل أو قواعد إتاحة تخصها. تُراجع القوائم والأزرار مقابل Legacy قبل تغيير تسمياتها أو ترتيبها.

**جرد المنصة وعقد الاختبارات — 23 نوفمبر:** ابدأ من [جرد الأدوار والأزرار والرحلات](PLATFORM_ACTION_INVENTORY_AR.md) لاختيار معرّف الإجراء قبل فتح ملف. التدريب والعادي والمحاكي أنماط في نظام واحد، وإتاحة الكورس والجمهور سياقان منفصلان عن النوع. أولوية التحقق في الاختبارات الآن: إنشاء تدريب واختبار عادي في مادة، ثم واجهة الحل وما بعد التسليم من القوائم الرسمية، وبعدها المحاكي متعدد المواد وسجل المحاولات والتكليف المدرسي حسب الخطة. الفحص الساكن للأصل والجديد ناجح، و10 اختبارات لأدوات الجرد ناجحة. صور المتصفح المقترنة والتكافؤ على مستوى كل زر ما زالا غير مثبتين في هذه الجولة.

## 22 نوفمبر — أسباب فشل CI / PARTIAL

PR #279 عند `3bb07063`: نجح Backend/Frontend/Database، وفشلت مجموعات المتصفح 82 و64 و234. معظمها موروث من فحوص main، ولا يثبت التشابه عدديًا تطابق كل عطل. يعمل Frontend E2E مع Vite فقط دون API عام، واختبارات كثيرة تستخدم ردودًا صناعية جزئية. مثال مُعاد الإنتاج: `track4_enterprise_ai_system.spec.ts` يعترض bootstrap للطور الكامل برد لا يتضمن skills، ما أدى إلى TypeError في بنك الأسئلة؛ بعد إكمال الرد ظهر فرق مستقل في العنوان المتوقع، كما أن أسماء عدد من الاختبارات تصف وظائف لا تفحصها. لا يجوز حذف الفحوص أو اعتبار العنوان وحده شهادة على الوظيفة.

أُصلحت حماية بنك الأسئلة ضد رد تصنيف غير مكتمل بحيث تعرض الخطأ بدل انهيار الصفحة وتحافظ على الخطأ عند استكمال تحميل الأسئلة. اختبار المتصفح للمشكلة نجح مع رد ناقص ومحاكاة لباقي API. عُدّل Playwright لمنع استخدام خادم قائم في CI وفرض المنفذ، بعد إثبات تلوث فحص محلي بخادم عمل آخر؛ نجح فحص الرفض مع منفذ مشغول، و5 اختبارات دخول محلية نجحت. لا يثبت ذلك إصلاح كل CI؛ يلزم تصحيح تجهيزات واختبارات كل نطاق مع التحقق الفعلي. سجل الفحص `.tmp/integration/taxonomy-green3.log`، والفشل المجمع `.tmp/integration/latest-shard*.log`. الخطوة التالية: تحليل أسماء الإخفاقات والتحقق من صحة كل عقد قبل تعديل التوقع أو بيانات الاختبار. لا دمج أو نشر ما دامت البوابات فاشلة.

## مراجعة الحفظ — 21 نوفمبر

المراجعة المستقلة كشفت حذف علامة الاستكمال قبل نجاح التسليم لمحاولة منتهية أو استرجاع نتيجتها. أضيف اختبار يعيد فشل التسليم ثم يثبت بقاء العلامة، وأُصلح الحذف ليحدث عند نجاح استعادة النتيجة أو إلغاء المحاولة. اختبارات المتصفح الخاصة بانقطاع الاتصال والحفظ نجحت؛ البيانات في `.tmp/integration/expired-fixed.log`. الاستكمال يعتمد المتصفح نفسه. فحص الواجهة الكامل نجح قبل الإصلاح ويجب إعادته على الرأس النهائي. لا رفع دون اعتماد المالك.

## 21 نوفمبر — ترتيب الإجابات ونتيجة الطالب

على فرع `codex/assessment-question-board` فوق `cfc73982`: تعيد قراءة المحاولة إعداد ترتيب الإجابات من نسخة الاختبار، وتستعمله الواجهة في عرض الاختيارات النصية. بعد التسليم تعرض الواجهة تفاصيل النتيجة والمراجعة في نفس الشاشة عند السماح بتقرير النتيجة، بالاعتماد على واجهة المراجعة الحالية وسياسة الخادم. عند إخفاء التقرير لا يُطلب endpoint المراجعة تلقائيًا. لا تغيير لقواعد التصحيح.

PASS: فحص TypeScript، اختبارات Go لنطاق assessment، اختبار عرض أفقي للاختيارات الطويلة، وفحص إخفاء التقرير. رحلة المتصفح المتصلة بـ Go وPostgreSQL نجحت بعد الحفظ وإعادة التحميل ثم التسليم وعرض المراجعة على 390 وعلى الكمبيوتر. السجلات `.tmp/integration/unified-exam-mobile2.log` و`.tmp/integration/unified-exam-desktop.log` و`.tmp/integration/hidden-result.log`. ظهرت تحذيرات خطوط في خادم الاختبار المصغر. المقارنة البصرية الكاملة مع الأصل PARTIAL ولا تشمل كل أنواع الاختبارات؛ لا رفع أو نشر.

## 21 نوفمبر — حفظ محاولة الطالب واستكمالها

الدفعة فوق `2ef67464` على `codex/assessment-question-board`. يقفل زر التسليم النهائي المحاولة عبر مسار Go الموجود بعد التأكيد. زر الحفظ يحفظ وقت السؤال عبر API وينشئ رابط استكمال في «اختبارات المنصة» على المتصفح نفسه، مرتبطًا بحساب الطالب. الإجابات تُقرأ من الخادم عند العودة لنفس معرف المحاولة، وموضع السؤال من المتصفح. يبقى موعد الانتهاء الذي حدده الخادم ساريًا. تُحذف علامة الاستكمال بعد التسليم أو عند فتح محاولة لم تعد جارية.

سجلات التحقق المحلي في `.tmp/integration/attempt-resume-final.log` و`.tmp/integration/attempt-resume-live.log`. فحص الأنواع ناجح. الخطوة التالية مراجعة عنوان ما بعد التسليم وتخطيط الاختيارات مقارنةً بالأصل. لا رفع أو نشر في هذه الدفعة.

## 21 نوفمبر — لوحة أرقام أسئلة محاولة الطالب

على فرع `codex/assessment-question-board` فوق Go main `df538daa` ومرجع Legacy `ed28102d` (`pages/QuizPage.tsx`). أعيدت لوحة الأسئلة إلى يسار السؤال على الشاشة الواسعة، مع شبكة تحت أدوات السابق/التالي على 390 و820. تحافظ البطاقة على حالات السؤال وقواعد الانتقال الحالية. المسار هو الطالب ← بطاقة الرقم ← `changeQuestion` ← حفظ وقت مغادرة السؤال عند الحاجة عبر عميل المحاولة الحالي. لم تتغير عقود API أو التخزين.

تحقق محلي: TypeScript وثلاث حالات متصفح ناجحة لموضع اللوحة والوصول للسؤال 26 ومنع تجاوز السؤال المطلوب في الاختبار العادي والسماح في المحاكي. صور Go محلية عند 1440 و820 و390 في `.tmp/integration/question-board/`. استخدام بيانات محاكاة في اختبار الموضع، ودون صور Legacy مقترنة؛ المطابقة البصرية الكاملة PARTIAL. نجحت رحلة الحل والتسليم والمراجعة مع Go وPostgreSQL، والسجل في `.tmp/integration/question-board-live.log`. التالي: تجربة المالك للشكل ثم مراجعة فرق ترتيب الاختيارات ووجهة ما بعد التسليم كدفعة مستقلة. لا رفع أو نشر في هذه الدفعة.

**حالة البرنامج: جزئي؛ لم يثبت نقل كل المنطق والمحتوى والواجهات.**

المرجع التنفيذي الوحيد plan03. ابدأ من `README_AR.md` ثم عقد فهم المنتج وسجل الفجوات. لا تعد مسح المنصة أو بناء ما ثبت.

## تصحيح فلسفة المالك — 1 نوفمبر

تدريبات المادة موجهة للمهارات/المواضيع الرئيسية؛ اختبارات المادة عشوائية وفق الأصل؛ المحاكي على مستوى المسار وقد يضم مادتين أو أكثر. نتيجة المحاولة تحلل مهاراتها وتوجه الضعيف إلى موضوعات التأسيس والتدريب. المهارة والموضوع والدرس كيانات مستقلة؛ الموضوع الفرعي يرتبط بعدة مهارات وعدة فيديوهات، والفيديو لم يُنتج بعد. Codex مسؤول عن البنية والمنطق، وAntigravity عن إدخال المحتوى. العقد التفصيلي في `PRODUCT_LOGIC_CONTRACT_AR.md` تحت توضيح المالك الحاكم.

لا تُعد قوائم placements الحالية أو وجود جداول الروابط دليلًا على تحقيق الفلسفة: يجب فحص بناء العشوائية والتصحيح وتحليل المهارات الفعلي والأقسام متعددة المواد وربط الأزرار وصلاحية كل رابط مع الأصل وPostgreSQL المعزول. لا تغييرات غير مدروسة في التصحيح/الإتقان أو بيانات الإنتاج.

## استلام تعديلات Gemini — رحلة التدريب والتأسيس / PARTIAL

المالك طلب استلام تعديل Gemini وأكد أن Legacy CODAX هو المرجع. حُفظت تعديلاته المحلية في LearningSpacePage وTaxonomyAdminPage وغيرها، ولم تُكتب بياناته أو ملفات docs/content_migration/scratch. قراءة PostgreSQL المحلية عند الفحص أظهرت 14943 سؤالًا (13676 معتمدًا و1258 مسودة و9 مرفوضة)، و0 assessments و0 placements؛ هذه لقطة لحظية لا تثبت حالة Neon أو المحتوى الجاري نقله. وجود أسئلة لا ينشئ تلقائيًا اختبارًا منشورًا أو يحدد استحقاقه. لا إنشاء بيانات اختبار للطلاب أو نشر مزيف.

أصلحنا إظهار خطأ تحميل قائمة التدريب/الاختبارات مع إعادة المحاولة، منع ظهور قوائم قديمة عند تغير المادة/الحساب، منع تنقل نتيجة بدء متأخرة بعد ترك الصفحة، وإتاحة رابط كامل للنتائج الإضافية بدل إخفاء ما بعد50. رُبط تبويب تدريبات الموضوع بقائمة placements للموضوع نفسه، مع server access/CSRF/idempotency وفشل وإعادة ومحاولة سياق قديم وصفحات؛ لا استخدام لقفل التأسيس كترخيص تدريب. أضيف returnTo آمن من المحاولة إلى الموضوع أثناءها وبعد التسليم؛ النتيجة المفصلة لم تتبنَّ الرابط بعد. الفحص 13/13 للموضوع والرجوع و4/4 لأخطاء القائمة وتغير النطاق ومغادرة الصفحة، و15/15 لمجموعة الموضوع السابقة؛ HTTP محاكى. فحص تطبيق assessment/content PASS وبناء الواجهة PASS مع تحذيرات bundle؛ لا دليل تخزين أو سؤال حقيقي شامل لهذا الربط بعد.

إدارة التأسيس: إصلاح اختيار الأب عند إضافة موضوع فرعي، حفظ النطاق والمهارات وCSRF والقراءة بعد reload عند390/820/1440. معالجة حالة أن الأب خارج أول50 نتيجة ورفض إعادة إظهار أب قديم بعد تبديل المادة. الاختبارات محاكاة؛ لا قبول بصري أو DB شامل. تبقى مطابقة مشغل الأسئلة القديم وشاشة النتيجة وتحليل المهارات والتدريب العشوائي وربط البنوك ومحتوى الاختبارات الحقيقية وفحص صور مقترن، وحماية صلاحياتها. قوائم المادة تعرض أول50 مع رابط «عرض المزيد» للصفحة المخصصة؛ يلزم التأكد منرحلة الوصول الكامل فيها. لا ادعاء اكتمال.

فشل CI السابق: تثبيت أعمدةpresentation في schema اختبار visibility المعزول اجتاز RED/GREEN؛ اختبار cycle workflow يستخدم Go overlay لعزل المرجع القديم، وRED أثبت رسالة descendant parent must conflict وGREEN اجتاز PostgreSQL. لم يرفع بعد. التعديلات الحالية تشمل Gemini وCodex ويجب مراجعتها كدفعة قبل stage/push، مع استبعاد ملفاتالمحتوى والبيانات غير المتتبعة. راجع PR263/262 وCI حيًا؛ الأصل للقراءة فقط.

## مراجعة الدفعة قبل الرفع

المراجعة المستقلة للواجهة ولمسار taxonomy/commerce لم تسجل P1/P2 في نطاق التعديلات؛ هي مراجعة ساكنة وليست اعتمادًا لإنتاج أو دفع حي. على الشجرة المحلية: `npm run typecheck` PASS، وGo لحزم commerce HTTP وtaxonomy application/HTTP/Postgres وplatform HTTP PASS (الاختبارات المشروطة بالقاعدة تُثبت من التشغيل المعزول السابق، وليست ضمن هذا الأمر غير المهيأ). نجح بناء الواجهة سابقًا مع تحذيراتbundle، وأيضًا الاختبارات المذكورة أدناه. المقارنة البصرية الشاملة للهيدر ما زالت FAIL، وCI على304e1063 فشلE2E. بعد commit/push تحقق من SHA الجديد وCI ولا تدمج بفشل قائم. استكمل تقييم فروق الهيدر الكامل ومحرر إعداداته، وبقية الحالات الحية للطالب. تقارير Antigravity غير المتتبعة خارج commit.

## الرئيسية ومساراتها — تصحيح مستهلك إضافي

المراجعة المستقلة كشفت أن `showInHome=false` كان يُحفظ بعد الإصلاح لكنه لا يمنع بطاقة المسار في PublicLandingPage. أصل `pages/Landing.tsx` يستبعدها قبل تطبيق featured IDs. طُبق نفس ترتيب التصفية في الهدف مع الإبقاء على الترتيب والبديل عندما لا يوجد مسار مميز مؤهل. RED: ظهور البطاقة المخفية قبل الإصلاح. GREEN: `homepage-path-home-visibility.spec.ts` **3/3** عند390/820/1440، ثلاثة سيناريوهات لكل مقاس ببياناتHTTP محاكاة (لاfeatured/مختلط/كل المختار مخفي أو قديم). أول تشغيل محلي اصطدم بمهلة30ث لثلاث تنقلات ولقطات لكل حالة؛ حُددت90ث لهذا الاختبار متعدد الخطوات، ثم نجحت الحالات بلا حذف assertions. `npm run build` PASS مع تحذيراتbundle المعتادة. لا يدعي ذلك مطابقة الرئيسية كاملة أو أن الإدخال تحقق من قاعدة حية؛ تدفق حفظ/قراءةfalse والنافذة تحقق مستقلًا بالمتصفح وGo/PG.

حالة الصور: `docs/migration/evidence/owner-20261101-enrollment-dialog/manifest.json` يحفظ18صورة،9أزواج الأصل/الهدف متماثلة بكسليًا للنافذة عند اختيار المرحلة/اختيارها/فشل الحفظ، بموفريGo وCSS وبيانات محاكاة مشتركة. مرجعLegacy فيbaselines ببصمة Git، وعمل الاختبار portable. لقطات الهيدر الكاملة فيmanifest منفصل، نتيجتها FAIL. **لا تزال الرحلة كاملة PARTIAL.**

## متابعة نافذة اختيار المسار وإخفاء المسار

مقارنة نافذة الأصل الفعلية مقابل مكوّن Go في3حالات (اختيار مرحلة، مرحلة مختارة، فشل حفظ) وعرض390/820/1440: **PASS3/3، تسعة أزواج صور متساوية بكسليًا**، وفُتح زوج فشل الحفظ390 بالعين. الصور وSHA في `docs/migration/evidence/owner-20261101-enrollment-dialog/manifest.json`. كلا الجانبين يستخدم CSS وproviders وبياناتGo اصطناعية مشتركة؛ لا يمثل مقارنة تطبيقLegacy كاملًا أو إثبات تكامل قاعدة البيانات. النسخ المرجعية محفوظة ببصمة Git في `docs/migration/baselines/` حتى يعمل الاختبار خارج جهاز المالك.

فجوة ثانية أُصلحت: showInHome لم يكن محفوظًا أو ظاهرًا عبرDTO، فمسار مخفي من الرئيسية والهيدر قد يظهر في نافذة التسجيل. الآن PATCH معfalse/true والإنشاء والاسترجاع للمدير والعام تحفظ القيمة دون محو الإعدادات الأخرى؛ اختبارات taxonomy التطبيق/HTTP/Postgres نجحت على55439 المعزول. اختبار browser→Go→PostgreSQL الحي نجح بعد إضافة حالة مسار مخفي من الاثنين: تحقّق من استجابة API واستبعاده من قائمة الطالب، ثم سجّل مسارًا آخر وحفظ مرحلته واسترجعها بعد reload. الحالة الحية390 فقط؛ حالات الجوال/التابلت/الكمبيوتر الثلاثة وفشل الحفظ الآخر محاكاة. لا إغلاق للهيدر الكامل، فصور الهيدر العامة ما زالت FAIL، ولا ادعاء مطابقة كاملة للموقع.

التعديلات محلية ولم ترفع. خادم CI على304e1063 فشلE2E؛ عند تجهيز الدفعة راجع المخاطر وCI الجديد، واحفظ docs/content_migration غير المتتبعة وتقرير المالك.

## إعادة التقاط الهيدر — الصور محفوظة والنتيجة FAIL

أعيد `HEADER_BROWSER_SUITE=visual` على قاعدة55439 مع Go، مع فصل مخرجاته عن بقية الاختبارات. النتيجة FAIL؛ حفظ76 صورة كاملة للإطار للأصل/الجديد مع SHA256 والفروق الدقيقة في `docs/migration/evidence/owner-20261101-header-full-component/manifest.json`. سجل الفرق9حالات منها guest390/closed عدد3 وadmin820/level عدد45pixel. فُتح الزوجان guest390 وadmin820 بالعين؛ لا يُثبت تشابه الصورة عدم وجود فرق أو تفاعلات ناقصة. التصوير لنسخة Header الأصلية داخل موفري Go مشتركين، ولا يشمل نافذة اختيار الطالب ولا كل تطبيقLegacy. مصدر الفرق قد يكون الرسم أو الكود؛ لم يثبت السبب، ولا تغير السماحية لتجاوز الاختبار.

الخطوة التالية: صور فعلية متقابلة لشريط الطالب والنافذة بمقاساتها وحالاتها؛ فحص التاريخ/الفشل/الأدوار مع الأصل، وتشخيص فرق البكسلات، ثم مراجعة CI. التعديلات المحلية لم تُرفع بعد.

## متابعة الرحلة الحية — PASS وظيفي محدود / الشكل PARTIAL

تركيب StudentPathBar أصلح عدم ظهور نافذة التسجيل. اختبار حي `HEADER_BROWSER_SUITE=enrollment` عبر متصفح Chromium→React→Go→PostgreSQL على قاعدة معزولة55439 نجح: دخول طالب صناعي، اختيار المسار والمرحلة، PATCH معCSRF، تحديث واسترجاع مسار ومرحلة منAPI. PASS على390 فقط؛ حفظ صورة الصفحة الجديدة بعد التحديث في `docs/migration/evidence/owner-20261101-student-enrollment/go-student-390-after-reload.png` SHA256 `DA1544757A9FDD63364731818499D12ECC2BFA4021302F49B8124DFDFD91CFE7`. ليست صورة مقترنة بالأصل. محاولتان سابقتان فشلتا بسبب توقع خاطئ للتحديد المؤقت بعد reload ثم استخدام matcher خاطئ لخيار HTML؛ الأصل يبدّل التحديد المؤقت إلى «كل المسارات» والتسجيل نفسه محفوظ. لم تُخفَ الفشلات.

اختبار الصور الحي الكامل للهيدر فشل في مقارنات exact pixels عند بعض الأدوار والمقاسات؛ عُرض زوج guest390 بالعين وكان قريبًا لكن3pixels مختلفة. الملفات المؤقتة للمحاولة أزيلت تلقائيًا منPlaywright عند تشغيل ملف آخر؛ ليست دليلًا محفوظًا للمراجعة ويجب إعادة توليدها بمجلد إخراج ثابت ونسخها قبل أي تشغيل آخر. مقارنة الأصل المشترك تستخدم نفس providers/StudentPathBar، وبالتالي لا تثبت تطبيق الأصل كاملًا. اختبار رحلة الهيدر الأشمل فشل قبل تسجيل الطالب عند حقل محرر إعدادات غير قابل للتحرير خلال180ث. لا اعتماد بصري للهيدر أو الرحلة الكاملة.

فجوات دائمة كشفتها الرحلة: أُعيد ربط قائمتَي منتجات المتجر وطرق الدفع بالـhandlers القائمة، وأضيف PublicCommerceScopeVisible وفق صلاحية نشر المسار ووالديه والمادة والمرحلة؛ اختبارات Go وPostgreSQL المعزولة نجحت، ومراجعة مستقلة ساكنة بلا P1/P2. ShowInNavbar-only صار مقبولًا باختبارات خدمة، وحقول العرض الأخرى وShowInHome ما زالت تحتاج إكمالًا منفصلًا. بناء الواجهة النهائي PASS؛ تحذيراتbundle وsrc الفارغ بقيت. npm install قوطع ثم فشلEBUSY؛ أصلحت مكتباتlucide وrolldown إلى النسخة المقفلة وأعدت البناء بنجاح، وثبت Chromium1248 الموافق لـPlaywright1.64.1. لا ادعاء سلامة كل dependencies.

كل التعديلات محلية غير مرفوعة حتى الآن؛ لا تُدمج قبل مراجعة الملفات وCI. التالي: صورة كاملة للأصل والجديد لنفس بيانات الطالب والنافذة وحالاتها عند390/820/1440 مع مراجعة بشرية؛ تشخيص محرر الهيدر والاختلافات وتوسيع الحفظ الحي للأدوار والحالات. استمر دون استنتاج اكتمال المنتج.

## شريحة اختيار مسار الطالب — قيد التنفيذ / PARTIAL

المالك اعتمد استكمال الرحلة كاملة بدل ملاحقة الاختبارات وحدها. مرجع الأصل `components/MainLayout.tsx` يعرض Header ثم StudentPathBar؛ الهدف كان يعرض OriginalHeader وحده، والنافذة لا تُركب. عُدل `apps/web/src/app/App.tsx` محليًا لتركيب StudentPathBar بعد الهيدر داخل StudentNavigationProvider، وينشئ الشريط نافذة واحدة للطالب. **لم يُدمج أو يُرفع بعد.**

قبل الإصلاح فشل اختبارا `header-navigation-preferences` لغياب الزرين. بعده PASS2/2 (فشل حفظ/إعادة محاولة/تحديث وتبديل حساب) وPASS3/3 لزر صفحة المسار المقيد عند390/820/1440، باستخدام HTTP محاكى. اختبار Go `TestPostgresSaveReloadIsolationForeignLevelAndAuditRollback` نجح على قاعدة55439 المعزولة؛ يثبت حفظ واسترجاع وعزل ورفض مرحلة أخرى وتراجع التدقيق، بمصادقة اختبار، وليس متصفحًا موصولًا بقاعدة. مراجعة مستقلة ساكنة: لا P1/P2 في تركيب الشريط والنطاق. ليس اعتمادًا بصريًا أو رحلة حية كاملة.

محاولة `TestOriginalHeaderHTTPPostgresBrowser`: حُدثت مهاجرات schema الاختبارية46→47؛ المرة الأولى فشلت لأن تحديث ShowInNavbar وحده يُرفض بـinvalid taxonomy input. هذا خلل منتج مستقل مفتوح؛ أضيف الاسم في fixture كما ترسل واجهة الإدارة كي يمكن مواصلة فحص الهيدر، ولا يُعد العيب محلولًا. المحاولة التالية فشلت قبل المتصفح بـ404 للعنوان `/api/v1/commerce/catalog/products` الذي تستهلكه الواجهة؛ handler الحالي لا يركّب قائمة المنتجات/خيارات الدفع. لا تخفِ الفشل أو تُعلن تطابقًا. الصور المقترنة الكاملة390/820/1440 ونجاح المتصفح مع Go/PG ومراجعتها بعين الإنسان ما زالت مطلوبة. مرجع الاختبار الأصلي يشارك providers مع الجديد، لذا حتى نجاحه لا يثبت تماثل تطبيق الأصل كله.

استعادة pngjs كانت مطلوبة لمقارنة الصور؛ قوطعت محاولة تثبيت أولى قبل اكتمالها فاختفى أمر tsc، ثم فشلت محاولة الاستعادة الكاملة بـEBUSY لأن ملف rolldown مستخدم بعملية أخرى. نجح `npm rebuild typescript --ignore-scripts`؛ تأكد وجود أوامرtsc/vite/playwright وpngjs7 ونجح `node node_modules/typescript/bin/tsc -b --pretty false`. الاستعادة الكاملة لم تنجح ولا يدّعى أن جميع الاعتماديات تحققت. قاعدة الاختبار ملك هذه الجولة55439، أوقفها بعد الاختبارات فقط. ملفات `docs/content_migration/` وOWNER_REVIEW_REPORT غير متتبعة؛ لا تضمها دون قصد. لا تغييرات إنتاج أو بيانات منقولة.

الخطوة التالية: إنهاء استعادة البيئة، إصلاح/اختبار الفجوتين حسب نطاق الخطة دون تخفيف الفحص، ثم إعادة تشغيل browser/Go/PG، التقاط صور كاملة مقترنة ومراجعتها. راجع CI على الرأس الجديد قبل أي دمج.

## توجيه المالك: الفحص البصري الفعلي

طلب المالك صراحة رؤية الصور وفحص الواجهة بصريًا كمستخدم، بجانب اختبارات الكود والتفاعل. تُفحص صور الأصل والجديد المتقابلة لكل جزء ودور ومقاس مناسب، وتُسجل الحالات وحدودها؛ لا يُستنتج تطابق صفحة كاملة من قصاصة. في هذه المتابعة فُتحت صورة هوية الهيدر للضيف390 من المصدر والهدف وقورنت بصريًا، والجزء المصوّر بدا متطابقًا؛ أدلتها المحفوظة محدودة بالمكون وليست فحصًا جديدًا حيًا أو إغلاقًا للهيدر الكامل.

CI الرأس7eb05697 اكتمل:451PASS و30FAIL فيE2E؛ الخادم والواجهة وقاعدة البيانات نجحت. أول ثلاث حالات فاشلة أصلحت محليًا في اختباري الجلسات والتعلم، ونجحت المجموعتان3/3 و5/5؛ بعد رفعها تابع فشل header-navigation-preferences ثم المقارنة البصرية الكاملة للهيدر حسب خطة البوابة.

## متابعة روابط التعلم القديمة

فشل رابطا category في `content-learning-space.spec.ts` محليًا لأن fixture لا يرد على واجهة تفضيلات تسجيل الطالب. أُضيف رد مستقل يسجل الطالب في المسارp1، دون تعديل المنتج أو تعطيل التحكم في التسجيل. أعيد الملف كاملًا **5/5 PASS**، ومنها الانتقال للدورة والدرس؛ HTTP محاكى ولا يثبت بيانات حقيقية أو وصولًا فعليًا. انتهى تشغيل GitHub الحالي41297373197 بفشل30 ونجاح451؛ ترفع إصلاحات الاختبارات بعد التحقق.

## متابعة جلسات الاختبارات

اختبار `assessment-sessions.spec.ts` أعاد محليًا فشلًا بسبب أسماء قديمة للعنوان والزر وتوقع رابط نسبي؛ عُدلت التوقعات وفق الواجهة الحالية مع الاحتفاظ بتحقق الرابط الكامل وإنشاء الجلسة وتفعيلها. الملف كاملًا **3/3 PASS**، مع HTTP محاكى؛ لا يثبت تكامل قاعدة البيانات أو المقارنة البصرية. تشغيل E2E على7eb05697 كان جاريًا؛ راجع نتيجته قبل رفع التحديث لتفادي إلغاء التشغيل القائم.

## متابعة اختبارات إدارة الدورات

على الرأس `7eb05697` نجح اختبار البحث المتعثر سابقًا على820 محليًا، ثم نجح ملف `admin-content-list-scope.spec.ts` كاملًا **15/15** خلال1.7دقيقة دون تعديل الكود. فشل GitHub السابق لم يُعد إنتاجه؛ لا يُفترض علاجه حتى يظهر سبب قابل للإثبات. Backend/Frontend/Database/Overlap نجحت على الرأس المذكور؛ E2E كان جاريًا عند هذا التحديث. راجع نتيجة run `41297373197` ثم أول فشل متبقٍ إن وجد. تقارير المحتوى الخارجية غير المتتبعة محفوظة كما هي.

## أحدث فحص — حفظ التصنيف ومحتوى الترحيل

إصلاح محلي لمسار/مرحلة/مادة: لا تغلق نافذة التحرير إلا بعد نجاح الحفظ، والخطأ داخل النافذة مع بقاء المسودة. قُيّد عرض شبكة المسار لمنع قص الأزرار فيRTL الجوال. **PASS20/20** للملفين `admin-taxonomy-save-retry` و`admin-taxonomy-null-error-retry` عند390/820/1440، وPASS11/11 لاستقلال مركز المهارات، وtypecheck/build ناجحان. HTTP في هذه الاختبارات محاكى؛ لا اعتماد تخزين أو مطابقة بصرية كاملة. تفاصيل الفشلات السابقة محفوظة فيverification.

على الرأس السابق6b84 نجحتBackend/Frontend/Database/Overlap، لكنE2E أعاد429PASS و43FAIL؛ لا دمج. بعد رفع إصلاح التصنيف اقرأ رأسPR263 الجديد، ثم أعد إنتاج أول فشل باقٍ محليًا؛ لا تخفف الاختبارات أو تتوسع إلى مجال جديد قبل حسم سببه.

**المحتوى:** تحقق قراءة فقط من قاعدة127.0.0.1:5432/almeaa أثبت الأعداد المبلّغ عنها، و0 نسخة حالية مفقودة و0 خلل بعدد خياراتMCQ أو عضوية فهرس الجواب، والمنصف1937كلهاQUDRAT/QUANT. لكنه أثبت أيضًا أن **جميع570درسvideo معتمدة بلاvideo_url أوrecording_url أوmeeting_url أوcontent_text**. المالك أوضح لاحقًا أنه لم يُنشئ الفيديوهات بعد؛ هذا متوقع وليس عيبًا في نقل مواضيع التأسيس. الموضوع مستقل ويمكن ربطه بصفر أو عدة فيديوهات لاحقًا. جدولtopic_lessons يدعم ذلك بالمفتاح(topic_id,lesson_id) والترتيب. لا تعُدّ570صفًا فارغًا570فيديو جاهزًا، ولا تحذفها تلقائيًا. شجرةscratch تحتوي العناوين والعلاقات فقط. لا تعديل للبيانات المشتركة أوNeon، ولا اختبار مستقل للسحابة. أمر التدقيق القابل للإعادة: `psql -X -v ON_ERROR_STOP=1 -h127.0.0.1 -p5432 -Ualmeaa -dalmeaa -f scripts/parity/content-import-readonly-audit.sql`؛ BEGIN READ ONLY/ROLLBACK.

## تسليم المحتوى من المالك — 1 نوفمبر، قيد التحقق المستقل

المالك أكد أن Antigravity تولى نقل المحتوى، وأرسل سجل التنفيذ (attachment `e12268fb-660c-42b7-a57d-817d7bcdea3d`). وُجدت ثلاثة تقارير خارجية في `docs/content_migration/`؛ لا تُعدّل أو تُضمّن تلقائيًا في commit إصلاح الواجهة. الحصيلة المبلّغ عنها: 12,673 سؤالًا و50,692 خيارًا و158 موضوعًا رئيسيًا و570 فرعيًا و570 درسًا، محليًا وعلىNeon؛1937 سؤال منصف مع عزل136. **هذه أرقام من تقرير المنفذ، وليست اعتمادًا مستقلًا من Codex.**

الفحص التالي بالقراءة فقط: تسوية أكواد البنوك ومصادرها، نسخ الاختيار التي لا خيارات لها (استعلام التقرير لا يكشفها)، هوية الجواب والصور وتحميلها، وحصر الاختبارات المحاكية الذي لا يغطيه التقرير صراحة. **توضيح المالك: الفيديوهات لم تُنتج بعد؛ لا تُطلب لقبول مواضيع التأسيس، وكل موضوع يدعم عدة فيديوهات مستقبلًا.** المنصف حصريًاQUDRAT/QUANT، وليسNAFES. لا إعادة استيراد أو تعديل لقاعدة البيانات المشتركة أوNeon. قبول العرض والتشغيل مستقل عن قبول أعداد الصفوف. التفاصيل المنظمة في `verification.json.contentMigrationHandoff20261101`.

## أحدث استئناف تنفيذي — الدخول والهوية والبيئة المحلية

الفرع الحالي `fix/question-authoring-answer-parity-20261101`، و[PR #263](https://github.com/nasef6464/almeaago/pull/263). **commit الكود الأخير: `0fbaa2e2435bf72b99f30195c2150cb1b9b0f474`**. إصلاح حفظ الجواب السابق محفوظ في `dad62c8b`، ولم يُعَد تنفيذه. لا دمج أو نشر للإنتاج.

ما أُصلح ونُظّم:

- أضيف قسم `ALMEAA_CODEX_CONTINUATION` إلىAGENTS، وحُدث سجل الأدوات بأوامر التشغيل والمهارات وحدود الاتصال الخارجي. لم يلزم تثبيت اعتماديات جديدة أو تغيير خدمات سحابية.
- كانت App وHeader تفتحان نافذتين للدخول في الوقت نفسه. أصبح للهيدر مالك واحد، مع بديل للصفحات التي تخفيه. الإغلاق يحذفauth فقط ويحفظ بقيةquery والـhash؛ زرا الدخول يعيدان وضع الدخول بعد إغلاق التسجيل. أضيفت أسماء دلالية للتنقل دون تغيير الشكل.
- أُعيد اختبار العودة إلى `authAdapter` الفعلي بدل ملف قديم مفقود، ورُفض محرفTab غير الصالح. لا تغيير لعقود المصادقة أوRBAC أوCSRF أوالمزودين.
- استُبدل المرجع الجزئي للهوية بالهيدر الأصلي الكامل المثبت. المقارنة حرفية بلاmasks أو سماحية بكسلات، وبنفس إعداد رسم المتصفح البرمجي المستخدم أصلًا في اختبارات المقارنة الكاملة.
- أصبحت حالات الهوية والمحرر مستقلة لكل دور ومقاس، مع الاحتفاظ بكل الفحوص والمهل. استدعاء المتصفح عبرNode وتطبيعCRLF في مولّد المراجع يعالجان تشغيلWindows. يحدWaitDelay انتظار تدفقات العملية الفرعية عند الإلغاء، ولا يحول الفشل إلى نجاح.

النتائج الفعلية:

| الفحص | النتيجة وحدودها |
|---|---|
| الدخول والإغلاق وإعادة الفتح والأرقام العربية والاستعادة والتنقل |15 حالة متصفح PASS، بطلباتHTTP صناعية |
| عقود الهوية والتنقل والرئيسية والعودة الآمنة |15 اختبار وحدة/عقد PASS؛ منها4 اختبارات للعودة الفعلية |
| TypeScript وVite وحزمتاGo للإعدادات والهيدر |PASS؛ تحذيرات حجمbundle وdynamic import السابقة محفوظة |
| مجموعةbrand الحية |6/6 PASS خلال170.25 ثانية فيGo؛ مدير وزائر عند390/820/1440؛ جلسات وCSRF وPostgreSQL حقيقية |
| مجموعةeditor الحية |3/3 PASS خلال178 ثانية؛ حفظ واسترجاع وقراءة الزائر وBack/Forward/logout على المقاسات الثلاثة |
| الصور المقترنة |6 أزواج للهوية و6 أزواج لقسمي محرر الهوية والعنوان الرئيسي، متطابقةBytes حرفيًا |
| المراجعة المستقلة |لا ملاحظاتP1/P2 متبقية في النطاق المحدد؛ مراجعة ساكنة، وليست شهادة إطلاق |

أدلة [الهوية](../../evidence/owner-20261101-header-brand/manifest.json) و[المحرر](../../evidence/owner-20261101-homepage-editor/manifest.json). فُحصت صور الهوية بصريًا؛ صور المقارنة تخص المكونات المحددة، وليست شهادة للهيدر أو الصفحة كاملين.

شُغلت مجموعتاbrand وeditor منفصلتين محليًا. الإعداد الافتراضي فيCI ما زال يشغلهما معًا، والمهل120/180 ثانية للمقارنة و5 دقائق لاختبارGo لم تزد. **نجاح التشغيل المنفصل لا يثبت نجاح مدةCI المجمعة.** حُفظت الفشلات والمحاولات السابقة فيverification.json، بما فيها مرجع820 الناقص، ورسم النص المختلف عند1440، ومهلة الاختبار المجمّع.

الحدود الحالية: خادمpresentation المعزول لا يركّبfont-settings endpoint، فيشترك المرجع والهدف في العرض الاحتياطي؛ هذا ليس اعتمادًا لحفظ الخطوط. توجد تحذيراتimgsrc فارغة وحجمbundle خارج الإصلاح المحدد، ولا ادعاء بخلوConsole أو اعتماد الأداء. لا جرد كامل لكل زر، ولا محتوى إنتاج منقول أو تكافؤ منصة كامل. قاعدة55439 الخاصة بهذه الجولة أُوقفت بعد التحقق؛ لم يُمس القديم أوpgdata المشتركة أو.env أو إعداد سحابي.

CI السابق على`4e1f465e`: نجحBackend/Frontend/Overlap، وفشلDatabase عند مرجع820 القديم، وأُلغيE2E بعد15 دقيقة مع فشلات إضافية. بعد رفع التحديث اقرأCI على الرأس النهائي؛ لا تدمج من دليل رأس قديم. PR262 منفصل ولا يدمج شاملًا.

**الخطوة التالية:** تحقق من رأس263 وبواباته، ثم أعد إنتاج أول فشل متبقٍ محليًا وأصلحه دون تخفيف الفحوص. بعد إغلاقه تابع ضوابط الموقع العام#258 ورحلة المدير#259 وفقplan03؛ الجرد الشكلي وحده لا يغلق الدور أو المحتوى.

**أول أمر للاستئناف:** `git status --short` ثم `gh pr view 263 --repo nasef6464/almeaago --json headRefOid,state,statusCheckRollup`، ثم الفجوة النشطة فيgap-register. لا تعِد مسح المشروع. لتشغيل المتصفح الحي اتبعLOCAL_TOOLCHAIN وشغّل مجموعة واحدة على4173.

### السجل السابق محفوظ أدناه

## النسخ

- الأصل read-only: `C:\almeaago\almeaacodax@bf7281fc9fe34165a070e3d2d58f65f91b4a3ef7`، مطابق remote main عند الاستلام.
- بداية الهدف: `4c1a5a740b22a2e9c3de5e93b25832a587203b42`، كانت شجرة العمل نظيفة ومطابقة لـremote main.
- فرع الدفعة: `fix/question-authoring-answer-parity-20261101` في نفس المجلد المحلي.
- **commit كود الإصلاح واختباراته:** `dad62c8bfada2d1cc10773e193932d0647b00bc3`. أي commit توثيق تابع لا يغير هذا الكود. رأس PR النهائي وفحوصه يقرآن حيًا من GitHub قبل الدمج.
- PR262 قائم لصور اختيارات الطالب عند `07bcd0cf2e666d8a845114af27b93d1455455633` وقت الفحص؛ لا تكرر إصلاحه: https://github.com/nasef6464/almeaago/pull/262 .

## المنفذ

1. ثلاثة اختصاصيين مستقلين فحصوا الأسئلة ورحلة الطالب وبقية الأدوار. كان كاتب كود المنتج واحدًا. انتهت مهام الوكلاء الحالية؛ هذا الملف لا يعني عملهم في الخلفية بعد انتهاء الجلسة.
2. عقد أولي لفلسفة المجالات وقواعدها ومحتواها وعلاقاتها، وقالب لكل جزئية، وفهرس سبعة أدوار، وأداة جرد قابلة للتحديث، وسجل فجوات مثبتة. **لم يكتمل جرد يدوي لكل زر أو نقل محتوى حي.**
3. QB-ANSWER-001: حفظ هوية الجواب بعد إزالة خيارات النص الفارغة، ورفض تحديد الفراغ مع بقاء المسودة. خيارات الصورة ومواضعها وبياناتها البديلة متطابقة: أربعة لـMCQ واثنان لصح/خطأ. لا تعديل لمحرك تصحيح الاختبار أوRBAC أوAPI.
4. اختبار HTTP→Go→PostgreSQL حقيقي يحفظ ويقرأ الجواب والاختيارات ويتحقق من التدقيق ورفض المدخل الخاطئ. جلسة الاختبار صناعية، ولا تثبت المصادقة الحية.

## الأدلة

| الفحص | النتيجة | حدود الدليل |
|---|---|---|
| قبل الإصلاح: خمس حالات متصفح | FAIL5/5 المتوقع | عند390/820/1440 المطلوب0 والمحفوظ1؛ الفراغ لم يرفض؛ موضع الصورة3 صار1 |
| Playwright النهائي، ملف question-bank-admin كاملًا | **PASS12/12** | ست حالات جديدة وست قائمة؛ HTTP محاكى، وليس التخزين الحقيقي |
| TestAuthoringAnswerPersistenceHTTPPostgres | **PASS بأربع حالات فرعية** | فهرس0 و1، صورة بفهرس3 مع أربعة اختيارات، ورفض فهرس غير صالح؛ SQL وHTTP reload والتدقيق؛ مهاجرات المشروع الحقيقية47 داخل schema معزول |
| go test ./internal/questionbank/... | **PASS** | اختبارات التطبيق وHTTP والتصنيف؛ اختبار التخزين المشروط شُغل منفصلًا كما أعلاه |
| go build -o .tmp/owner-verification-api.exe ./cmd/api | **PASS** | تجميع الخادم، دون تشغيل إنتاجي |
| TypeScript ثم Vite build النهائي | **PASS** | تحذيرات حجم bundle وdynamic import محفوظة، ولا اعتماد أداء من البناء |
| أدوات screen/route inventory | **PASS6/6** | سلامة الاكتشاف الساكن؛ ليست شهادة تكافؤ |
| JSON parse وgit diff --check | **PASS** | سلامة ملفات المتابعة والتغييرات |
| مراجعة مستقلة نهائية | لا ملاحظاتP1/P2 متبقية في الإصلاح | مراجعة ساكنة؛ التقطت أولًا مشكلة ترابط اختيارات الصورة وتم تصحيحها واختبارها |
| صور أصل/جديد كاملة ومقترنة | **لم تشغل / NOT PROVEN** | لا شهادة مطابقة بصرية100% أو إكمال المنشئ كله |
| CI على رأس PR النهائي | **تقرأ حيًا بعد الرفع** | لا دمج أو نشر للإنتاج؛ local لا يستبدل CI |

أول توسع للاختبارات القائمة أعاد5PASS وحالة إنشاء واحدة تجاوزت مهلة30s أثناء تشغيل أدوات متزامنة؛ السبب غير محسوم. أُعيد الملف كاملًا دون تخفيف مهلة أو تعطيل اختبار، فنجح12/12 خلال2.8دقيقة. الفشل محفوظ ولا يُمحى من التاريخ.

قاعدة التحقق الخاصة بنا: `.tmp/owner-verification-20261101-pg`،127.0.0.1:55439، واسم `almeaa_owner_verify_20261101`، ببيانات صناعية فقط. الاختبار أنشأ schema خاصًا ونظفه؛ أُوقف cluster بعد نجاحه. لم تُقرأ `.env` أو تستخدم pgdata المشتركة أو خدمة سحابية أو بيانات القديم. الأوامر والنتائج المنظمة في `verification.json`.

## المتبقي وأول متابعة

- **سلامة حفظ الإجابة مثبتة في نطاق محدد؛ المنشئ الكامل ورحلة المتعلم والمطابقة البصرية جزئية.** يلزم متصفح بجلسة حقيقية إلى Go/PostgreSQL بنفس البيانات وصور مقترنة؛ لا تسمِّ اختبارات منفصلة رحلة معتمدة.
- راجع PR262 وفشل CI الحالي؛ لا تنسب فشل E2E عام إلى صور الاختيارات بلا تحليل.
- أكمل بوابة العام#258، ثم رحلة المدير#259 وفق plan03، مع قالب فهم كل جزئية. لا تنظيم ظاهر يغير الأصل تلقائيًا.
- نتائج الاختبار تفتقد تحليل مهارات المحاولة وروابط Topic؛ دروس نافذة التأسيس غير قابلة للفتح وتدريباتها غير موصولة. أصلح صلاحية قراءة محتوى المتعلم وسياق تقدم foundation، دون admin read أو courseId مصطنع.
- خدمات المدارس وإحصاءاتها بها عرض ثابت غير مستمد من العقد والنطاق. أعد استخدام الخدمات القائمة وحالات التحميل والفشل، دون تغيير الاستحقاق.
- عتبات accuracy/evidence/mastery/readiness تحتاج مصالحة دلالية بحالات ذهبية؛ الأرقام المختلفة قد تقيس أشياء مختلفة. لا تغير التصحيح تحت اسم مطابقة الواجهة.
- المحتوى الحي والمزودون والأداء والترحيل التجريبي والاستعادة لم تعتمد في هذه الجولة. لا تثبيت25/95 كتعداد حي، ولا ادعاء إكمال كل جزئية.

## متابعة المحاكي متعدد المواد

- أصلحنا قراءة أدلة المحاولة لتحدد المسار والمادة لكل سؤال، بدل افتراض مادة واحدة للمحاكي؛ وتُحفظ أدلة الإتقان وبطاقات المراجعة في نطاق السؤال. ترفض الأدلة غير المتسقة بدل إسنادها لمادة عشوائية.
- اختبارات Go للتطبيق والتخزين في assessment وlearning نجحت، ومنها اختبارات PostgreSQL ببيانات صناعية معزولة لمادتين وتكرار تطبيق الأدلة وعزل الطالب. سبق الإصلاح فشل الاختبارات المستهدفة على الكود القديم.
- لم تُعتمد رحلة المتصفح أو المطابقة البصرية للمحاكي من البداية للنهاية. يظل نطاق السؤال وروابط مهاراته مأخوذين من البيانات الحالية لا نسخة مجمدة؛ كما أن فشل تسجيل الأدلة بعد حفظ النتيجة ما زال يحتاج معالجة موثوقة. تحليل النتيجة وأزرار علاج الضعف ما زالت أعمالًا متبقية؛ التفاصيل في `RESULT_ANALYSIS_REMEDIATION_AUDIT_AR.md`.
- اختيار الأسئلة عند بناء الاختبار وخلط ترتيب الأسئلة أثناء المحاولة وظيفتان مختلفتان؛ لم تثبت بعد مطابقة قواعد الاختيار العشوائي كاملة.

## فحص بصري لصورة الخيار

- أصلح عرض صورة الخيار المستقلة في المحاولة ومراجعة النتيجة، مع إبقاء زر إعادة تحميل الصورة خارج زر اختيار الإجابة. الاختيارات المضمنة في صورة السؤال تحتفظ بسلوكها.
- فُحصت حالة صناعية عبر Playwright بواجهة API وهمية: ظهور الصورة على شاشة المحاولة والنتيجة، وضغط الخيار وإرسال رقمه وعرض حالة الاختيار. اللقطات المحلية: `.tmp/assessment-question-desktop.png` و`.tmp/assessment-question-mobile.png` و`.tmp/assessment-review-mobile.png`.
- هذه ليست مطابقة بصرية مع القديم ولا رحلة متصلة بخادم وقاعدة حقيقيين. أوضح المالك أن أسئلته كلها اختيار من متعدد ولا يريد مسار أسئلة مقالية؛ وجود نوع مقالي برمجيًا لا يجعله أولوية ضمن النطاق المطلوب. لا يجوز اعتبار كل حالات الاختيارات منجزة دون فحصها.

## توضيح المالك وعرض السؤال والدرجة صفر

- السؤال قد يكون صورة وحدها أو نصًا وحده. في الكمي قد تضم الصورة السؤال والاختيارات، وتظهر تحتها أزرار الحروف فقط؛ لا تكرار لنص البدائل خارج الصورة. عُدل عرض المحاولة والمراجعة حتى لا يظهر وصف الصورة كنص سؤال عندما لا يوجد نص، مع إبقاء الوصف متاحًا لقارئ الشاشة.
- فُحصت في المتصفح حالتا الصورة المتضمنة للخيارات والسؤال النصي باستخدام API وهمية وصورة صناعية؛ اللقطتان `.tmp/question-image-embedded-mobile.png` و`.tmp/question-text-mobile.png`. لا تثبتان المطابقة للمرجع ولا اتصال قاعدة بيانات حقيقية.
- أصلح حساب الدرجة عندما لا توجد إجابات صحيحة: كان مجموع الدرجات الصحيحة NULL ويتسبب في فشل التسليم. اختبار PostgreSQL المعزول فشل قبل الإصلاح ونجح بعده لحالات بلا إجابة وكلها خطأ والإجابة الصحيحة. لا يعني ذلك اكتمال اختبارات كل حالات التصحيح أو التقارير.

## شريحة تحليل مهارات النتيجة

- أضيف تحليل خاص بالمحاولة من لقطة أدلة التسليم، مع نطاق المادة واسمها وعدد الأسئلة والصحيح وتصنيف النتيجة؛ يختلف عن الإتقان التراكمي. عند نقص الأدلة أو تعارض النطاق تظهر حالة غير مكتملة بلا مهارات مفترضة، ولا يُعرض التحليل إذا أُخفي التقرير.
- اجتازت حزم Go المعنية اختبار PostgreSQL المعزول، مع مادتين والسؤال المتروك وحدود التصنيف وملكية الطالب وإخفاء التقرير والأدلة الناقصة أو المكررة. فُحصت الواجهة بمتصفح وAPI وهمية في حالات التحليل المكتمل والناقص والتقرير المخفي؛ لقطات `.tmp/result-skill-analysis-mobile.png` و`.tmp/result-skill-analysis-desktop.png`.
- عند انتهاء هذه الشريحة كان ربط موضوعات التأسيس متبقيًا؛ تقدم الربط موضح في القسم التالي. أسماء التصنيف الحالية ليست لقطة تاريخية مجمدة. حقل النتيجة الأساسي في API موجود مسبقًا حتى عندما إعداد التقرير مخفي ويحتاج مراجعة منفصلة لسياسة الصلاحيات.

## ربط النتيجة بموضوع التأسيس

- عُرضت روابط الموضوعات الصريحة النشطة والظاهرة المرتبطة بالمهارة في نفس المسار والمادة، بما يسمح بعدة موضوعات؛ روابط الشرح والتدريب تفتح تبويب الموضوع المحدد. الرابط ليس تصريحًا لفتح درس أو بدء اختبار؛ قرار التدريب يبقى لخادم المواضع، والقفل لا يُزال.
- أصلح فتح موضوع خارج أول صفحة من مساحة التعلم بطلب الموضوع المحدد والتحقق من معرفه ومساره ومادته، مع رسالة خطأ وإعادة محاولة عند الفشل. كشف learner-topic صار يعيد نطاقه لتمكين هذا التحقق.
- اختبارات PostgreSQL معزولة وHTTP presenter وتطبيق Go نجحت لحالات التعدد والقفل والإخفاء والأرشفة والمادة الأخرى. اختبار متصفح بواجهات وهمية انتقل من النتيجة إلى موضوع خارج الصفحة الأولى ورفض استجابة من مادة أخرى. اللقطات `.tmp/result-remediation-links-mobile.png` و`.tmp/result-remediation-mobile.png`.
- الروابط تعكس ربط الموضوعات الحالي وليست لقطة تاريخية. لم يعتمد بعد المسار المتكامل بقاعدة حقيقية أو تشغيل فيديو تأسيس أو مقارنة صور بالأصل؛ لم تُنشأ دروس أو اختبارات أو بيانات محتوى.

## متابعة 2026-11-02: الرحلة المتصلة وعرض السؤال

- نجحت رحلة بمتصفح وخادم Go وPostgreSQL وRedis محليين مستقلين، ببيانات مصطنعة فقط: إجابة خاطئة وتسليم → نتيجة وتحليل مهارة → موضوع تأسيس → بدء تدريبه → ظهور سؤال التدريب. اللقطتان `.tmp/real-result-remediation.png` و`.tmp/real-topic-training.png`. لا تثبت هذه الحالة كل سياسات الاستحقاق أو المحاكيات أو مطابقة الأصل بصريًا.
- أُضيف إلى إعدادات إصدار السؤال رقم اختياري، ورموز مستقلة لكل اختيار، وحروف افتراضية عربية أو لاتينية، وأعلام مستقلة لإظهار رقم السؤال والرمز والنص. القيم مربوطة بفهرس الإجابة الأصلي، لا بموضع العرض بعد الخلط. الإعدادات موجودة عند الإنشاء والتعديل بإصدار جديد، مع الحفاظ على بيانات السؤال.
- تسمح الشيفرة بخيارات نصها فارغ عندما تظهر رموزها فقط، أو حين تكون داخل صورة السؤال. `000048_question_label_only_options` محلي ولم يطبق على قاعدة المستخدم. ولأن قيد PostgreSQL القديم لا يستطيع رؤية إعدادات الإصدار الأب، أزيل القيد الصفّي وتعتمد صلاحية الاختيار الفارغ على تحقق التطبيق؛ يجب تقييم أي كاتب SQL مباشر مستقل قبل التطبيق.
- نجحت اختبارات Go المستهدفة للتحقق والعرض، واختبار إنشاء HTTP مع PostgreSQL معزول للاختيارات الفارغة وقراءة الإعدادات في محاولة المتعلم. اختبار المتصفح بواجهات وهمية تحقق من الإنشاء والتعديل، وإخفاء وإظهار النص والترقيم، والرموز مع الخلط. اللقطات `.tmp/author-presentation-controls.png` و`.tmp/question-latin-presentation.png` و`.tmp/question-text-only-presentation.png`.
- عند وجود الاختيارات داخل صورة السؤال لا يخلط الخادم ترتيبها حتى لو فُعّل خلط الاختيارات، توافقًا مع الأصل؛ يظهر صف من أربعة رموز في المحاولة والمراجعة. نجح فحص إنشاء السؤال وقراءة المحاولة مع خيار الخلط في PostgreSQL معزول، بما في ذلك ثبات ترتيب اختيارات الصورة.
- إعداد إخفاء تقرير النتيجة أصبح يخفي الدرجة عند التسليم ويعود للمصدر الآمن إن وجد؛ تحقق المتصفح بواجهة وهمية. تقرير API كان يعيد النتيجة كذلك في القديم؛ لا يوصف إعداد العرض وحده بسياسة سرية. عرض الباركود العام وبقية عوارض السؤال والتطابق البصري التفصيلي بالأصل لم تُعتمد بعد. تشغيل دروس التأسيس وصلاحياتها موثق في `FOUNDATION_VIDEO_AUDIT_AR.md` ولم يكتمل.

## استكمال: موضوع التأسيس والدرس

- تأكيد المالك: رابط المهارة يفتح الموضوع الفرعي المرتبط، ويختار الطالب من دروسه بنفسه؛ وتدريباته تخص الموضوع المحدد فقط. الجديد يمرر معرف الموضوع نفسه إلى قارئ التدريبات، بينما روابط المهارة الحالية تعتمد الربط الصريح المسجل وقد تشمل موضوعًا رئيسيًا؛ لم نفرض شرطًا جديدًا على نوع الموضوع قبل فحص بيانات الربط وسلوك المنشئ.
- أضيف محليًا قارئ خادم لدرس داخل موضوع محدد وفحص للنطاق والنشر والقفل والاستحقاق، واستُخدم الفحص ذاته لتقدم التأسيس؛ لم تُعدل واجهة Gemini ولم يضف محتوى. اختبارات تطبيق Content وCommerce وLearning وAssessment نجحت؛ وفحص PostgreSQL لعلاقة الدرس بالموضوع ونطاق المادة نجح بعد تصحيح حقل ناقص في بيانات الاختبار. لم تُختبر بعد رحلة تشغيل فيديو بمتصفح أو مطابقة سياسة الاستحقاق بكل أنواع الباقات على بيانات فعلية.
- حفظ إجابة الاختبار يرفض رقم اختيار غير موجود في نسخة السؤال ويحافظ على الإجابة السابقة. نجح اختبار تطبيق وPostgreSQL معزول؛ لم تطبق تغييرات على قاعدة المستخدم.

## حماية السؤال عند تعذر التصنيف — متابعة PR #279

- مراجعة مستقلة لـ b62bcfc2 كشفت أن النسخ ومحرر القسم قد يعتمدان على تصنيف لم يكتمل. يمنع التعديل تشغيلهما حتى ينجح تحميل المسارات والمواد والمهارات؛ لا يُشترط وجود sections لأن Go يحذف الحقل عندما تكون القائمة فارغة (omitempty).
- PASS: اختبارا متصفح منفصلان باستجابات وهمية للفشل والنجاح؛ الأول فشل قبل الحماية ونجح بعدها، والثاني أثبت إتاحة الأدوات بعد التحميل. PASS: typecheck. لا يثبت ذلك كتابة قاعدة حقيقية أو سلامة كل عمليات بنك الأسئلة.
- آخر فحوص GitHub للرأس السابق b62bcfc2: backend وfrontend وdatabase وoverlap PASS؛ E2E قيد التشغيل. بعض اختبارات المسارات تستخدم بيانات وهمية ناقصة وتتحقق من العنوان فقط، ولا يصح الادعاء بأنها تحقق الوظائف أو تعطيلها لتجاوز البوابة.
- PR: https://github.com/nasef6464/almeaago/pull/279 ؛ لم يدمج ولم ينشر. الخطوة التالية: دفع هذا الإصلاح بعد التحقق ثم متابعة فحوص الرأس الجديد وتصحيح جذور فشل E2E. الأمر الأول: gh pr checks 279.

## متابعة سبب E2E — 22 نوفمبر

- رأس PR #279 هو b9f4516b؛ backend وfrontend وdatabase وoverlap نجحت وE2E فشل بمجموعات متعددة. لا دمج ولا نشر.
- السبب المثبت لبعض الفشل: أربعة ملفات تحظر أي origin بخلاف 127.0.0.1:4173 بينما CI يستخدم 5173. اختبار foundation المعزول على 4277 فشل قبل التعديل بـ ERR_BLOCKED_BY_CLIENT. التعديل يستخدم baseURL الفعلي ويحافظ على حظر المواقع الخارجية؛ دُفع بالرأس b1b71c40.
- PASS: foundation على 4277 بمهلة محلية 120 ثانية، وتسجيل الدخول وتسجيل المسار بعرض 390 بكسل؛ FAIL: اختبار الصفحة الرئيسية تجاوز خطأ الحظر لكنه لم يجد العنوان المتوقع ويحتاج تحقيقًا مستقلًا. بقية المقاسات غير مفحوصة. ملفات التعديل: auth-single-dialog وcategory-enrollment-dialog وfoundation-topic-placements وhomepage-path-home-visibility ضمن apps/web/tests/e2e.
- أسباب فشل أخرى مستقلة ما زالت مفتوحة، منها محددات قديمة واختبارات مسارات اسمها يوحي بتغطية وظيفية بينما تفحص العناوين فقط. لا يعاد تصنيفها أو تعطيلها لتجاوز البوابة. الخطوة التالية: تحقيق اختلاف عنوان الرئيسية مع المصدر، ومتابعة بقية إخفاقات E2E بعد الدفع؛ الأمر: gh pr checks 279.

## مراجعة عمل أنتجرافتي وفشل Database CI

- أنتجرافتي: قراءة فقط C:/almeaago/almeaago، الرأس b5432ca9، PR #280. يعمل على المدارس وإصلاح إعدادات واختبارات E2E، ويتداخل مع شاشة المحاولة والنتائج وملفات اختبارات هذا الفرع. لا يُدمج الفرعان دون مراجعة التعارض وسلوك حفظ الإجابة. فحص database في #280 PASS؛ بقية E2E معلقة وقت الفحص.
- Database CI على b1b71c40 فشل في مطابقة صورة hero لا في الترحيلات: فحص صورة الاختبار وجد 3 بكسلات مختلفة من 1106×3278، وأقصى فرق بقناة اللون 1. إعادة التشغيل رقم 2 للوظيفة 45007178620 PASS دون تعديل الكود أو تخفيف الفحص؛ يدل الفشل السابق على تذبذب متقطع ولم يُصلح سببه الجذري بعد.
- track4 في #280 أصلح fixture الناقص وعدل العنوان، لكن بعض الاختبارات المسماة وظائف لا تفحص سوى ظهور العنوان؛ لا تعتبر تغطية وظيفية.
- التالي: gh run view 45007178620 --json status,conclusion,attempt ثم gh pr checks 280 و gh pr checks 279، مع مراجعة صورة الفشل والتداخل قبل التكامل.

## رسالة حالة السؤال ومحددات الاختبار — 22 نوفمبر

- مصدر المرجع almeaacodax/main عند ed28102d7084899856de0371dc2c93a3d602d518. قسم المسارات الأصلي يحمل عنوان «كل ما تحتاجه للتفوق» وقد أعادته أنتجرافتي محليًا في b5432ca9؛ لم نكرر تعديلها. دمج تجريبي بالذاكرة كشف خمسة تعارضات بين b1b71c40 وb5432ca9 في نتيجة الاختبار وأربعة ملفات E2E، دون تعديل أي فرع.
- أصلحنا رسالة إنشاء السؤال المتناقضة «مسودة معتمدة» لتقول «مسودة»، وعدلنا محددات فحوص إنشاء/تعديل الأسئلة القديمة لتشير للأدوات الحالية مع إبقاء فحص البيانات. اختبار sparse choices فشل قبل التعديل بسبب الرسالة القديمة؛ PASS بعده. PASS: ثلاثة اختبارات متصفح على API وهمية تشمل رمز الخيار، تعديل إصدار دون فقد المحتوى، وتثبيت الإجابة الصحيحة بعد حذف فراغات؛ PASS typecheck. لا تثبت قاعدة حقيقية أو اعتماد السؤال.
- PR #280: database وbackend وfrontend وoverlap وdirector-nav وE2E shard 3 PASS، وشارد 1 و2 قيد التشغيل؛ بعض اختبارات shard 3 لا تثبت وظائف أسمائها. PR #279: database PASS بإعادة التشغيل بعد تذبذب الصورة، E2E فاشل. الخطوة التالية: متابعة gh pr checks 280 وgh pr checks 279 ثم معالجة تعارضات الفرعين وفحوص GitHub الفعلية.

- متابعة فحوص الأسئلة على API وهمية: PASS لحالة رفض إجابة فارغة مع الاحتفاظ بالمسودة ثم إعادة المحاولة، وPASS لحفظ ترتيب اختيارات الصورة في النوعين mcq وtrue_false بعد تحديث خطوات الاختبار للرفع التلقائي الحالي. لم تُختبر خدمة رفع أو قاعدة حقيقية بهذه الحالات. فحوص أنتجرافتي #280 النهائية: E2E shard 1 فشل 66، shard 2 فشل 56، shard 3 نجح؛ backend/database/frontend نجحت، وما زال Vercel pending وقت القراءة.

## 26 نوفمبر — جاهزية الطلاب من قاعدة البيانات الفعلية

- فرع `fix/school-evidence-storage` على أساس `cd3f11b6`. تقرير المعلم المضاف في #319 أعاد 500 محليًا بعد إنشاء مدرسة وفصل وتكليف صالح. السبب أعمدة وجداول لا تطابق PostgreSQL. صححت القراءة إلى `teaching_assignments`، وعضويات المدرسة وأذونات المدير ووحدات العقد الفعلية، وملكية الاختبار المدرسي الحالية. عُزل دليل التعلم الذاتي عن الاختبارات المدرسية مع حراسة المدرسة والفصل. ظلت عتبات القياس الحالية.
- `TestScopedLearningEvidencePostgres` PASS مع جداول مؤقتة تنسخ أعمدة المهاجرات الفعلية. استُبعد اختبار مدرسة أخرى، وقرأ التقرير دليل الاختبار المدرسي والتعلم الذاتي في مسارين منفصلين، ورُفض فصل من مدرسة غير المدرسة المختارة، ورُفض مدير سُحبت وحدة التحليل من عقده. دخل الاختبار بوابة Database CI.
- تحقق HTTP بحساب معلم تجريبي وGo وPostgreSQL على `000067`: 200 مع «لم يُقَس بعد» لطالب مسند بلا إجابات و403 لفصل خارج تكليفه. لا هجرة ولا نشر لهذا الإصلاح. المحاور B/E/G/H. يستأنف بفحوص PR واختبار قراءة لوحات المدرسة على دورها الفعلي، ثم تصميم الجدول وتدخلات التقوية على نفس بيانات الجاهزية.
- فحص الواجهة في [#324](https://github.com/nasef6464/almeaago/pull/324) كشف أن طلب لوحة المعلم يفتقد `subjectId` ويتجاوز حد الصفحة. رُبط اختيار المادة بتكليف المعلم وباسم المادة من Go. يرسل التقرير 30 طالبًا في الصفحة ويدعم الانتقال بين الصفحات مع الحفاظ على المادة والفصل ومصدر الأدلة. فشل الاختبار المخصص قبل الإصلاح ونجح بعده، مع تحقق تبديل مصدر الأدلة وقراءة الصفحة الثانية.

## مراجعة وأرشفة السؤال — 22 نوفمبر

- على b2675d45 أُعيدت فحوص واجهة وهمية لسلوك إلغاء الأرشفة وتأكیدها؛ PASS: لا طلب عند الإلغاء، PATCH بحالة archived ورقم الإصدار وCSRF عند التأكيد ولا DELETE. PASS: إرسال للمراجعة ثم الاعتماد بحالتي pending_review وapproved والإصدار وCSRF. PASS: رفع Cloudinary الموقّع الوهمي دون api_secret في الطلب. لا تثبت الفحوص سلوك خدمة أو قاعدة حقيقية.
- بقي اختبار إنشاء سؤال الإدارة على سطح المكتب فاشلًا؛ يفترض غياب زر الحذف وحقل وصف صورة لم يُعثر عليه في الواجهة. الزر الحالي يؤدي للأرشفة؛ لم نحذف الاختبار أو نسقط شرط وصف الصورة. مراجعة عقد المصدر وسلوك حقل الوصف ما زالت مطلوبة.
- #280 عند b5432ca9: مجموعتا E2E فشلتا (66 و56 اختبارًا) وثالثة نجحت؛ database وbackend وfrontend PASS. #279 عند b2675d45: database وbackend وfrontend PASS؛ E2E قيد التشغيل. التالي gh pr checks 279 ومراجعة تعارضات #280 قبل دمج أي شيء.

## وصف صورة السؤال — 22 نوفمبر

- راجعنا المصدر ed28102d7084899856de0371dc2c93a3d602d518 في dashboards/admin/builders/UnifiedQuestionBuilder.tsx: لا حقل وصف يدوي في المنشئ، بل الوصف الافتراضي كود السؤال. Go كان يستخدم اسم الملف؛ عُدل لاتباع الكود دون المساس بالوصف الموجود مسبقًا.
- اختبار إنشاء سؤال الإدارة ببيانات وهمية فشل أولًا (الوصف q بدل Q-NEW) ثم PASS بعد الإصلاح، بما في ذلك CSRF والصورة والمهارات. فحص الأرشفة المنفصل يحافظ على اختبار عدم DELETE. PASS typecheck. لا دليل من الخدمة الحقيقية أو قاعدة البيانات لهذه الشريحة.
- مرجع #279 السابق a73b5ba4: backend/database/frontend/overlap PASS وE2E قيد التشغيل؛ #280 يعمل أنتجرافتي في worktree آخر دون تدخل. الخطوة التالية gh pr checks 279، وفحص تعارضات التكامل قبل الدمج.

## متابعة النشر — 22 نوفمبر

- الرأس الحالي f432f66d على PR #279. إعادة الاختبارات الستة student-attempt-save-serialization على منفذ 4277 مع API وهمية PASS؛ تشمل فشل الحفظ على ثلاثة مقاسات، منع التسليم أثناء الحفظ، إعادة محاولة التسليم واستعادة الإجابة المؤكدة. لا تثبت اتصال قاعدة حقيقية بهذه الإعادة.
- GitHub: backend/frontend/database/overlap PASS للرأس f432f66d؛ E2E ثلاث مجموعات جارية، وVercel pending. ربط Vercel MCP لا يملك صلاحية فريق المشروع (403)، وتوليد رابط ترخيص فشل 404؛ لا يثبت ذلك حالة النشر الفعلية. لم يُعدل أي إعداد سحابي ولم يُنشر.
- #280 ما زال في الرأس b5432ca9 مع تعديلات غير ملتزمة لأنتجرافتي؛ فحوصه تحتوي فشل E2E وتعارضات مع #279. التالي: gh pr checks 279؛ ثم تشخيص النتائج وإنهاء دمج التعديلات بعد انتهاء الكاتب الآخر.

## أصل تعطل معاينة Vercel وفحوص الدمج — 22 نوفمبر

- مصدر Neon project wandering-dream-40787500؛ production br-damp-feather-b9lqdru1 وتسعة فروع إضافية، فوصل العدد إلى عشرة. قراءة واجهة Vercel للـ preview عند f432f66d أظهرت فشل Neon branching: Branch limit exceeded؛ ليس خلل بناء. لم نتجاوز الفحص ولم نحذف أو نغيّر قاعدة الإنتاج.
- المرشح br-tiny-snow-b97tvlcw فرع Vercel مؤرشف لطلب #257 المدموج؛ بيانات Neon قبل الاستعلام سجلت compute_time_seconds=0 وwritten_data_bytes=0. بدأ pg_dump قراءة على الفرع المرشح فقط بعد مطابقة المضيف لواجهة Neon. نسخة قاعدة neondb المحفوظة مشفرة AES-GCM في .tmp/integration/neon-backups/preview-257-20261122.dump.aesgcm ومفتاحها مرتبط بحساب Windows عبر DPAPI؛ تحقق فك التشفير والتجزئة وفهرس pg_restore PASS. لا تشمل كلمات مرور الأدوار أو الوسائط الخارجية، ولم تجر تجربة استعادة كاملة؛ لا يصح القول إنها نسخة كاملة للفرع. Neon رفض snapshot لأن الفرع ليس root. لم يحذف أي فرع.
- اختبار #279 عند f432f66d: backend/frontend/database/overlap PASS؛ E2E شارد 1 و2 و3 FAIL (64، 54، 234 حالة). اختبارات student-attempt-save-serialization الستة وquestion-bank-admin المستهدفة PASS على GitHub بمحاكاة. هذه الأرقام لا تثبت أن جميع الفشل أعطال منتج ولا تبرر تخطيها. Vercel check فشل بسبب Neon limit رغم بقاء GitHub Vercel pending.
- أنتجرافتي تعمل الآن بملفات غير ملتزمة تشمل AssessmentAttemptPage.tsx؛ لا تُلمس نسختها أو تُدمج دون انتهاء العمل ومراجعة التعارض. الخطوة التالية: حل فحوص E2E على رأس واحد، والتحقق من خطة الحفاظ على فرع المعاينة قبل أي حذف، ثم إعادة فحص Vercel وCI دون تجاوز البوابات. الأمر الأول: gh pr checks 279.

- محاولة استعادة النسخة إلى PostgreSQL محلي معزول FAIL لأن إضافة pg_session_jwt غير متاحة محليًا؛ لا يثبت فهرس النسخة قدرتها على الاستعادة الكاملة. أُوقف خادم الاختبار، وحظرت المراجعة الآلية إزالة مجلد الاختبار .tmp/integration/restore-check-257-f685b929ed؛ يُحتمل احتواؤه بيانات مستعادة جزئيًا. لم يُحذف فرع Neon المرشح أو قاعدة الإنتاج. لا ينفذ الحذف قبل إثبات استعادة كاملة وتفويض محدد.

## 23 نوفمبر — استعادة ملخص نتيجة الطالب من مرجع المالك

**PARTIAL.** المرفقان يعرضان شاشة النتيجة في Go وLegacy. مصدر Legacy `ed28102d7084899856de0371dc2c93a3d602d518` والمنتج الأساسي `f0bbb96bec2f77b409bc6752e713401440f90af3`. العمل على فرع `fix/student-result-legacy-parity`. فُصل ملخص النتيجة ومراجعة الأسئلة، واستُعيد ترتيب الدرجة والتوزيع ووقت الحل والأزرار، وتحليل المهارات وخطوة التدريب من بيانات المحاولة. احتُفظ بسجل المحاولات ومصدر الرجوع وسياسة إخفاء الدرجة والحلول كما يرجعها الخادم. لا تغيير في إجراءات التصحيح أو صلاحيات الخادم أو قاعدة البيانات.

**الأدلة:** RED لفقد عنوان وملخص Legacy في `assessment-results.spec.ts` ثم PASS في الإعادة المحلية المركزة لأربع حالات بمُحاكاة HTTP. لقطة الملخص في 390/820/1440 من بيانات تجربة، ولقطات المرجع من HTML المالك على المقاسات نفسها ببيانات مختلفة. نجح `npm --prefix apps/web run typecheck`، ونجح `TestPreparedQuizLiveBrowser` لحالتين على Go وPostgreSQL معزول: اختبار جاهز من محرر اختبار إلى طالب، واختبار درس مُهيأ وحفظ النتيجة والعودة. قاعدة الاختبار أوقفت. لم تُرفع الدفعة إلى GitHub.

**المتبقي:** بطاقة الأداء لكل مادة تحتاج بيانات موثوقة على مستوى المادة من الخادم. مراجعة الأصل الكاملة تشمل عرضًا متسلسلاً للأسئلة، مشاركة بطاقة النتيجة، مقارنة التقرير الكامل، وتكافؤ التنقل بعد التسليم. صفحة المحاولة تعرض تأكيد التسليم الحالي ثم الملخص المستعاد. لا شهادة لتطابق بصري بنفس البيانات أو لمطابقة 100%. ابدأ الجولة التالية بفحص `internal/assessment/repository/postgres/result_review_repository.go` وواجهات النتيجة في Legacy قبل إضافة مؤشرات خادم جديدة.

الفحص الموسع: 29 PASS و5 FAIL في التشغيل المتوازي. الحالات الخمس نجحت في الإعادتين المستهدفتين بعد تكييف خطوات دخول المراجعة، 4/4 و6/6. لم تُعد المجموعة الموسعة كاملة بتشغيل واحد أخضر.

## 26 نوفمبر — إتاحة بطاقات المادة من إدارة المسارات

- مرجع Legacy هو `ed28102d7084899856de0371dc2c93a3d602d518` في `FoundationManager.tsx` و`PathsManager.tsx` و`SubjectQuizzesPanel.tsx`. أساس Go هو `58ebc7ea62b40de1bfc3aa4b87c47ec78d1117e0` وتطبيق الدفعة `f330fe9f6c552546e6286d8cf75d79ef627f6217` على [#317](https://github.com/nasef6464/almeaago/pull/317). الطلب مسودة مستقلة عن #316.
- **VERIFIED محليًا.** مدير المنصة ← المسار والمادة ← بطاقة الموضوع الرئيسي ← `GET/PUT /api/v1/foundation/topics/{id}` مع `expectedRevision` ← Content Go ← `foundation_topics.is_locked` ← ساحة تعلم الطالب. ظهر الأثر في الاتجاهين مع بقاء الظهور ورفض كتابة الطالب 403.
- **VERIFIED محليًا.** مدير المنصة ← بطاقة التدريب أو الاختبار العادي ← `GET /api/v1/assessments` بمرشح `normalMode` ونطاق المسار والمادة ← استرجاع حالة موضع المادة في نفس الطلب ← زر تبديل واحد ← `PATCH /api/v1/assessment-placements/{id}` مع `expectedUpdatedAt` ← Assessment Go ← `assessment_learning_placements.access_type` ← قائمة الطالب. لا ترحيل لهذه الدفعة.
- فحوص Go لحزم المحتوى والاختبارات PASS، وفحص PostgreSQL لضم موضع المادة المنشور واستبعاد سجل بلا موضع PASS. اختبار Chromium بمحاكاة HTTP PASS عند 390/820/1440، وأثبت بقاء الظهور والترتيب والحالة بعد التحديث. دليل التشغيل الحقيقي المحلي في `C:/almeaago/tmp-evidence/taxonomy-workspace-audit/card-access-live.cjs` للبيانات التجريبية فقط. فشل CI الأول في محمل اختبار فصل المهارات بسبب المكونات المضافة وصُحح مع بقاء شروط الاختبار ونجاح 11/11 محليًا.
- **PARTIAL.** الزر الخارجي يبدّل الحالة مباشرة مثل الأصل ويحتاج مكان ظهور قائمًا للنسخة المنشورة في المادة. عند غيابه توفر البطاقة رابط المركز. لا إثبات للتكافؤ البصري الكامل لصفحة إدارة المسارات. المحاور المتأثرة A/B/D/E/G/H. طُبقت مهارتا مطابقة الأصل وعقود API. لا دمج ولا نشر إنتاج. أول إجراء بعد الاستئناف `gh pr checks 317` على آخر رأس.

## 26 نوفمبر — عقد كشف الطلاب للمشرف والمعلم ومدير المنصة

- `fix/school-roster-json` على أساس `cd3f11b6`. كشف الطلاب في `GET /api/v1/schools/{schoolId}/roster` كان يرسل أسماء Go مثل `UserID` و`Roles` بينما الواجهة تقرأ `userId` و`roles`. صُحح العقد في `internal/organizations/domain/core.go` وOpenAPI. لا هجرة لهذه الدفعة. إصلاح إنشاء المدرسة مستقل في #322.
- اختبار HTTP المطابق لأسماء المفاتيح RED على الأصل ثم PASS، وحزمة `go test ./internal/organizations/...` PASS. في Go/PostgreSQL محلي على `000067` ثبت أن المشرف يرى الطالب داخل فصله فقط، والمعلم يرى فصله المسند وحده، والمدير ينقل الطالب ضمن المدرسة ويرفض قراءة مدرسة أخرى. تفعيل وحدة الاختبارات في العقد أعطى المدير 200، وسحبها أعاد 403 لنفس الجلسة.
- رفض الخادم محاولة المشرف للنقل عبر مسار المدير. نقل المشرف يحتاج مسارًا مستقلًا يفحص التفويض النشط للفصل المصدر والوجهة داخل معاملة واحدة. لا اعتماد بصري كامل لهذه الجولة. تمت مراجعة محوري الصلاحيات وعقود API. أمر المتابعة الأول `gh pr list --head fix/school-roster-json` ثم فحوص الرأس.
