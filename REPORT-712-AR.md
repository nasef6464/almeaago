### تقرير التحقق الموحّد | مصنع الأسئلة وبنك الأسئلة ومركز المراجعة (لوحة #712 — قائمة #8256045221)

**تأكيد النطاق والحالة:** فحص محلي معزول بالكامل **بلا دمج، وبلا نشر، وبلا تعديل فروع الآخرين، وبلا اختبار على الموقع الحي، وبلا بيانات حقيقية أو أسرار**. الشجرة المحلية نظيفة بلا تعديلات على كود المنتج (اقتصرت الجولة على الإثبات، لأن الفجوات المؤكدة تندرج ضمن إصلاحات مستقلة في فروع #726/#728/الموجات التالية خارج قاعدة "لا تعدّل فروع غيرك" و"لا دمج").

---

#### 1) النسخ والتداخلات وحدود البيئة
| البند | القيمة الدقيقة |
| --- | --- |
| أساس `origin/main` | `dbb2ca38666ecdf82cf0fd626b7d66048e6354e7` (بعد #721) |
| رأس `#726` (`integration/bank-six-20261230`) | `62ceef3be25af9c0d2d3efc8c08ea9bfb648777f` (**32 ملفًا**) |
| رأس `#728` (`fix/qf-parity-1231`) | `9cbffcd2d1d9d4a8cddda1d1fb304fb75c6c40ad` (**53 ملفًا**) |
| رأس `#731` (`fix/qf-wave1-p0-solid`) | `30c146c726850910019ea83e733f576ce8f43ed6` (**27 ملفًا**) |
| شجرة التركيب المحلية (`test/qf-combo-726-728-731-local`) | `d4e9d4588f393afa20cfbddc1c9baa8af8be5ce4` |
| **التداخل الملفاتي** | `#726 ∩ #728`: **3 ملفات فقط** (`factoryContract.ts`, `writtenQuestionUpdates.ts`, `writtenQuestionUpdates.test.ts`) — دُمجت تلقائيًا عبر `ort` بلا تعارض نصي. `#726 ∩ #731`: **0**. `#728 ∩ #731`: **0**. |
| **تحقق التداخل الدلالي (`factoryContract.ts:120-122`)** | يعمل الاثنان معًا: حدود `#728` (`writtenOptionLimits.{min,max,bytes}`) + فحص `#726` لتكرار الاختيارات المشذّبة (`new Set(options.map(o => o.trim())).size !== options.length`). |
| **خارج التجربة (بالإفصاح)** | `#727`, `#729`, `#730`, `#732`, `#733` لم تُدمج في شجرة التركيب. |
| **إفصاح بيئة Windows** | 1) استُخدم إعداد Vite اختباري خارجي `vite-case-shim-combo.config.mjs` يحل `./ClassroomProfessionalEvidence` → `.tsx` لأن `#730` خارج التركيب. 2) مسار `node_modules` عبر NTFS junction سبب `403` لـ`pdf.worker.min.mjs` عند التشغيل الأول وأُضيف `server.fs.allow` في الإعداد التجريبي (النتيجة أدناه: `**1/1 PASS (`1.2m`؛ إجمالي `question-bank-admin` = `93/93` وإجمالي الـ5 ملفات = `123/123 PASS`)**`). 3) `FORMULA_APPROVAL_WORKER_PATH` غير مضبوط على Windows لأن `cmd/formula-worker` (`limitWorker()`) يتطلب `setrlimit` الخاص بـLinux (اختُبر تقييم `goja` منفصلًا). 4) `psql.exe -c` على Windows يمرر نصوصًا عربية بترميز ANSI، لذا ظهرت تسميات التصنيف المُدرجة مباشرة بـSQL على هيئة `?????` (بينما النص القادم عبر HTTP JSON عربي سليم 100%). |

---

