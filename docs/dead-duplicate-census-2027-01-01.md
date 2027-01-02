# جرد الكود الميت والمكرر — مدخل خطة فقط (2027-01-01)

> حالة الوثيقة: جرد قراءة فقط على فرع `samar/root-batch1-2027-01-01` رأس `276475c`.
> لا حذف ولا تعديل كود ولا commit في هذه الدفعة. كل «حذف مقترح» أدناه دفعة مستقبلية
> صغيرة قابلة للرجوع، تنفذ فقط بعد بوابات الإثبات واختبار القبول المذكورين لها.
> لم تُلمس ملفات المتخصصين الآخرين (`internal/media`، عقد السؤال، اختبارات التسريب،
> خريطة الغربلة)؛ ما يمسها مذكور للتنسيق فقط لا للتنفيذ من هذه الخطة.

## 1) النطاق والمنهج والأدلة

الحجم المفحوص: Go ‏1319 ملفًا (766 غير اختبار، 115236 سطرًا؛ 553 اختبارًا، 89849 سطرًا)،
وواجهة `apps/web/src` ‏1052 ملف TS/TSX (130438 سطرًا غير اختبار؛ 145 ملف اختبار).
إضافة إلى المسارات وOpenAPI والإعدادات والسكربتات والأصول العامة والتبعيات.

أدلة عدم الاستخدام المستخدمة (يُشار إليها برموزها في الجداول):

- **E1 مرجع رمزي صفري:** عدّ كل ظهور للاسم كرمز كامل في كود Go+TS كله؛ المرشح القوي
  ظهوره = 1 (التعريف فقط). الأمر المكافئ:
  `grep -rnw --include='*.go' --include='*.ts' --include='*.tsx' '<NAME>' cmd internal apps/web/src`
- **E2 نطاق الحزمة (Go غير المصدّر):** عدّ الرمز داخل مجلد الحزمة نفسه شاملًا اختباراته؛
  الظهور = 1 يعني ميتًا في حزمته حتى لو وُجد الاسم نفسه في حزمة أخرى.
- **E3 رسم الاستيراد (واجهة):** حلّ كل `import`/`export … from`/`import()` النسبي
  (بما فيه الصيغة المضغوطة `import{x}from'…'`) وبناء مجموعة الملفات المستوردة؛
  الملف غير المستورد من أي ملف (إنتاج أو اختبار) مرشح، بعد استبعاد `main.tsx`.
- **E4 تسجيل المسار مقابل العميل:** استخراج تركيبات الإنتاج من
  `internal/platform/httpserver/server.go` (40 تركيبًا) وتسجيلات chi في Go غير الاختبار
  (513 تسجيلًا)، ومقارنتها بحرفيات `/api/…` في واجهة غير الاختبار
  (253 حرفية مميزة، 467 ظهورًا) وبمسارات `api/openapi/openapi.yaml` (427 مسارًا).
- **E5 بصمة الجسم:** تجزئة جسم الدالة بعد حذف التعليقات والمسافات (Go، ≥8 أسطر)؛
  ونوافذ 12 سطرًا متطابقة في الواجهة. التطابق الحرفي دليل تكرار لا دليل موت.
- **E6 بحث الاسم في كل المستودع:** الاسم/الملف في الإعدادات وCI وMakefile وpackage.json
  والوثائق، لتمييز «يقرأه اختبار حارس كنص» من «مستعمل فعلًا».

حدود المنهج (مهمة): تحليل ساكن فقط، لم يُبنَ المشروع ولم تُشغَّل اختبارات في هذا الجرد.
غياب مرجع وحده **ليس** إثباتًا للمسارات العامة والعقود الخارجية وقيم قاعدة البيانات
والأسماء التي تُستدعى بالانعكاس أو التسجيل الديناميكي أو من عميل خارج المستودع؛
هذه كلها في تصنيف «يحتاج إثباتًا إضافيًا» أو «لا يحذف» مهما بدت خالية.

## 2) ملخص الأعداد والتصنيفات

