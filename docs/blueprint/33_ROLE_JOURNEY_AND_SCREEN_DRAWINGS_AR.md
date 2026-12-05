# 33 — مخططات تجربة الأدوار: الطالب والمعلم والمدرسة والزائر

**مخطط تطوير مبنى قائم — 5 ديسمبر 2026، INTENDED/TARGET.** تابع [Plan03](../migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md) و[21](21_UNIFIED_PRODUCT_DEVELOPMENT_AR.md)، ولا يمثل خطة موازية أو إذن تفعيل. المراجع [17](17_UI_SCREEN_WORKFLOW_MAP_AR.md)، [24](24_LEARNING_ASSESSMENTS_AND_ADAPTIVE_EXECUTION_AR.md)، [25](25_CONTENT_FOUNDATION_COURSES_MEDIA_EXECUTION_AR.md)، [26](26_PROFESSIONAL_SCHOOLS_REPORTING_EXECUTION_AR.md)، [27](27_COMMERCE_REWARDS_AND_ACCESS_EXECUTION_AR.md)، [31](31_ACADEMIC_ASSIGNMENTS_COMMUNICATIONS_PUBLIC_EXECUTION_AR.md).
**مصدر المسح:** `apps/web/src/app/App.tsx` و`apps/web/src/features/content/components/AdminDashboardShell.tsx` وعقود `api/openapi/openapi.yaml` عند `2b8db181e90868728f210b8ac7d092d2a7a969eb`؛ وفحص مباشر للمكونات QuestionBankAdminPage/QuestionCollections/ContentAdminPage/AssessmentAdminPage وعميل questionbank وخدمة import. هذه لقطة معمارية حقيقية وليست إثبات كل شاشة أو DTO أو رحلة إنتاجية. باقي المكونات مداخل مثبتة في App.tsx؛ تفاصيلها الداخلية تُجرد قبل تعديلها. **E** = موجود في المصدر، **T** = تعديل/تصور تنفيذي داخل النطاق، **D** = قرار جوهري غير محسوم. لا يُحوّل T إلى ادعاء قرار مالك حرفي. لا استرجاع كامل للمحادثات السابقة؛ حافظ على قرارات المالك التي أمكن توثيقها في 03–31. استخدم هذه الخرائط مع البطاقة المعنية فقط. لا إعادة بناء أو نقل صفحات أو إنشاء جداول/API جديدة إلا بعد إثبات فجوة واعتماد العقد. تحقق من أحدث HEAD والملكية والمهارات، واعتمد الرحلة الحقيقية محليًا قبل الرفع.


## 1. توزيع الرحلة التعليمية في المبنى الحالي

E: StudentNavigationProvider وStudentPathBar وOriginalHeader وStudentDashboardPage وLearningSpacePage موجودة في App.tsx. احتفظ بالهوية والتنقل وسياق المسار/المادة. T: أظهر الإضافات في سياقها، لا تحول dashboard إلى قائمة عشرات أزرار. حافظ على التقسيم السابق بين الرحلة التعليمية والاختبارات والأدوات والدعم؛ اللون من tokens الحالية وليس اختيارًا جديدًا.

```text
تسجيل دخول حقيقي → لوحة الطالب /dashboard
  ├─ الهدف وحالة الأدلة [استكمل خطتي] → /plan
  ├─ مساراتي → /learning أو /category/:pathId
  │    ├─ التأسيس → موضوع → درس / فيديو / ملف / تدريب قصير
  │    ├─ الدورات → /learning/courses/:courseId
  │    ├─ التدريبات → مجموعات ديناميكية مؤهلة → /quiz أو attempt
  │    ├─ الاختبارات → /assessments → start
  │    └─ المحاكيات → /mock-exams
  ├─ نتيجة → /assessment-results/:attemptId
  │    ├─ [راجع أخطائي] → /review → /review/practice
  │    └─ [الخطوة التالية] → موضوع/تدريب/خطة وفق G
  ├─ تقاريري /reports | إنجازاتي /achievements | ملفي /profile
  └─ الإشعارات /notifications | الدعم /qa و/my-requests | حجز/جلسات
```
الأسماء داخل الرسم مواقع مقترحة ضمن الروابط المثبتة، وليست إضافة routes. لا تكرر بطاقة أو درجة في أكثر من مكان من مصدر مختلف.

## 2. الطالب: جدول الشاشات والإجراءات