#### 2) فصل نتائج المحاكاة (Mocked) عن الحزمة الفعلية (Real Stack)
- **اختبارات الوحدات للويب (49 ملف اختبار):** `293/293 PASS` (`0 fail, 0 skipped`, `22.2s`).
- **اختبارات Go للوحدات:** `questionbank/application`, `questionbank/domain`, `media/application`, `ai/application`, `learning/application` — **PASS**؛ `questionbank/validation/formula` (`TestAdapterFailClosed` + `TestExplanationFieldMatchesQuestionBank30KBAllowance`) — **PASS منفردًا (`2.063s`)** (فشل مرة واحدة سابقًا عند تشغيله متزامنًا مع 49 ملف Node بسبب مهلة إطلاق العملية الفرعية `100ms/500ms`).
- **Playwright (محاكاة — 5 ملفات على `d4e9d458`):**
  - `ai-question-assistant.spec.ts`: **2/2 PASS**
  - `drawing-labels.spec.ts`: **3/3 PASS**
  - `learning-review-media.spec.ts`: **18/18 PASS**
  - `rtl-arabic-math.spec.ts`: **7/7 PASS**
  - `question-bank-admin.spec.ts`: **92/93 PASS** (الفشل الوحيد كان حظر Vite `403` على `pdf.worker.min.mjs` بسبب NTFS junction) ← إعادة التشغيل بعد `server.fs.allow`: `**1/1 PASS (`1.2m`؛ إجمالي `question-bank-admin` = `93/93` وإجمالي الـ5 ملفات = `123/123 PASS`)**`.
- **الحزمة الفعلية (Real Stack):** PostgreSQL 18.6 معزول (منفذ `55441`؛ لم تُمس العملية السابقة `55755` PID `20524`) + Redis (`16231`) + بديل R2 محلي بحاويتين منفصلتين `almeaa-public`/`almeaa-private` (`19231`) + خادم Go مبني من `d4e9d458` (`18231`) + Vite (`14231`) + Chromium. التقرير الآلي الكامل: `C:\almeaago\audit-reports\qf-combo-evidence-2026-12-31\combo-real-stack-report.json` + 14 لقطة شاشة (`1440×900` و`390×844`).

---

#### 3) جدول التغطية (بنود 1–6 من #8256045221)

