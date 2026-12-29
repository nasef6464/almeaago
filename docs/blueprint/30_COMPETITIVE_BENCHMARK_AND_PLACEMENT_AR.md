# 30 — المقارنة المرجعية وخريطة تركيب التطوير داخل المئة

**INTENDED / مواصفة تنفيذية مكملة — 5 ديسمبر 2026.** هذه ليست خطة حاكمة جديدة، ولا تقرير إنجاز، ولا إذن نشر/إنفاق. تتبع [Plan03](../migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md) و[التطوير الشامل 21](21_UNIFIED_PRODUCT_DEVELOPMENT_AR.md) و[AGENTS.md](../../AGENTS.md). دراسة صفحات عامة بتاريخ 5 ديسمبر 2026. مراجع منافسين هي إلهام لا سلطة على قرارات المالك، ولا دليل وصول إلى لوحات خاصة أو تفوق سوقي أو إثبات أثر تربوي. لا نسخ أو استعمال مواد غير مرخصة.
مصدر خريطة المكان: `apps/web/src/app/App.tsx` و`apps/web/src/features/content/components/AdminDashboardShell.tsx` عند `2b8db181`، ومواصفات 17. الرابط الموجود في المصدر ليس إثبات تشغيل إنتاجي. كل عنصر واجهة جديد أدناه **تصور تنفيذي مقترح داخل النطاق المعتمد**؛ راجع الموجود قبل إضافته، وحافظ على التصميم. اقرأ فقط بطاقة الشريحة المعنية. طبق عقد الجاهزية §6 في 21، وفحص رحلة حقيقية محلية قبل الرفع، والبوابات المطلوبة، والملكية والتفويض. لكل خطوة: جرد الموجود، RED ثم GREEN، دليل الاستخدام/الحفظ/الصلاحية، تحديث السجل الحالي. لا إعادة عمل مثبت ولا إنشاء محرك أو قاعدة بيانات موازية. القيم التعليمية والمالية والأسماء التجارية غير المحسومة لا تصبح نافذة بمجرد هذه المواصفة.