| ID / E component وroute | احتفظ بـ | أضف/عدّل T | الإجراء المتوقع والسلطة |
|---|---|---|---|
| ST-01 StudentDashboardPage /dashboard | ملخص/رحلة/تنقل حالي | بطاقة الهدف: المقاس/المطلوب، الإتقان والجاهزية بمعناهما المختلف، حالة غير كاف، إجراء واحد «استكمل خطتي» | G authoritative summary؛ لا نسب وهمية، غير المقاس ليس ضعيفًا |
| ST-02 LearningSpacePage /learning وLegacyCategoryPage /category/:pathId | تبويبات المادة الحالية، العودة | scope/تقدم موضوعات، بنوك ديناميكية داخل التدريب/الاختبارات وفق visibility | taxonomy + content + catalog + access؛ لا أسماء ثابتة أو توسيع وصول |
| ST-03 تأسيس داخل المادة | موضوع/محتوى قائم | «افتح الدرس»، «ملف الدعم»، «ابدأ التدريب»، «عودة للموضوع» | topic/placement/entitlement؛ إكمال/حالة فشل/مقفل، لا mastery للمشاهدة |
| ST-04 CourseView /learning/courses/:courseId و/course/:courseId | قائمة وحدات ودروس ومشغل | استئناف الموضع، chapters/captions/markers، نشاط تفاعلي، «أكمل الدرس» وفق شروطه | learning-progress وmedia، لا duplicate completion؛ reload |
| ST-05 SelfQuizPage /quiz | اختيار المسار/المادة/المهارة | اختيار بنك مخول، عدد/وضع، «ابدأ التدريب» بعد تحقق Go | assessment eligibility snapshot، لا نقص صامت |
| ST-06 AssessmentAvailabilityPage /assessments وAssessmentAssignmentsPage /assessment-assignments | العادي والموجه | فلتر بنك/نوع، حالة جديد/مستمر/مكتمل/غير مؤهل، «ابدأ/استأنف» | placement + entitlement، رفض مباشر خارج النطاق |
| ST-07 MockExamsPage /mock-exams و/quizzes | بطاقات المحاكيات | مجموعات ظاهرة وفق showMocks، أقسام/وقت/أهلية من التعريف، «ابدأ الاختبار» | لا ادعاء اختبار رسمي أو أوقات غير معتمدة |
| ST-08 AssessmentAttemptPage /assessments/:assessmentId/start و/assessment-attempts/:attemptId | runner الحالي | مؤقت واضح، السؤال/صورة zoom، «السابق/التالي»، review mark، حفظ/تسليم، reconnect/resume | Go authoritative time/snapshot/scoring؛ ممنوع مفتاح أو AI يحل أثناء محاولة مقيدة |
| ST-09 AssessmentResultsPage /assessment-results/:attemptId و/my-quizzes | نتيجة ومراجعة | الدرجة/المقام/الأقسام/مهارات دليل مؤهل، «شرح»، «حفظ للمراجعة»، «الخطوة التالية» | attempt immutable، إظهار الإجابة حسب السياسة |
| ST-10 ReviewLibraryPage /review و/favorites وReviewPracticePage /review/practice | المحفوظات/الأخطاء | tabs السبب/المهارة/المستحق للمراجعة، «ابدأ مراجعة»، «إزالة حفظ» دون حذف الخطأ | review/library/practice، سؤال واحد بسببين، spaced policy G |
| ST-11 StudyPlanPage /plan | خطة الطالب | تحديد وقت/هدف معتمد، مهام اليوم/الأسبوع، «ابدأ»، «أجل»، «أعد التخطيط» ضمن العقد | G5 scheduler؛ لا خطة غير ممكنة؛ حفظ إكمال بدليل |
| ST-12 ReportsPage /reports | التقارير | فترة/مادة/هدف، coverage/mastery/readiness/نوع الدليل، trend و«تفاصيل المهارة»، next action | reporting من G، no false causal/official score |
| ST-13 AchievementsPage /achievements وProfilePage /profile | الحساب والشهادات | XP/AP/status/level/reason/reward store T بعد RW1–3، «استبدل» بعد preview، «هدية/إحالة» حسب RW5 | ledger server + Commerce، لا AP نقدية أو خصم مضمون |
| ST-14 PricingPlansPage /pricing و/memberships، CartPage /cart، CheckoutPage /checkout | الشراء | توضيح ما يفتح، تحقق الخصم، «أرسل الطلب»، حالة دفع/retry/access بعد server | payment/entitlement؛ لا دفع حقيقي في QA |
| ST-15 NotificationInboxPage /notifications وQAPage /qa وMyRequestsPage /my-requests | الدعم والإشعارات | رابط مورد، حالة طلب/رد، read/unread/retry | scope وإعادة تحقق الاستحقاق عند الفتح |
| ST-16 BookSessionPage /book-session وLiveSessionsPage /live-sessions/:lessonId | الجلسات | موعد/توقيت/مخول/حالة «انضم» أو «تعذر» | scheduling/entitlement، لا حجز مزيف |
| ST-17 CertificatePage /certificate/:code و/verify/cert/:code | تحقق شهادة | تحقق صحة الكود ومصدر وتاريخ واستيفاء | server، أقل بيانات لازمة لا كشف بيانات طالب |