| التصنيف | العدد | أبرز ما فيه |
|---|---|---|
| **آمن للحذف بدفعة صغيرة** (بعد اختبار قبول الدفعة) | 12 ملف واجهة غير مستورد (2306 أسطر) + 15 رمز Go ميت + 4 رموز واجهة داخلية + ~12 تصدير واجهة صفري المرجع في ملفات حية + 14 صورة JPG (8,785,418 بايت) | صفحتا تسعير متقاعدتان صراحة، لوحات تقارير بلا مستهلك، `validateTeacherScopeTx` مرتين |
| **يحتاج إثباتًا إضافيًا** | 7 مسارات بلا مقطع عميل ويب + تركيب quizzes المزدوج + 70 رمز Go لا يرجع إليه إلا اختبار + 12 قيمة ثابت حالة + sqlc/db + أداة goal-coverage + ~14 سكربت بلا مرجع CI + 51 إدخال فروع في vercel.json + مجموعات تكرار منطق (17 نسخة مصادقة وغيرها) | عقود خارجية محتملة، توحيد لا حذف أعمى |
| **لا يحذف** | مسار school-access «القديم» (عميل حي)، worker غير المنشور، formula-worker التجريبي، 226 هجرة، fixtures المرجعية المولدة، متغيرات البيئة، التبعيات، واجهات ports | أسماء مضللة لكنها حية أو مقصودة |

تنبيه أرقام مضللة: 235 رمز Go مصدّرًا لا يظهر خارج ملف تعريفه و309 تصديرات واجهة
لا تظهر في ملف آخر — أغلبيتها الساحقة **حية داخل ملفها** (واجهات ports مركبة في
`ports.go`، أنواع Props). لا تُعامل كميتة؛ الميت فعلًا هو ما ظهوره الكلي = 1 (E1).
لا ملفات كود متطابقة البصمة كاملة، ولا TODO/FIXME/@deprecated في كود الإنتاج.

## 3) آمن للحذف بدفعة صغيرة

### 3.1 ملفات واجهة غير مستوردة إطلاقًا (E3 + E6)

14 ملفًا غير مستورد من أي ملف إنتاج أو اختبار؛ اثنان منها مقصودان لاختبار يقرأهما
كنص/وحدة (`learning/pages/learning-route.ts` يقرأه `scripts/parity/header-category-route.test.mjs`،
و`taxonomy/components/packageScope.ts` يقرأه اختباره و`admin-skills-separation.test.mjs`)
فهما **لا يحذفان**. الباقي 12:

| الموضع | أسطر | الدليل | خطر الحذف |
|---|---:|---|---|
| `features/commerce/pages/PricingPlansPage.tsx` | 475 | E3؛ و`App.tsx:361-363` يصرح: صفحة التسعير القديمة متقاعدة و`/pricing` تحويل | منخفض؛ تأكد ألا رابط خارجي يعتمد المكوّن (المسار نفسه باقٍ كتحويل) |
| `features/public/header/commerce/PricingPage.tsx` | 151 | E3؛ نسخة ثانية من نفس الصفحة المتقاعدة | منخفض، كسابقه |
| `features/assessment/components/AiExamGeneratorModal.tsx` | 482 | E3؛ ذكره الوحيد اختبار حارس رفع كنص مسار في `shared/upload/unifiedUploadGuard.test.ts:49` | متوسط: حذف الملف يستلزم تحديث قائمة الحارس في نفس الدفعة؛ والـhook `useAiExamGenerator.ts` يصبح بعده مرشحًا متسلسلًا |
| `features/learning/components/ReferralAmbassadorCard.tsx` | 117 | E3؛ ذكر في وثائق/اكتشاف قديم فقط | منخفض |
| `features/learning/components/SmartLearningPathWidget.tsx` | 168 | E3؛ ذكر في وثائق خطط فقط | منخفض |
| `features/organizations/components/ClassReportPanel.tsx` | 208 | E3؛ ذكر في لقطات اكتشاف قديمة فقط | منخفض |
| `features/organizations/components/ClassSkillsMapPanel.tsx` | 199 | E3؛ كسابقه | منخفض |
| `features/reporting/student/StudentMasteryGoalsPanel.tsx` | 147 | E3؛ `ReportsPage` لا يستورده | منخفض؛ انظر التتابع أسفله |
| `features/reporting/student/StudentSmartRemediationPanel.tsx` | 86 | E3 | منخفض |
| `features/reporting/student/StudentWeeklyPlanPanel.tsx` | 129 | E3 | منخفض |
| `features/taxonomy/pages/TaxonomyDisplayEditor.tsx` | 142 | E3؛ لا مسار ولا مستورد | منخفض |
| `features/support/ChatWidget.tsx` | 2 | E3؛ مجرد إعادة تصدير، و`App.tsx:36` يستورد الأصل من `features/ai/components/ChatWidget` مباشرة | منخفض جدًا |