| البند والخاصية | الشاشة والدور | مسار المكوّن المشترك وقاعدة الخادم | خطوات الإعادة | المتوقع / الفعلي | الحالة | الدليل المنقّح |
| --- | --- | --- | --- | --- | --- | --- |
| **1أ.** إنشاء مؤلف مقيّد بالنطاق وحظر خارج النطاق | API / معلم (`author@combo.test` مقيّد بـ`QDR`) | `internal/questionbank/application/create.go` + `content_trainer_path_scopes` | `POST /api/v1/questions` داخل `QDR/QNT` ثم داخل `TAH/MATH` | المتوقع: `201` / `403`. الفعلي: `201` / `403` | **نجح** | `combo-real-stack-report.json`: `teacher_out_of_scope_blocked`, `workflow_self_approve_stale_and_independent_approve` |
| **1ب.** إرسال للمراجعة، حظر الاعتماد الذاتي، رفض نسخة متقادمة، اعتماد مدير مستقل، حفظ سجل الإصدارات | API / معلم ثم مدير | `internal/questionbank/application/workflow.go` + `POST /{id}/versions` | `PATCH /workflow` (`pending_review` ← محاولة `approved` كمعلم ← `expectedCurrentVersion:99` كمدير ← `1` كمدير) ثم `POST /versions` | المتوقع: `200 / 4xx / 409 / 200` وسجل إصدارين. الفعلي: `submit=200`, `selfApprove=409`, `staleApprove=409`, `realApprove=200`, `versionsInDb=2` | **نجح** | `combo-real-stack-report.json`: `workflow_*`, `append_version_preserves_history` |
| **1ج.** اعتماد سؤال رياضيات عبر HTTP على Windows | API / مدير | `workflow.go` → `cmd/formula-worker` | `PATCH /workflow` على `COMBO-AR-FIG-01` | على Windows يرجع `503` بالعربية (`تعذر فحص الصيغ الرياضية على الخادم؛ لم يُعتمد السؤال`) لأن `limitWorker()` خاص بـLinux؛ `render.yaml:16-18` أيضًا لا يضبط `FORMULA_APPROVAL_WORKER_PATH` | **لم يُختبر** (حد بيئة Linux) | `combo-real-stack-report.json`: `math_approval_windows_env_check` |
| **1د.** لصق Word غني (`<mark>`, `<s>`, `<table>`, MathML `<mfrac>/<msqrt>`) | `QuestionAuthoringPanel` / مدير | `wordPasteNormalize.ts` (`extractRichTextFromWordHtml`) + `question_rich_text.go` | لصق HTML عبر `ClipboardEvent('paste')` في حقل نص السؤال | المتوقع: حفظ الجدول والتمييز والشطب وتحويل MathML إلى LaTeX. الفعلي: `<p dir="auto">...<mark>تمييز</mark> و<s>شطب</s></p><table>...</table>$\frac{3}{5} \sqrt{16}$` | **نجح** | `combo-real-stack-report.json`: `word_paste_rich_html_and_mathml` |
| **1هـ.** لصق معادلة Office OMML غير مدعومة (`<m:d>`) مع جدول | `QuestionAuthoringPanel` / مدير | `wordPasteNormalize.ts:132-135` (`officeMath` / `convertOfficeHtml`) | لصق `<p>...</p><m:oMath><m:d>...</m:d></m:oMath><table>...</table>` | المتوقع: حجز المعادلة وحدها مع بقاء الجدول. الفعلي: **فُقد الجدول والتنسيق بالكامل** وتحول إلى `"مقدمة قبل المعادلة x جدول يجب أن يبقى"` | **فشل** (عيب مؤكد في #728/الحالي) | `combo-real-stack-report.json`: `word_paste_unsupported_omml_drops_rich_table_bug` |
| **1و.** التراجع والإعادة بعد الكتابة المباشرة وأدوات جدول Word | `QuestionTextTools` / مدير | `useRichQuestionFields.ts:62-64` + `questionTextEditing.ts:26` | كتابة مباشرة ثم الضغط على «تراجع عن التنسيق» | الفعلي: التراجع يقتصر على عمليات `commit` ويعرض رسالة «للتراجع عن الكتابة المباشرة استخدم اختصار التراجع داخل الحقل». وأدوات الجدول تدعم `<table dir="rtl"><tbody><tr><td dir="auto|rtl|ltr">` فقط | **جزئي** | `combo-real-stack-report.json`: `undo_button_direct_typing_limitation` |
| **1ز.** استيراد JSON (إنشاء + فحص مسبق + حفظ `pending_review` + إعادة فتح) | API / مدير | `import_service.go` (`POST /import-batches`, `GET /import-batches/{id}`) | `dryRun:true` ثم `dryRun:false` لـAR+EN ثم `GET` للدفعة ثم إعادة تشغيل | المتوقع: `200 / 201 / 200 / 409` وحالة `pending_review` بلا اعتماد تلقائي. الفعلي: متطابق (`pending_review,pending_review`) | **نجح** | `combo-real-stack-report.json`: `bulk_import_happy_pending_review_reopen_and_rerun_conflict` |
| **2.** بنك أمثلة مرجعي (عربي RTL، إنجليزي LTR، مختلط، معادلة فقط، غير مدعوم) | `QuestionReviewDetailModal` + Node engine / مدير | `arabicRtlMath.ts` + `questionMath.ts` + `questionMathAuthoring.ts` + `KaTeX 0.19.1 + mhchem` | فحص مصفوفة 36 تعبيرًا عبر المحرك + معاينة 4 أسئلة مرجعية على `1440×900` و`390×844` | **AR RTL:** `\frac`, `\sqrt`, `\sqrt[3]`, `س^{٢}`, `pmatrix`, `\overrightarrow`, `\vec`, `٢٥\%`, `(٣، ٥)` ✅ (`warn=[]`). غير مدعوم (`\sin`, `\cos`, `\log`, `\int`, `\lim`, `\sum`, `س^12`) ⚠️ `unsupported_rtl` ويُحفظ مسودة ويُعرض بصندوق مراجعة واضح بلا تحريف. **EN LTR:** الكل (14 تعبيرًا بما فيها `\ce{H2O}`, `\pu{9.8 m/s^2}`) ✅ (`warn=[]`, `katexErrors=0`, `overflow390=false`). **ملاحظتان مؤكدتان:** 1) في المزيج إنجليزي+عربي داخل `ref-en-ltr-math-1440/390.png` ينقلب موضع `— (3, 5)` بصريًا بسبب وراثة الفقرة لـ`dir="rtl"`. 2) `$\frac{1}{}$` أعاد `warn=[]` في KaTeX LTR | **جزئي** | `math-matrix-check.mjs` + `ref-ar-fig-math-{1440,390}.png`, `ref-en-ltr-math-{1440,390}.png`, `ref-ar-formula-only-1440.png`, `ref-ar-unsup-rtl-1440.png` |
| **3أ.** نص + رسم مستقل (نمط P079-Q15) + حفظ مصدر قابل للتحرير بجلسة جديدة (`000115`) + حد 4MB | API + Chromium جديد / مدير | `internal/media/application/draft_figure.go` + `question_figure_sources` | حجز ← رفع WebP ← إنشاء `optionsEmbeddedInImage:false` ← `PUT /figure-source` (triangle + `'أ ب ج'`) ← اختبار `>4,000,000` بايت وحقل مجهول ← فتح سياق Chromium جديد و`GET /figure-source` | المتوقع: حفظ/استعادة `200`، رفض `>4MB` والحقل المجهول بـ`400` مع بقاء المصدر. الفعلي: `put=200, get=200, over4mb=400, unknownField=400, storedBytes=358, preservedAfterReject=true`, وجلسة جديدة استعادت المثلث والنص. (**قيد مسجل:** زر «إدراج الرسم» في `QuestionDrawingPad.tsx:212-215` يمنع إدراج الصورة إذا فشل حفظ المصدر) | **نجح** (مع قيد `QuestionDrawingPad`) | `combo-real-stack-report.json`: `create_arabic_math_independent_figure_question`, `figure_source_000115_and_4mb_limit`, `fresh_browser_context_figure_source_restore` |
| **3ب.** رفض بايتات مزورة للرسم الخاص مقابل رفع `presign` المباشر | API / مدير | `draft_figure.go` vs `media/application/service.go:147-194` | إرسال ASCII مزور كـWebP إلى `question-figures` ثم كـJPEG إلى `uploads/presign` + `complete` | `UploadDraftFigure`: رفض `400` ✅. **`presign`+`complete` المباشر:** قبل بايتات ASCII غير صالحة كـ`image/jpeg` (`200/200`) لغياب فحص `magic bytes` (#30) | **جزئي** (فجوة #30 مؤكدة) | `combo-real-stack-report.json`: `draft_figure_rejects_fake_webp_bytes`, `presign_magic_bytes_gap_check` |
| **3ج.** قاعدة محلية جديدة `000001→000115` وترقية `000114→000115→down→up` | PostgreSQL 18.6 معزول (`55441`) | `cmd/migrate` + `migrations/000115_question_figure_sources.{up,down}.sql` | `migrate up` على قاعدة فارغة، ثم تطبيق `000001..000114` ثم `000115 up → down → up` | الجديدة: `111` ترحيلًا والجدول موجود. الترقية: `before115=0 → up=1 → down=0 → reUp=1` | **نجح** | `combo-real-stack-report.json`: `db_fresh_migrate_000115`, `db_upgrade_000114_to_000115_and_rollback` |
| **4أ.** منع تسريب الإجابة/التلميح/الاستراتيجية/الفيديو قبل المحاولة + عودة القطعة + البحث العام | API + Chromium / طالب وزائر | `published.go`, `public_search.go`, `learning/application/service.go`, `ai/application/question_tutor.go` (`v3`) | `GET /questions/{id}`, `GET /search` (دورات مرئية/مخفية بـASCII), `GET /review/practice`, `GET /review/library`, `POST /ai/question-assistant` للمستويات الـ5 على بطاقة مستحقة | `GET /questions/{id}`: بلا `videoUrl` ومع `passage` ✅. `/search`: `VISIBLE:true, HIDDEN:false` ✅. `review/practice`: بلا تسريب ✅. `review/library`: الأربعة محجوبة والفيديو محذوف ✅. **AI Tutor (5 مستويات):** `leaks:[]`, `promptVersion:"question_tutor.v3"`, `steps`/`follow_up`: `model:"due-retry-guard", hasStoryboard:false` ✅ | **نجح** | `combo-real-stack-report.json`: `p0_*` + تحقق `task-1343` لـ`/search` |
| **4ب.** رحلة البطاقة المستحقة في المتصفح الفعلي (`FlashcardsTab` و`ReviewLibraryPage`) | `/dashboard?tab=flashcards`, `/review?tab=mistakes` / طالب | `FlashcardsTab.tsx` (`answerReview` خادمي) + `ReviewLibraryPage.tsx` | فتح `1440×900` و`390×844`، تأكيد غياب `SECRET_PLAIN_EXPLANATION` قبل الحل، اختيار الخيار `ب`، الضغط «تحقق من إجابتي» | قبل الحل: صفر تسريب والقطعة ظاهرة. بعد الحل: `إجابة صحيحة!` و`ب عشرون` و`SECRET_PLAIN_EXPLANATION`. *(ملاحظة UX: زر القائمة العائم البرتقالي يغطي حافة الخيار الأيسر جزئيًا في `390px` بـ`/review`)* | **نجح** | `flashcard-due-before-{1440,390}.png`, `flashcard-due-after-{1440,390}.png`, `review-library-due-{1440,390}.png` |
| **4ج.** باقي السطوح (الاختبار، النتائج، الباركود، الحصة، السبورة، الفيديو، التقارير) | جرد ومراجعة مسارات | راجع قسم 4 أدناه (حصر الاستثناءات والتكرار) | لم تُنفَّذ رحلة حية لكل سطح منها في هذه الجولة (اكتفينا بفحص الكود + 123 اختبار محاكاة للمكوّنات المشمولة) | غير مختبر حيًا على DB فعلية لهذه السطوح في هذه الجولة | **لم يُختبر** (حيًا) | `steps/1058/output.txt` |
| **5أ.** مهارة غير صالحة، تكرار كود، دفعة مختلطة، نقر مزدوج، انقطاع شبكة، سياسة الأرشفة | API + Chromium / مدير | `import_service.go`, `workflow.go`, `QuestionAuthoringPanel` | استيراد مهارة وهمية / كود مكرر / دفعة `1 صالح + 1 خاطئ` / `Promise.all` لكود واحد / `route.abort` عند الحفظ / أرشفة ثم محاولة إعادة لـ`draft` | `INVALID_TAXONOMY (400)` ✅، `DUPLICATE_QUESTION_CODE (400)` ✅، المختلطة `400` و`insertedInDb=0` ✅، النقر المزدوج `[201,409]` ✅، انقطاع الشبكة حفظ نص المسودة ✅، **الأرشفة أحادية الاتجاه** (`archive=200`, `restore=409`) ✅ | **نجح** | `combo-real-stack-report.json` |
| **5ب.** تكرار الاختيارات المشذّبة و`allowRepeatedImages: true` داخل الدفعة | API / مدير | `version_input.go:108-110` + `import_service.go:255, 420-430` | استيراد اختيارين `' ٥ '` و`'٥'`؛ واستيراد صورتين بنفس `imageHash` مع `allowRepeatedImages:true` | 1) التكرار يُرفض بـ`400` لكنه يعود **`INVALID_QUESTION`** دون تسمية سبب تكرار الاختيار. 2) **`import_service.go:255` يرفض `DUPLICATE_IMAGE_HASH` داخل الدفعة حتى عند `allowRepeatedImages:true`** | **فشل** (عيبان مؤكدان) | `combo-real-stack-report.json`: `import_duplicate_trimmed_options_rejected`, `import_allow_repeated_images_within_batch_bug` |
| **6.** عزل البيئة وعدم المساس بغير النطاق | بيئة محلية (`55441/16231/18231/14231/19231`) | لا إنتاج ولا مدفوعات ولا أسرار | فحص المنافذ بعد الإغلاق (`Get-NetTCPConnection`) + `git status --short` | جميع منافذ الاختبار مغلقة، الشجرة نظيفة بلا تعديلات، العملية السابقة `55755` لم تُمس | **نجح** | التحقق الختامي أعلاه |