## 3. بنوك الأسئلة من عين الطالب — رسم الإتاحة

T داخل تبويب التدريب/الاختبارات/المحاكيات الحالي:
```text
[المادة: كمي ▼] [التدريبات | الاختبارات | المحاكيات]
التدريبات: [الكل] [الأكثر تكرارًا] [الأقسام الحمراء] [تجميعات 2026]
              ← تأتي الأسماء والألوان من catalog، لا hardcode
[اسم البنك] [عدد مؤهل أو سبب عدم الإتاحة عند سماح العقد]
[ابدأ تدريبًا] أو قائمة تقييمات منشورة مصنفة صراحة
```
- لا يظهر bank card إلا في context الذي فعله المدير وبحسب scope والاشتراك؛ لا يساوي ظهور label صلاحية قراءة أسئلته. no mixed subject/filter. تغيير الاسم/لون لا يغير ID. حالة فارغ أو مقفل أو provider failure واضحة.
- إذا بنك يتضمن سؤالًا في تقييم آخر لا يعرض ذلك التقييم تلقائيًا؛ رابطه المنشور مستقل. إذا الطالب اختار N أسئلة وعدد eligible أقل، يعرض الخادم سببًا ولا ينشئ اختبارًا ناقصًا.
- اختبار QB-09→ST-02/05/06/07 في حسابين معزولين: مدير يفعّل training فقط، يظهر في training لا mock/exam، يربط assessment published صراحة في المكان الصحيح، إلغاء لا يمس attempt سابق. لا استخدام أسماء البنوك المثال لتغيير المنتج الحي.

## 4. المعلم والمدرب والمشرف ومدير المدرسة وولي الأمر

E مسارات App.tsx:
- TeacherWorkspacePage `/school-teacher-dashboard`، ClassroomTeacherPage `/school-teacher-dashboard/classroom` و`/classroom/:sessionId/teacher`.
- PlatformTrainerDashboardPage `/trainer-dashboard` وaliases `/instructor-dashboard` و`/coach-dashboard`.
- SupervisorDashboardPage `/supervisor-dashboard` وSchoolInterventionsPage `/supervisor-dashboard/interventions`.
- SchoolDirectorDashboardPage `/school-director-dashboard` وalias `/school-director`، SchoolInterventionsPage `/school-director-dashboard/interventions`.
- ParentDashboardPage `/parent-dashboard`. لا لوحة بديلة لكل ميزة، أعد استخدام سياق الدور.

| ID/الدور | ترتيب الشاشة TARGET داخل القائمة الحالية | الأزرار/التصرف | الربط والممنوع |
|---|---|---|---|
| TE-01 المعلم | مدرسة/فصل/مادة → ملخص class evidence → قائمة الطالب | «تفاصيل طالب»، «أعد نشاطًا»، «أسند تقييمًا» | teacher-workspace/scope + G، لا بيانات مدرسة أخرى |
| TE-02 المعلم | إعداد وتحضير → أهداف/موارد/أنشطة → preview | «حفظ خطة»، «إنشاء ورقة عمل»، «إسناد» | T3 يستخدم bank/assessment/content، answer key staff only |
| TE-03 المعلم | التدخلات → سبب/مكلف/موعد/دليل | «ابدأ العلاج»، «سجل التنفيذ»، «أعد القياس» | G3 intervention، completion ليس mastery |
| TE-04 المعلم | تقارير → فلترة → معاينة → تصدير/شاهد | «PDF»، «Excel»، «إضافة شاهد» عند T1/T2 | Reporting authoritative scoped؛ لا قالب بنتائج وهمية |
| TR-01 المدرب | scope الحالي → مهام الإنتاج T → روابط الأصل | «فتح التكليف»، «حفظ مسودة»، «إرسال للمراجعة» | content_trainer_permissions/31؛ لا إدارة منصة كاملة |
| TR-02 المدرب | المحتوى المكلف ومراجعة الفرق | «استكمال التعديل»، «عرض سبب الإرجاع» | version/review، لا اعتماد ذاتي إن ممنوع |
| TR-03 المدرب | الجلسات/الحجوزات والمستحقات المصرح بها | «عرض الموعد»، «عرض حالة الاستحقاق» | عقد commerce منفصل؛ لا نسبة من الوكيل |
| SU-01 المشرف | scope مدرسة/فصل/مادة → مؤشرات/فجوات | «افتح التدخل»، «إسناد/اقتراح» ضمن التفويض | G3 + organizations، no global school data |
| SU-02 المشرف | متابعة المعلم والتدخلات والنتائج | «مراجعة الدليل»، «إعادة للمراجعة»، «تقرير» | لا إغلاق بلا دليل عند اشتراطه |
| SD-01 مدير المدرسة | اختيار مدرسة مخولة → عقد/خدمات/روستر | «إدارة فصل»، «تعيين معلم» بحسب delegated permissions | organizations/commerce، لا self-escalation |
| SD-02 مدير المدرسة | تقارير/عبء/تدخلات → plan | «معاينة الخطة»، «إسناد تدخل»، «تصدير» | G5 proposal مع مراجعة، لا قرار آلي لدرجات |
| PA-01 ولي الأمر | اختيار ابن مرتبط → ملخص هدف/تقدم | «عرض التقرير الأسبوعي»، «متابعة إجراء» إذا مخول | parents/authority/weekly-report؛ لا بيانات طفل آخر |
| PA-02 ولي الأمر | إشعار أو موافقة مصرح بها | «عرض»، «إجراء المتابعة» وفق العقد | لا صلاحية إضافية لمجرد علاقة parent؛ لا cash reward للقاصر من زر |