تتابع (cascade) يجب أن تلتقطه إعادة E3 بعد كل دفعة: حذف لوحات الطالب الثلاث يجعل
أغلب `reporting/student/studentReportDomain.ts` ‏(185 سطرًا) ميتًا — الحي منه فقط
`displayText` الذي يستعمله `StudentSelectedSkillPanel` الحي — وعدة أنواع في
`studentReportTypes.ts`. لا يحذف الملفان كاملين؛ يُقلَّم الميت فقط.

### 3.2 رموز Go ميتة (E1/E2)

ظهور كلي = 1 في المستودع كله، ولا واجهة تعرّف الاسم (وإلا لظهر فيها)، ولا تسجيل
ديناميكي ظاهر. الخطر العام: انعكاس/عميل خارجي غير مرئي — منخفض لأنها داخلية
(`internal/`) غير منشورة كعقد، لكن يبقى اختبار القبول شرطًا.

| الموضع | الرمز | ملاحظة |
|---|---|---|
| `internal/content/repository/postgres/helpers.go:142` | `validateTeacherScopeTx` (غير مصدّرة، E2) | نسخة مطابقة تقريبًا للتي تحتها؛ و`.golangci.yml` يستثنيها صراحة كـ unused قديم — حذفها يلغي الاستثناء |
| `internal/questionbank/repository/postgres/store.go:592` | `validateTeacherScopeTx` (E2) | نفس الجسم، فرق `ErrConflict` فقط |
| `internal/ai/domain/provider.go:79` و`:132` | `ProviderAttempt`، `ProviderAttemptCredential` | نوعان بلا أي استعمال |
| `internal/commerce/transport/http/handler.go:38` | `NewWithCheckout` | منشئ بديل لا يستعمله `cmd/api` (يستعمل `NewWithAccess`) |
| `internal/communication/application/inbox.go:18` | `PreferencesForUser` | طريقة خدمة بلا مستدعٍ ولا واجهة |
| `internal/identity/repository/postgres/notification_audience.go:103` | `ResolveNotificationAudience` | طريقة مستودع بلا مستدعٍ |
| `internal/learning/application/study_plan.go:274` | `ParseStudyPlanTime` | دالة خالصة بلا مستدعٍ |
| `internal/operations/repository/postgres/read.go:22` | `NewReadRepository` | منشئ بلا مستدعٍ (المستعمل مسار آخر) |
| `internal/organizations/application/school_contract.go:137` | `ContractAllowsModule` | بلا مستدعٍ؛ تحقق قبل الحذف أن قرار الوحدة لا يُعاد حسابه في مكان آخر بصمت |
| `internal/organizations/application/school_inquiry.go:71,79,87` | `GetInquiryByID`، `GetInquiryByRef`، `ListInquiries` | ثلاث طرق قراءة بلا مستدعٍ ولا مسار؛ إن كانت واجهة إدارية مخططة فهذا قرار منتج لا حذف — تُحذف فقط بتأكيد عدم التخطيط |
| `internal/reporting/repository/postgres/admin_user_directory.go:70` | `AdminUserByID` | بلا مستدعٍ |
| `internal/rewards/domain/rewards.go:76` | `ValidEntryType` | مدقق بلا مستدعٍ؛ تحقق أن التحقق يتم فعلًا في مسار الكتابة قبل حذف المدقق |
| `internal/content/repository/postgres/delete.go:15` | `ErrContentNotFound` | اسم مستعار لـ `content.ErrNotFound` بلا استعمال |