---

#### 4) حصر الشاشات الاستثنائية وما زال مكررًا على `d4e9d458` (خارج ما يُوحِّده النواة)
1. **عرض معادلات خام يتجاوز `QuestionRichContent`:**
   - `TeachingBoard.tsx:13` (`katex.renderToString` مباشر ويجبر `dir="ltr"`).
   - `whiteboardFormula.ts:20` (`katex.renderToString` مباشر بلا `mhchem`/`rtlMath`).
   - نصوص بلا تصيير رياضيات: `PracticeCheckpoint.tsx`, `SmartTeacherDialogueSidebar.tsx`, `QuestionAssistantPanel.tsx`, `SupervisorTestsModals.tsx` (`previewQuiz`), `ClassroomLivePollBanner.tsx`, `TeacherPreparedQuestionsManager.tsx`, `ClassroomQuestionPickerSection.tsx`, `ClassroomPushQuestionsDrawer.tsx`.
2. **تجميع يدوي لـ`QuestionStemLayout` + `AutomaticChoiceGrid` بدل `QuestionDisplayContent`:**
   - `AttemptQuestionCard.tsx`, `ReviewQuestionCard.tsx`, `PublicBarcodeAssessmentPage.tsx`, `ReviewLibraryChoices.tsx`, `ReviewPracticePage.tsx`, `QuestionDraftPreview.tsx`, `QuestionReviewContent.tsx`, `QuestionReviewDetailModal.tsx`, `MathPhysicsToolbar.tsx`.