عند فقد صلاحية/تغيير scope امسح بيانات الشاشة السابقة قبل التحميل، اعرض السبب، لا cache cross-tenant. كل زر موجود قد يتطلب تغيير عقد فقط بعد جرد؛ لا ادعاء هذه التبويبات منفذة. معيار القبول: مدرستان، مدرس متعدد السياق، مدرب مادة A، مراجع B مخول أو غير مخول، طالب وولي مرتبطان، اختبار direct URL لكل role، انتقال أثر إجراء من الإدارة إلى المستفيد.

## 5. الفصل الذكي — ثلاث شاشات على جلسة واحدة

```text
المعلم: [اختيار فصل] [جدولة/بدء] [QR/PIN] [حضور]
        [اختيار سؤال/دفعة] [نشر] [مؤقت] [إظهار التجميع] [كشف الحل]
        [سبورة] [استطلاع] [رفع اليد] [علاج] [إنهاء + تقرير]
الطالب: [انضمام] [انتظار] [السؤال الحالي] [إجابة/حفظ] [إعادة اتصال]
        [استطلاع/يد] [نتيجة عند الإذن] [عودة]
العرض:  [رمز الانضمام] [السؤال المنشور] [تجميع مسموح] [حل بعد reveal]
```
E: routes للمعلم والطالب وprojector، OpenAPI للجلسة/stream/attendance/current/answers/whiteboard/polls/hand-raise/remedial/xapi. #349 أساس قائم. لا WebSocket أو classroom engine ثان. تحقق من route الحالي عند تنفيذ كل action. Teacher controls لا ترسل إلى الطالب private solution قبل reveal، وprojector لا يعرض بيانات روستر حساسة. test disconnect/reconnect/retry/parallel classes/expired PIN، حفظ report، لا احتساب كل click كدليل إتقان. لا إعادة تنفيذ #349 دون خلل مثبت.

## 6. الزائر والمصادقة والهوية

E: PublicLandingPage `/` و`/login` و`/signup`، AuthModal، ForgotPasswordPage، ResetPasswordPage، VerifyEmailPage، StaticInfoPage وPricingPlansPage وSchoolsPitchPage. احتفظ بالهوية والهيدر والـSEO الحالي. T: CTA واضح للمسار/الباقة/التسجيل، failure/locked/retry، redirect للدور الصحيح وreturn context إن مسموح، logout/revoke. إعدادات homepage/fonts/ads من المراكز القائمة لا hardcode. لا تغيير الشروط القانونية أو لغة الهوية بلا اعتماد. 
**قبول:** زائر معزول يرى إعلانًا منشورًا فقط، حساب صناعي يسجل/يتحقق/login/logout/reset بتكامل auth حقيقي وحد خارجي email test، token reuse/expired وrole denial، noindex للخاص وcanonical للعام، direct links/Arabic404. لا دخول إنتاج غير مصرح.

## 7. قواعد تصميم التفاعل والاعتماد البصري

اعتمد الواجهات الموجودة مرجعًا بصريًا لا رسمًا جديدًا. لكل شاشة فعلية سجّل screenshot قبل/بعد عند 390/820/1440، CSS token/font الفعلي، ترتيب القراءة RTL، focus order وأسماء الحقول، pointer/touch وkeyboard، عدم إخفاء إجراء مهم. لا نعيد تصميم كامل بسبب ميزة. اختبر long Arabic labels، شاشة empty/loading/403/error، pending/save/retry/reload. دليل screenshot وحده لا يثبت الحفظ؛ اربط بالرحلة في 34 و29. مطلوب اختبار الأفعال المتأثرة وليس كل صفحة في كل commit؛ التوسع تدريجي عبر سجل الفجوات.