### 3.3 رموز واجهة ميتة داخل ملفات حية

غير مصدّرة ولا ظهور ثانٍ في ملفها (E1 داخل الملف):
`presentation/AnnouncementAdsAdminPage.tsx:28 imageFitLabels`،
`public/header/pages/LegacyCategoryPage.tsx:34 pathAliases`،
`questionbank/components/QuestionDisplaySettingsSection.tsx:6-7 RichFocus/RichPaste`
(الأخير يمس منطقة عقد السؤال — تنسيق مع مالكها).

تصديرات ظهورها الكلي = 1 في ملفات حية (حذف التصدير والجسم معًا):
`components/ui/Skeleton.tsx:25 SkeletonBanner`،
`auth/pages/usersAdminConstants.ts:29 roleLabels` (خريطة أدوار كاملة بلا مستهلك —
تحقق ألا نسخة ثانية حية تختلف عنها قبل الحذف)،
`classroom/api/classroom-types.ts:112 WhiteboardSnapshot`،
`organizations/utils/importRowParsing.ts:198 parseRelationRows` و`:252 getDuplicateImportEmailsError`،
`presentation/StudentExperienceSettings.tsx:5 defaultPathStudentExperience`،
`taxonomy/components/pathDisplayPresentation.tsx:68 renderPlatformIcon`.
وما يمس مالكين آخرين يُنسَّق لا يُنفَّذ من هنا:
`assessment/questionPresentation.ts:7,11` و`shared/upload/unifiedUpload.ts:84 UploadPolicyId`.
بقية التصديرات صفرية المرجع (31 إجمالًا) تقع داخل ملفات 3.1 الميتة وتزول معها.

### 3.4 أصول عامة ميتة

14 صورة JPG في `apps/web/public/images/` مجموعها 8,785,418 بايت
(`ai-smart-tutor`، `classroom-arena`، `daylight-*` ×6، `homepage-hero-boy-platform`،
`mock-exam-simulation`، `qudrat-champion`، `score-celebration`، `smart-learning-tablet`،
`tahsili-excellence`)، لكل منها توأم WebP مستعمل فعلًا في الكود، واسم الـJPG لا يظهر
في كود ولا HTML ولا بذور (E6). الخطر: رابط خارجي مباشر أو og:image محفوظ عند طرف
ثالث — لذلك دفعة مستقلة وحدها، وبوابتها فحص `index.html` وبيانات المشاركة قبل الحذف،
والرجوع إعادة الملفات من Git بلا أي أثر بيانات.

## 4) يحتاج إثباتًا إضافيًا

### 4.1 مسارات HTTP بلا عميل ويب ظاهر (E4)

من 513 تسجيلًا، 7 فقط ذيلها الثابت غائب عن واجهة الإنتاج. غياب العميل هنا **لا**
يثبت الموت؛ أغلبها عقود خارجية بطبيعتها:

| المسار | الموضع | لماذا قد يكون حيًا | الإثبات المطلوب قبل أي حذف |
|---|---|---|---|
| `POST /api/v1/commerce/webhooks/{provider}` | `commerce/transport/http/handler.go:89` | ويبهوك مزود دفع خارجي | تأكيد المزود/العقد؛ غالبًا **لا يحذف** |
| `GET /api/v1/auth/csrf-token` | `identity/transport/http/handler.go:111` | OpenAPI يصفه صراحة «Legacy alias of /api/v1/auth/csrf» | بحث سجلات وصول/عملاء قدامى؛ حذف alias قرار عقد |
| `POST /api/v1/auth/email/resend-verification` | `identity/transport/http/handler.go:117` | الواجهة تستعمل `/email/resend`؛ هذا اسم ثانٍ لنفس الفعل ظاهريًا | تأكيد أي الاسمين عقد منشور، ثم توحيد لا حذف صامت |
| `GET /api/v1/quizzes/learning-completion` و`POST /api/v1/quizzes/{id}/submit` | `assessment/transport/http/quizzes_handler.go:25-26` | مركّب مرتين: `/api/v1/quizzes` و`/api/quizzes` (`httpserver/server.go`) وبلا أي حرفية عميل ويب؛ موجود في اختبارات Go وOpenAPI | إثبات ألا عميل Legacy/خارجي؛ التركيب المزدوج أول مرشح للتقليص إن ثبت |
| `GET /api/v1/reports/results.csv` و`.xlsx` | `reporting/transport/http/handler.go:42-43` | تصدير قد يُطلب برابط مباشر | فحص واجهة التقارير وسجلات الوصول |
| `GET /api/school-access/director/schools/{schoolId}/overview-access` | `organizations/transport/http/legacy_handler.go:33` | جزء من سطح school-access الحي (انظر 5) | لا يعزل عن بقية السطح؛ قرار واحد للسطح كله |
| تركيب `/api/v1/search` | `httpserver/server.go` | **حي**: العميل يبنيه بقالب `` `${base}/api/v1/search` `` في `search-transport.ts:17` ففات الحرفيات | لا حذف — مثال على حد E4 |

عكس الاتجاه — عميل ويب ينادي مسارًا بلا تركيب (عيب لا كود ميت خادمي):
`content/api/content-course-client.ts:154,172` ينادي `/api/v1/foundation-topics/…`
بينما الخادم يركّب `/api/v1/foundation/topics/…` (`foundation.go:14-24`)؛
و`CourseView.tsx:105,161` و`MyCoursesTab.tsx:92` و`learner_summary.go:283` يبنون
`/api/v1/assets/{id}/raw` بلا تركيب مقابل. هذه إصلاحات عقد في خطة الإصلاح،
لا بنود حذف، وتُثبت برحلة حقيقية قبل لمسها. كذلك `/api/generate|show|tags` في
`factoryPackageDocuments.ts` نصوص داخل حزمة مصنع مولدة لا نداءات منصة.

### 4.2 رموز لا يرجع إليها إلا اختبار

70 رمز Go مصدّرًا مرجعها الوحيد اختبارات (E1 مقيدًا). ليست ميتة بالضرورة:
منها منشئات بديلة ومساعدات اختبار مشروعة. أمثلة للفرز: `cmd/seed` ‏`ValidateDatabaseURL`،
`ai/repository/postgres` ‏`ReserveChatBudget/FinishChatBudget` (اختبار تكامل فقط —
إن لم يكن لها مستدعٍ إنتاجي فهذا سؤال منتج: ميزانية محادثة غير موصولة؟).
البوابة: لكل رمز، إما مستدعٍ إنتاجي مخطط موثق، أو حذف الرمز واختباره معًا في دفعة
واحدة؛ ممنوع حذف اختبار وحده لإخفاء رمز ميت.

### 4.3 ثوابت حالة بلا استعمال رمزي

12 قيمة في كتل const ظهورها = 1: `AttemptAbandoned`، `SchoolSeatActive/Revoked`،
`EntitlementRevoked/Expired`، `EvidenceAssessment/Practice/SmartClassroom`،
`StatusOrphanCandidate` (يمس media — تنسيق)، `CampaignPaused/Ended`، `RuleArchived`.
قيمها نصوص قد تعيش في قاعدة البيانات أو JSON أو الواجهة كحرفيات؛ حذف الثابت آمن
برمجيًا لكنه يمحو مفردات عقد. البوابة: بحث القيمة النصية نفسها في الهجرات والواجهة
والبيانات، وقرار مالك النطاق أن الحالة ملغاة لا مخططة.

### 4.4 تكرار منطق (توحيد، لا حذف أعمى) — E5

13 مجموعة أجسام Go متطابقة حرفيًا (≥8 أسطر)، أهمها:

- مصادقة النقل: 17 نسخة في 5 مجموعات متطابقة (`authn` ×12 في ai/communication/
  learning/operations/parents/assessment، و`authenticate` ×5 في content/media/
  questionbank/organizations+legacy). هذا أكبر تكرار وأخطرها أمنيًا: إصلاح مصادقة
  يجب أن ينعكس في مكان واحد. التوحيد في `internal/platform` أو حزمة نقل مشتركة
  مع إبقاء واجهة `Authenticator` المحلية لكل نطاق إن لزم العزل.