3. **حارس `optionsEmbeddedInImage` ناقص خارج `QuestionDisplayContent`:**
   - `ReviewQuestionCard.tsx:60`, `PublicBarcodeAssessmentPage.tsx:32`, `useAssessmentAttempt.ts:159`, `ReviewPracticePage.tsx`, `ReviewLibraryPage.tsx`, `QuestionReviewContent.tsx`, `QuestionReviewDetailModal.tsx`.
4. **حفظ يتجاوز فحص تحذيرات الرياضيات (`checkQuestionAuthoringSave`):**
   - `QuestionPresentationEditor.tsx`, `WrittenQuestionUpdatePanel.tsx`.
5. **تكرار دالة SHA-256 (7 نسخ متفرقة):**
   - `generationIntent.ts:14`, `LibraryEditorPanel.tsx:145`, `questionbank-client.ts:376`, `questionBookWorkPacket.ts:52`, `webpCropFidelity.ts:2`, `writtenQuestionFigures.ts:6`, `presigned-media-upload.ts:23`.
6. **ملفات ميتة ما زالت موجودة:**
   - `AiExamGeneratorModal.tsx` + `useAiExamGenerator.ts`, `TaxonomyLibraryModal.tsx` (`LIB-1`), `internal/media/provider/cloudinary/client.go`.