## المقارنة السعودية
| مصدر عام | الملاحظة | أين تركب الفائدة في المئة | نطاق |
|---|---|---|---|
| [المنصف](https://elmonsf.com/) | تأسيس ومحوسب ومحاكاة وبحث عن سؤال قريب | questionbank + learning + review؛ تشابه مرشح للمراجعة ونسخ مؤهلة | Q/T5/G2 |
| [تقدر](https://tiqdr.com/public/ar)، [وصف البنوك](https://www.tiqdr.com/public/ar) | بنوك محوسب، شرح مرئي وتدريب | إدارة البنوك داخل questions، إتاحة في صفحات المادة والاختبارات | Q1–Q3 |
| [أبواب](https://play.google.com/store/apps/details?gl=sa&hl=ar&id=me.abwaab.abwaabv2_app) | خطة أسبوعية ومرشد وتقارير أداء | /plan + /reports + إسنادات المعلم/المرشد؛ من G | G2/G3/T |
| [المفكر](https://almfkr.sa/?page_id=55) | تدريب يومي ومحاكيات وتجربة متميز | dashboard/plan/assessments/achievements؛ دون وعد مكافأة | G2/RW |
| [يلو](https://yellowqts.com/ar/) و[إعلانات المنصة](https://t.me/s/qtahsili) | تأسيس وتجميعات، حفظ ومراجعة وأخطاء واختبارات مخصصة (معلن) | foundation/questionbank/review/assessment؛ لا استعمال تجميعات غير مرخصة | Q/T5 |
| [قدراتك](https://qodratak.sa/) | توحيد تأسيس ومحوسب وخطة وتحليل | رحلة المادة والهدف، لا صفحات مشتتة | G2 |
| [تحضيري قدرات](https://qudurat.tahdiri.com/) | تمارين مهارية واختبارات موقتة وأخطاء | practice/review/assessment-results | G/Q |
| [ت التعليمية](https://tedu.sa/) | مقارنة المحاولات وتحليل الأداء | reports ومعلم/مدرسة، مع شروط التكافؤ | G3/G4/T1 |
## المقارنة العالمية والإدارية
| المصدر | الملاحظة | التطبيق المقترح |
|---|---|---|
| [IXL Diagnostic](https://www.ixl.com/diagnostic-hub)، [Skill Usage](https://www.ixl.com/help-center/article/5861272/how_can_i_use_the_skill_usage_report) | خطة مهارات من تشخيص وتقارير filtered | G1–G4، لا تقليد score proprietary |
| [ALEKS](https://www.aleks.com/about_aleks/) | الفرق بين معروف وما أصبح الطالب جاهزًا لتعلمه وإعادة القياس | G1/G2/G6 و/plan |
| [Khan Academy mastery](https://support.khanacademy.org/hc/en-us/articles/115002552631-What-are-Course-and-Unit-Mastery) | إتقان المهارات وتقدم الوحدة | /learning /reports دون XP=mastery |
| [Canvas Mastery Paths](https://community.instructure.com/en/instructure/kb/articles/662760-what-are-mastery-paths) | محتوى متمايز بناء على أداء | تكيف G2/T3 داخل المحتوى الحالي |
| [Moodle Question Banks](https://docs.moodle.org/503/en/Question_Bank)، [statistics](https://docs.moodle.org/dev/Quiz_report_statistics) | إصدارات وأسئلة محفوظة وتحليل إحصائي | Q/G5/G6؛ عينة كافية قبل إحصاء جودة |
| [H5P](https://h5p.org/tutorial-interactive-video) | نقاط تفاعل في الفيديو وتفرع | lesson player القائم، لا استبدال assessment |
| [Classera تقارير الإدارة](https://manual.classera.com/ar/docs/management-reports-4/) | فترات ونطاق وتقارير وتصدير | schools/reporting/T1–T4 |
| [VClasses](https://www.vclasses.net/ar) | دورات وفصول مباشرة ومرفقات وتجارة | content/course/live/commerce الحالي |
| [عشرة](https://docs.10ashara.com/) و[وصف الشركة](https://3kode.com/ar/ashara) | مرجع سابق في 21/22 لاستوديو المحتوى والمهام | اقتراحات T5/RW؛ لم يثبت اقتصاد مكافآت مطابق |
كل فكرة إضافية لا تغطيها المواصفات السابقة PROPOSED حتى مراجعة واعتماد؛ لا نسخ مميزات competitors عميانًا أو ادعاء نتائج ضمانية. الأولوية للأثر المقاس وسهولة الاستخدام والتكلفة والصلاحيات.

## تحديث 29 ديسمبر 2026 — دلتا مرجعية على المنصات التعليمية
تُضاف هذه المراجع العامة إلى الجدول السابق دون إنشاء خارطة ثانية. المرجع لا يثبت بنية المنافس الخاصة أو أداء المئة. معظم القدرات مشمولة في [26](26_PROFESSIONAL_SCHOOLS_REPORTING_EXECUTION_AR.md)، [29](29_OPERATIONS_QUALITY_RELEASE_EXECUTION_AR.md) وPlan03؛ الجرد والاختبار أولًا.

| المرجع الرسمي | الدلالة المناسبة للمئة | تحقق تطبيقي داخل المالك الحالي |
|---|---|---|
| [Classera LMS](https://classera.com/en/products/classera-lms/)، [لوحة ولي الأمر](https://manual.classera.com/docs/personalized-child-dashboard-learning-analytics/)، [إدارة الدرجات](https://manual.classera.com/docs/grade-management-2/) | تجربة الأدوار والجدول والخطط والمهارات وتقارير الفترات | organizations/reporting/parents — عقد/استيراد/تسكين/تفويض وإلغاء، اختيار الابن، تقرير ومقام ومرشح وتصدير من نفس مصدر البيانات. T1/T4/G3؛ لا SIS أو محرك درجات موازٍ. |
| [Noon السعودية](https://www.noonacademy.com/ar-sa)، [Noon](https://www.noonacademy.com/)، [سياسة المعلم](https://www.noonacademy.com/ar-sa/teacher-policy) | تدريب القدرات والتحصيلي، حصة جماعية وتفاعل ودعم | realtime/assessment/operations — بدء/سؤال/إعادة اتصال/انتهاء وتقارير مشاركة وصلاحية؛ بلاغات دعم مقيدة بالخصوصية. لا بث أو دردشة إضافية مدفوعة. |
| [Khan Unit Missions](https://support.khanacademy.org/hc/en-us/articles/360030694212-How-do-I-create-Unit-Missions-for-my-students)، [Canvas contributing scores](https://community.instructure.com/en/en/kb/articles/664607-versionsinformation-foer-canvas-2026-07-18) | هدف الوحدة، مصدر الدليل وربط التجزئة بالتدخل | learning/G2–G4/T3 — سبب التوصية، مهمة صغيرة، متابعة ثم إعادة قياس، نقص الأدلة ليس ضعفًا. لا تغيير درجات رسمية أو خوارزمية ملكية. |
| [Moodle Question Banks](https://docs.moodle.org/501/en/mod/quiz/question) | المحتوى المراجع وإصدار السؤال الثابت | questionbank/assessment/G5/G6 — استيراد/مراجعة/اعتماد/إسناد ثم تعديل السؤال دون تغيير المحاولة المثبتة، واختبار جودة الإحصاءات على عينة كافية. |
| [1EdTech QTI](https://www.1edtech.org/standards/qti)، [OneRoster](https://www.1edtech.org/standards/oneroster) | صيغ تبادل محتوى وقوائم صفوف | جرد JSON/CSV الحالي؛ محول مستقل فقط عند حاجة مدرسة مثبتة واعتماد، دون اعتماد توافق أو تكامل مدفوع. P2. |
| [ETEC نافس](https://etec.gov.sa/ar/programs/nafs)، [WCAG 2.2](https://www.w3.org/WAI/standards-guidelines/wcag/)، [دليل SDAIA](https://dgp.sdaia.gov.sa/) | المواءمة السعودية، الإتاحة، الخصوصية | taxonomy/learning/review/roles — المهارات والمصادر الرسمية، قارئ الشاشة وRTL، أقل بيانات وعزل المدارس/الأبناء، احتفاظ وفق سياسة معتمدة. لا شهادة رسمية دون تقييم مستقل. |

### دورة القيمة التعليمية (نفس المراكز القائمة)
من إدخال السؤال/الفيديو والمهارة والنسخة، إلى المراجعة والإتاحة والباقات، إلى الطالب والتأسيس والتدريب والمحاكاة، إلى محاولة محفوظة وتقويم وتدخل وإعادة قياس، إلى تقارير مُصرح بها وطباعة/تصدير، إلى متابعة التشغيل والتكلفة والاستعادة. لكل حلقة اختبر المدخل الصحيح/الخاطئ والحالة الفارغة والإلغاء والصلاحية والأثر في الحلقة التالية وفق الأدوار. اربطها بمحاور A–H في [الدليل الهندسي](../engineering/AGENT_ENGINEERING_HANDBOOK.md) وسجل الأدلة الحالي؛ لا تُكثّر البطاقات أو تخلط الإثبات بالمواصفة.

## خريطة التركيب (مسارات موجودة في App.tsx والقائمة، لا إثبات صلاحيتها الحية)

| مركز حالي | المسار | تطوير في نفس السياق | بطاقة تنفيذ |
|---|---|---|---|
| الصفحة الرئيسية/الهوية/الإعلانات/الخطوط | /admin-dashboard/homepage ، /admin-dashboard/announcements ، /admin-dashboard/platform-fonts | الحفاظ على الهوية والوصول، QA للزائر | 29/31 |
| إدارة المسارات | /admin-dashboard/taxonomy | نطاق المجموعات/الأهداف والإتاحة دون خلق مسارات جديدة | 23/24 |
| مركز المهارات | /admin-dashboard?tab=skills | ربط السؤال/التأسيس، فجوات التغطية وG | 23/24 |
| بنك الأسئلة | /admin-dashboard/questions | البنوك، المصنع، الإسناد والمراجعة | 23 |
| مركز الاختبارات/باركود | /admin-dashboard/assessments و?tab=barcode | قوالب/نسب بنوك/أقسام/نشر وتوزيع | 24 |
| التأسيس/الدروس/المحتوى/المكتبة/اعتماد المحتوى | /admin-dashboard/content?tab=foundation/lessons/courses/library/review (tab منفصل لكل قيمة) | المصانع، الفيديو، الاعتماد | 25 |
| التجارة | /admin-dashboard/commerce | استحقاقات/باقات/مكافآت مقيدة | 27 |
| المستخدمون والمدربون | /admin-dashboard/users ، /admin-dashboard/trainers | التفويض والإسنادات وعلاقات العمل | 26/27/31 |
| المدارس | /admin-dashboard/schools | عقود/نطاقات/تكليفات | 26 |
| الفصل الذكي | /admin-dashboard/classroom | إدارة العقود والجلسات | 26 |
| الإشعارات | /admin-dashboard/notifications ، /notifications | إخطار بالحدث الحقيقي، جمهور/توقيت/retry وتفضيلات وفق 08 | 26/29/31 |
| التقارير | /admin-dashboard/reports ، /reports | G والتقارير المهنية والجودة والميزانية | 24/26/27 |
| الذكاء الاصطناعي | /admin-dashboard/ai | المساعد والأدوات والميزانية | 28 |
| العمليات | /admin-dashboard/operations | مراقبة/تدقيق/إصلاح مقيد | 28/29 |
| التكاملات والإعدادات | /admin-dashboard/integrations | مركز إضافات مقترح، enablement وMCP | 28 |
| النسخ | /admin-dashboard/backups | proof واستعادة معزولة | 29 |
| الطالب | /dashboard ، /learning ، /category/:pathId ، /courses ، /plan ، /reports | هدف/تعلم/بنوك/تأسيس/دورة/خطة | 23–25 |
| المحاولات والمراجعة | /assessments ، /mock-exams ، /assessment-attempts/:attemptId ، /assessment-results/:attemptId ، /review ، /review/practice | التقييم والمراجعة والعلاج | 24 |
| الحساب/الإنجاز/الدفع | /profile ، /achievements ، /pricing ، /cart ، /checkout ، /my-requests | الوصول والتميز والسفراء | 27 |
| المعلم والمدرب | /school-teacher-dashboard ، /trainer-dashboard | المهام/الإسنادات/الأدوات | 25/26 |
| مشرف ومدير مدرسة وولي أمر | /supervisor-dashboard ، /school-director-dashboard ، /parent-dashboard | أدلة وتدخلات وتقارير scoped | 24/26 |
| جلسات الفصل | /classroom/:sessionId ، /classroom/:sessionId/teacher ، /classroom/:sessionId/projector | فصل متكامل | 26 |

لا نعيد تقسيم القائمة الجانبية أو نغير URLs الحالية دون سبب ومراجعة UX/redirect/auth. إضافة تبويب أو panel داخل المركز صاحب الحقيقة هي الافتراض التصميمي؛ تحقق من الملاءمة عند تنفيذ الشريحة. المسارات المقترحة لم تُضف للكود في هذه الدفعة.
## مصفوفة بدء العمل
- أولًا: أغلق فجوات الإنتاج/الأدلة P0/P7/Tier5 وفق Plan03، مع استمرار G. حالة البنوك الحالية وفجوة الأصل/جودة القص من #368 تختبر محليًا دون وقف العمل المستقل.
- ثانيًا: شريحة Q الحالية من 23، استعمل G/04 في 24، الشريحة T5 التي يجيزها Plan03 من 23/25. بعد G7 أو تفويض استقلال موثق: T1–T7 من 26/25/28/29. RW بحسب جاهزية G والتجارة والسياسة في 27. قدرات AI/ops آمنة مبكرة حسب اعتماديات 28/29، لا تمنح صلاحيات إضافية.
- عند استئناف العمل: اقرأ Plan03 وCheckpoint وAGENTS و21، اختر بطاقة واحدة بملكية واضحة، استخرج حالة البنود بالدليل، نفذ أول فجوة، أعد اختبار الرحلة، حدث السجل. لا تضف roadmap جديدًا أو تنفذ 23–31 كلها في دفعة برمجية واحدة.
## حدود اكتمال الوثائق
تمت مراجعة المراجع المركزية وملفات route/menu وخريطة 17 ومصادر السوق العامة المتاحة. لم تُسترجع جميع محادثات المالك التاريخية/Dot حرفيًا، ولم تُفحص كل لوحة خاصة بالمنافس أو جلسة مستخدم حية، ولم يُجر اختبار تطبيق في هذه الدفعة. التفاصيل غير المحسومة (العتبات الأكاديمية والاقتصاد المالي وحقوق المصادر والواجهة الدقيقة) تبقى ضمن مواصفات/اقتراحات لا تُفعّل بلا سند. هذه البطاقات قوية للتوجيه والتنفيذ وفق الجرد، وليست ادعاء اكتمال المنتج أو مواصفة نهائية لكل حقل/DTO دون مراجعة الكود الفعلي.