- `decodeJSON` ×4 (content/questionbank متطابقتان، identity/media متطابقتان بصيغة أخرى)
  — صيغتان مختلفتان لحدود جسم الطلب تستحقان قرارًا واحدًا موثقًا.
- `validUUID` ×3 (assessment/content/questionbank)، `prepareTeacherListScope` ×2
  (content/questionbank — وتكرارها مع `validateTeacherScopeTx` الميتة يشير لنسخ
  منطق نطاق المعلم بين النطاقين)، `ValidWorkflowStatus` ×2، `clampLimit` ×2،
  `validSHA256(Hex)` ×2، `hasRole/reportHasRole` ×3.
- أنواع مكررة الاسم والشكل: `BulkDeleteResult/BulkDeleteBlocked` في 4 نطاقات
  (assessment/content/questionbank/taxonomy)؛ و`Authenticator` معرّفة في 16 ملف نقل،
  و`Repository` في 31 و`Service` في 19 — الأخيرة تسمية نطاق مشروعة لا تكرار،
  أما BulkDelete فعقد HTTP واحد يستحق نوعًا مشتركًا أو توثيق اختلاف مقصود.
- واجهة: 401 نافذة 12 سطرًا متطابقة بين ملفات؛ أغلبها أنواع Props/State مكررة بين
  مكوّن وhook مستخرج منه (LessonEditor ‏65 نافذة، CourseLearning ‏44، CourseEditor ‏36…)
  — ليست منطقًا ميتًا بل عقدًا داخليًا مزدوج التعريف؛ التوحيد بتعريف النوع في الـhook
  واستيراده في المكوّن. ودوال مكررة فعلًا: `sanitizeArabicText` نسختان
  (`presentation/homepageSanitizer.ts:47` و`public/header/pages/sanitizeArabicText.ts:45`
  بجسمين شبه متطابقين)، `normalizeApiPath` نسختان (`learning/api/apiPath.ts:8` و
  `shared/api/http.ts:27`)، `toAsciiDigits` نسختان، `scoreTone` نسختان.
- بين الواجهة والخادم: مفردات حالة/أدوار حرفية مشتركة بكثافة (`approved`، `archived`،
  `pending_review`، `school_admin`…) بلا مصدر واحد مولّد من OpenAPI؛ أي انحراف صامت
  ممكن. الحل توليد أنواع/ثوابت من العقد، وهو مشروع توحيد لا دفعة حذف.

### 4.5 إعدادات وأدوات وسكربتات

- **sqlc + `db/queries`:** ‏`sqlc.yaml` يولّد إلى `internal/platform/database/dbgen`
  غير الموجود، ولا كود يستورد dbgen؛ CI يشغّل `sqlc compile` فقط، والمخطط مقيد
  بأول 8 هجرات من 226. إما تبنٍّ حقيقي أو إزالة (sqlc.yaml + db/ + خطوة CI) —
  قرار مالك، لأن إزالتها تلغي بوابة تحقق قائمة ولو شكلية.
- **`cmd/goal-coverage`** (121 سطرًا + README): أداة محلية موثقة، بلا مرجع
  Makefile/CI/Render، ومرتبطة بعلم `GOAL_COVERAGE_SHADOW_ENABLED`. إبقاء أو أرشفة
  بقرار مالك التجربة؛ لا تحذف كميتة وهي موثقة كتجريبية.
- **سكربتات بلا مرجع CI/Makefile/package** (E6؛ قد تُشغَّل يدويًا): 
  `scripts/engineering/measure-formula-worker.py`، `domain-graph.mjs`،
  `docs-governance.mjs` (اختباره في CI وهو نفسه لا)، `scripts/mcp/qf10-readonly-smoke.mjs`،
  `scripts/parity/verify-multi-role-workspaces.mjs` و`verify-vertical-slice.mjs`،
  `scripts/performance/qf8-import-benchmark.mjs`، `scripts/question_media_r2_apply.py`
  (يمس media — تنسيق)، `apps/web/scripts/audit-rtl-math.mjs` و`subset-math-font.py`
  (الأخير موثق في README الخط فهو حي يدويًا). البوابة: سؤال مالك كل سكربت + بحث
  الوثائق، ثم أرشفة لا حذف فوري.