---

#### 5) الموانع والتوصيات قبل أي دمج
- **الحكم لكل بند (بلا نسبة عامة):** الموانع الأمنية في `#731` (تسريب الفيديو، القطعة، البحث العام، مكتبة المراجعة، البطاقات المستحقة، جميع حقول ومستويات AI Tutor مع إسقاط الستوري بورد و`promptVersion=v3`) **أُغلقت وثبتت حيًا على PG/Go/Chromium**.
- **عيوب مؤكدة لا تُنسب للدمج الحالي لكن يجب حسمها قبل اعتماد مسار الاستيراد/Word/الرفع الكامل:**
  1. `import_service.go:255`: احترام `allowRepeatedImages` داخل الدفعة أيضًا.
  2. `import_service.go:420-430`: إرجاع رمز/رسالة واضحة لتكرار الاختيارات بدل `INVALID_QUESTION`.
  3. `wordPasteNormalize.ts:132-135`: عزل معادلة OMML غير مدعومة بدل إسقاط الجدول والتنسيق بالكامل (ودعم البحث المباشر لا الأحفاد في `m:type`).
  4. `internal/media/application/service.go:147-194`: إضافة فحص `magic bytes` للرفع المباشر عبر `presign`/`complete` (#30).
  5. BiDi لأسئلة `mathDirection: 'ltr'` المختلطة بعربي داخل العارض المشترك (`ref-en-ltr-math-1440/390.png`).
  6. ضبط `FORMULA_APPROVAL_WORKER_PATH` في `render.yaml` قبل تفعيل اعتماد الرياضيات إنتاجيًا.
- **التسلسل المقترح (لم يتغير — لا دمج الآن):** `#726` ← `#729` & `#730` ← إعادة تأسيس `#731` ← `#727` & `#728` بعد إغلاق موانع كل منهما.

---

#### 6) أوامر الإعادة وخطة الرجوع
```powershell
# شجرة التركيب المحلية (منفصلة تمامًا عن الفروع الأصلية):
cd c:\almeaago\almeaa-qf-combo-1231
# إعادة فحص مصفوفة محركات المعادلات (Node 24):
cd apps\web; node "C:\Users\nasef\.gemini\antigravity\brain\51ca4687-688f-40e8-96c3-0b99eb8366f4\scratch\math-matrix-check.mjs"
# إعادة الحزمة الفعلية الكاملة (PG 18.6 معزول + Redis + R2 stub + Go + Vite + Chromium):
node "C:\Users\nasef\.gemini\antigravity\brain\51ca4687-688f-40e8-96c3-0b99eb8366f4\scratch\qf-combo-e2e.mjs"
# خطة الرجوع: لا تغيير حدث على GitHub أو الفروع الأصلية؛ إزالة الشجرة المؤقتة تتم بـ:
# git -C c:\almeaago\almeaago worktree remove c:\almeaago\almeaa-qf-combo-1231
```