- **`apps/web/vercel.json`:** ‏51 إدخال `deploymentEnabled: false` لفروع قديمة.
  غالبًا ميتة لكن إثبات زوال الفروع يحتاج فحص GitHub؛ أثرها تجميلي، أولوية أخيرة.
- **أعلام:** لا علم ميت مثبت. `GOAL_COVERAGE_SHADOW_ENABLED` و
  `INTELLIGENCE_SYNTHETIC_PREVIEW` و`FORMULA_APPROVAL_WORKER_PATH` مقروءة ومقصودة
  كتجريبية/مغلقة؛ ومتغيرات `.env.example` كلها مقروءة في الكود (E6)، وبعض مفاتيح
  الكود غير موثقة في القالب (`AI_QUESTION_ASSISTANT_MAX_OUTPUT_TOKENS`،
  `R2_ENDPOINT`، `R2_PRIVATE_BUCKET`) — فجوة توثيق لا موت.
- **اختبارات يتيمة:** لا مجلد Go اختباره بلا كود إلا `internal/questionbank`
  (حارس عقد مقصود، منطقة مالك آخر). 178 من 553 اختبار Go مقيدة ببيئة/`testing.Short`
  و287 ظهور `Skip` في 220 ملفًا — أغلبها تكامل/حي مقصود؛ الخطر الحقيقي اختبار
  يتخطى دائمًا في CI فيبدو أخضر، ويحتاج جرد تشغيل فعلي لا حذفًا من هذا الجرد.
  استيرادات غير محلولة (52) كلها في fixtures مرجعية تولّدها سكربتات parity
  (`tests/reference/generated/…`) أو نصوص داخل bundle مصنع — ليست يتيمة.

## 5) لا يحذف (ولو بدا ميتًا)

- **سطح `/api/school-access` «الLegacy»** (27 مسارًا): عميله حي في
  `organizations-client.ts` (director overview/academic/students/classes/teachers)
  وموثق في OpenAPI. الاسم تاريخي؛ أي تقاعد له مشروع هجرة عقد كامل.
- **`cmd/worker`:** مرجعه Makefile فقط وغير موجود في `render.yaml` — غير منشور
  لا ميت؛ حذفه يلغي إشعارات/تقارير ولي الأمر المجدولة. قرار نشر لا حذف.
- **`cmd/formula-worker`:** يُبنى في Render ولا يُشغَّل إلا بمسار صريح؛ تجريبي مقصود.
- **الهجرات (226):** لا تحذف ولا تُعدَّل بأثر رجعي مهما بدت مستبدلة.
- **التبعيات:** كل مباشرات Go مستوردة؛ وتبعيات الواجهة كلها مستعملة
  (`@fontsource/noto-sans-math` مصدر توليد خط موثق، `@types/katex` أنواع،
  tailwind/postcss/autoprefixer في الإعداد). ملاحظة صغيرة: الأوليان في
  `dependencies` لا `devDependencies` — نقل اختياري منخفض القيمة.
- **واجهات ports والأنواع داخل ملفها** (235+309 في §2) و**قيم الحالة** (§4.3)
  و**مسارات الويبهوك/التصدير** (§4.1) حتى يثبت العكس بالبوابات المذكورة.

## 6) دفعات حذف/توحيد مقترحة (صغيرة، قابلة للرجوع)

قاعدة كل دفعة: commit واحد صغير، لا هجرة ولا بيانات، الرجوع = revert للدفعة وحدها.
لا تُدمج دفعتان في مراجعة واحدة، وتُعاد أداة الجرد (E1/E3) بعد كل دفعة لالتقاط التتابع.

| # | الدفعة | اختبار القبول قبل الدمج |
|---|---|---|
| D1 | صفحتا التسعير المتقاعدتان + `support/ChatWidget.tsx` الشيم (~628 سطرًا) | `npm run typecheck && npm run build` في apps/web؛ زيارة `/pricing` و`/memberships` تصل للتحويل الحالي؛ بحث E3 صفر مستورد |
| D2 | لوحات طالب التقارير الثلاث + تقليم ميت `studentReportDomain/Types` | typecheck/build؛ رحلة تقارير طالب حقيقية تظهر كما قبل (اللوحة الحية SelectedSkill باقية) |
| D3 | بقية ملفات 3.1 على دفعتين (تعلم/منظمات، ثم AiExamGeneratorModal مع تحديث قائمة حارس الرفع وفرز hook المتسلسل) | typecheck/build + اختبارات الواجهة المتأثرة (`npm test`)؛ اختبار الحارس أخضر بقائمته المحدثة |
| D4 | رموز Go الميتة 3.2 على دفعتين (غير المصدّرة + إلغاء استثناء `.golangci.yml`، ثم المصدّرة) — عدا ثلاثي school_inquiry حتى تأكيد عدم التخطيط | `go vet ./...` واختبارات الحزم المتأثرة؛ `golangci-lint` بلا استثناء validateTeacherScopeTx؛ بحث E1 صفر |
| D5 | رموز واجهة 3.3 (بلا ما يمس مالكين آخرين) | typecheck/build + `npm test`؛ لا تغير بصري في الشاشات المالكة |
| D6 | صور JPG الأربعة عشر وحدها | فحص og:image و`index.html` قبل؛ build وفحص الصفحة الرئيسية بصريًا (WebP يظهر)؛ حجم النشر ينقص ~8.8MB |
| D7 | توحيد مصادقة النقل و`decodeJSON` في حزمة مشتركة (نطاقان أولًا كنموذج، ثم الباقي دفعات) | اختبارات نقل كل نطاق + رحلة دخول/رفض حقيقية لكل دور متأثر؛ لا تغير في رموز الحالة أو رسائل الخطأ |
| D8 | توحيد دوال واجهة مكررة (`sanitizeArabicText`، `normalizeApiPath`، `toAsciiDigits`) وأنواع مكوّن/hook الأعلى تكرارًا | اختبارات الوحدات القائمة للطرفين + typecheck؛ سلوك حرفي واحد موثق قبل التوحيد إن اختلفت النسختان |

بنود §4 لا تدخل دفعات حذف إلا بعد بوابة إثباتها المكتوبة بجانبها وتحويلها لبند
مصنف «آمن» بتوقيع مالك النطاق؛ وبنود §5 خارج الخطة.

## 7) بوابات إثبات عدم الاستخدام (قائمة فحص لكل مرشح مستقبلي)

1. E1/E2/E3 صفر مرجع على رأس الدفعة نفسه لا رأس قديم، شاملًا الاختبارات والسكربتات.
2. بحث الاسم كنص (E6): اختبارات حراس تقرأ الملفات، قوائم سماح، وثائق تشغيل، CI.
3. تسجيل ديناميكي/انعكاس: `init()`، خرائط معالجات، واجهات تُرضى ضمنيًا، JSON tags.
4. عقد خارجي: OpenAPI، ويبهوك، عميل Legacy، رابط مباشر، og:image — غياب عميل
   الويب لا يكفي وحده أبدًا.
5. قاعدة بيانات: قيمة نصية في هجرة/بيانات/JSON محفوظ قبل حذف ثابت أو نوع.
6. توليد: ملف مولّد أو مصدر توليد (fixtures parity، خطوط، bundle مصنع) لا يحذف
   منفردًا عن مولّده.
7. تتابع: إعادة الجرد بعد الحذف؛ ما أصبح ميتًا بسببه دفعة لاحقة لا توسع صامت.
8. رجوع: دفعة واحدة = revert واحد بلا بيانات؛ إن احتاج الحذف هجرة أو علمًا
   فهو ليس حذف كود ميت بل مشروع تغيير.
