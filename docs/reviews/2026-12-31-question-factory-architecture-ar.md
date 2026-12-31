# معمارية مصنع الأسئلة وتنظيم المستودع وفق SOLID — ALMEAA

**المرجع المفحوص:** `origin/main` عند `dbb2ca38666ecdf82cf0fd626b7d66048e6354e7` (31 ديسمبر 2026)  
**الهدف:** تحويل مصنع الأسئلة ومستودعه (خلفية `internal/questionbank` + واجهة `apps/web/src/features/questionbank` + سطوح العرض والمحرك الرياضي) إلى بنية واضحة المسؤولية بحيث **يعرف المطور فورًا أين يقع أي عيب ويُصلحه في مكان واحد**، مع تنسيق كامل مع شغل كودكس النشط (`#726`–`#730`) دون أي تعارضات دمج.

---

## 1. الخلاصة التنفيذية: أين المشكلة فعلًا؟

الأصل الهندسي في ALMEAA **أقوى مما يبدو في التقارير القديمة**؛ فقد دُمج توحيد كبير في `#721`، ويوجد فعلًا:
- محرك عربي مشترك بين المتصفح والخادم (`goja` `formula-worker` مع SHA-256 `provenance.json`).
- حفظ خلفي موحد حول إصدارات بنك الأسئلة.
- `AutomaticChoiceGrid` و`QuestionStemLayout` و`QuestionDisplayContent` و`QuestionRichContent`.

**العطل الحقيقي يتلخص في 4 محاور:**
1. **التضخم والتسطيح (غياب التقسيم حسب المسؤولية):**
   - `apps/web/src/features/questionbank`: **159 ملفًا** مكدسة داخل 4 مجلدات مسطحة فقط (`components/`، `hooks/`، `utils/`، `pages/`).
   - `internal/questionbank`: **115 ملفًا** فيها ملفات متضخمة (`store.go` 686 سطرًا، `import_service.go` 607، `import.go` 585، `list.go` 450، `handler.go` 380) و**11+ `type assertion` وقت التشغيل** (مخالفة صريحة لمبدأ ISP).
2. **ثغرات P0/P1 حرجة ما زالت مفتوحة في `dbb2ca38`** لم تُغطّها PRs كودكس (أبرزها: تسريب `VideoURL` و`Explanation` قبل الإجابة، `optionsEmbeddedInImage` بلا حارس صورة، تعارض 30KB/20KB الذي يقلب الاعتماد إلى `503` دائم، غياب `FORMULA_APPROVAL_WORKER_PATH` عن `render.yaml`، وغياب `isVisible` في `SearchPublicQuestions`).
3. **مسارات جانبية مكررة:** 7 أدوات SHA-256 منسوخة، 6 مدققات UUID مكررة، 3 معاينات سؤال منفصلة، 4 محللات JSON لـ `interactiveQuestions`، 31 `<input type="file">`، و9 `window.confirm`.
4. **تشابك ملفات PRs الجارية:** `#728` وحده يعدّل **53 ملفًا** الآن، فأي إعادة ترتيب شاملة قبل دمجه ستُنتج تعارضًا ضخمًا غير مجدٍ.

---

## 2. مراجعة شغل كودكس والطلبات المفتوحة (حالة حية)

| PR | الفرع / الرأس | الحالة | نطاق التعديل | التقييم والملاحظات |
|---|---|---|---|---|
| **#726** | `integration/bank-six-20261230` (`62ceef3b`) | مسودة — CI **9/9 أخضر** | 32 ملفًا (`+1164/-138`) | 6 إصلاحات بنك أسئلة (D1–D4، تكرار الاختيارات، startup probe). **جاهز للدمج وحده بقرار ناصف** ثم إغلاق `#722`–`#725`. |
| **#727** | `review/trainer-grants-20261231` (`16f9bf0f`) | مسودة — **موقوف** | مبني فوق `#726` (62 ملفًا) | صلاحيات المدرب والمنح. يحتاج إعادة تأسيس بعد `#726` ومعالجة 727-1/727-2 وفحص database. |
| **#728** | `fix/qf-parity-1231` (`9cbffcd2`) | مسودة — CI قيد التشغيل | **53 ملفًا (`+1637/-456`)** | شغل ممتاز في آخر كوميت (`9cbffcd2`) فصل `DrawingToolbar`، `QuestionTextTools`، `figureGeometry`، `figureFiles`، `figureSourceStore`، وأضاف `README.md` كجدول «أين العيب؟» وترحيل `000115_question_figure_sources`. **ملاحظات باقية:** يتداخل مع `#726` في `factoryContract.ts` و`writtenQuestionUpdates*.ts`، ومع `#729` في `openapi.yaml`؛ وما زالت قضايا Word (`dir=auto` وOMML) وتأكيد الاسترداد غير مغلقة بالكامل. |
| **#729** | `review/u37-trainer-directory-20261231` (`a8819de9`) | مسودة — CI **6/6 أخضر** | ترقيم حصص المدرب U37 | جاهز للمراجعة، يُنشر الخادم أولًا. |
| **#730** | `fix/windows-classroom-evidence-casing` (`2360ee62`) | مسودة — CI **8/8 أخضر** | 5 ملفات (`+5/-5`) | إصلاح تعارض حالة الأحرف على Windows (عملنا). جاهز للدمج. |
| محلي | `fix/course-owner-preview-errors-local` | **محلي فقط للمراجعة** | ملفان (`+261/-13`) | فصل `401` / `403` / خطأ الشبكة + الدورة المختلطة دون كشف محتوى المرفوض (موثق في `#712#issuecomment-8249878671`). |

---

## 3. تصحيح ورقة الـ 94 مشكلة على الكود الفعلي (`dbb2ca38`)

### أ. بنود أُصلحت فعلًا على `main` (لا تُعاد)
| البند | الحقيقة المثبتة بالكود |
|---|---|
| #35 معاينة مسودة المدرب عمودية دائمًا | `QuestionDraftPreview` و`QuestionReviewContent` و`TrainerQuestionReview` و`PreparedQuestionPreview` كلها تستخدم `AutomaticChoiceGrid`. |
| #36 بروجكتور الحصة وشاشة المعلم شبكة عمودين | كلاهما يمر عبر `ClassroomQuestionDisplay` → `QuestionDisplayContent` (باقي فقط تمرير `onZoom`). |
| #13أ ذكاء البنك يحوّل الإجابة السالبة إلى `0` | `generatedQuestionHandoff.ts:24` يعيد `-1` ويعرض تحذيرًا صريحًا. |
| #12 نموذج المدرب المبسط | أُزيل؛ الروابط تفتح `/admin-dashboard/questions?create=1` (`TrainerQuestionsTab.tsx:22-27`). |
| #73 (`QF-15`) حد `reviewerNotes` بالبايتات | الخادم يستخدم `utf8.RuneCountInString > 4000` في كل الخدمات (`workflow.go:29`). |
| #91 تصدير CSV بلا تحييد صيغ | `internal/reporting/application/service.go:209-249` يطبق `sanitizeCSVCell` (`= + - @ \t \r`). لا يوجد CSV export في `questionbank`. |
| #44أ تحدي السرعة يعرض LaTeX خامًا | `DailySpeedDrillModal.tsx` يستخدم `QuestionDisplayContent` و`QuestionRichContent` (تنقصه إتاحة الحوار فقط). |
| #39 تسريب مفتاح `interactiveQuestions` خادميًا | الخادم يصفّر `CorrectOptionIndex = nil` (`checkpoints/definition.go:113-138`)؛ المتبقي فقط مسار تصحيح احتياطي ميت في `SharedVideoPlayer.tsx:266-272`. |
| #15/#16 عيوب OMML | غير موجودة في `main` (الـ OMML يرجع `''` نصًا عاديًا على `main`؛ المحول أُضيف في `#728`). |

### ب. أخطر العيوب الحقيقية المؤكدة المفتوحة (خارج `#726`–`#730`)

#### P0 — أمان حمولة وحجب محتوى
1. **تسريب `VideoURL` (فيديو الحل) قبل المحاولة:**
   - `internal/learning/application/review_practice.go:81-86` يعيد `VideoURL` في `GET /api/v1/review/practice`.
   - `internal/questionbank/repository/postgres/published.go:22` + `handler.go:222-231` يعيدان `videoUrl` في `GET /api/v1/questions/{id}` (ولا يعيدان `passage` رغم نص OpenAPI!).
2. **`ReviewLibrary` يكشف المفتاح والشرح قبل المحاولة:** `internal/learning/application/service.go:192-262` يعرض `correctOptionIndex` و`explanation` و`hint` و`solvingStrategy` و`videoUrl` لكل بطاقة محفوظة/خاطئة بلا قيد حالة المحاولة/الاستحقاق.
3. **معلم الذكاء (`AI Tutor`) يسرب الشرح عند طلب تلميح فقط:** `internal/ai/application/question_tutor.go:391-441, 486-504` يتجاهل `helpLevel` في `buildFallbackStoryboard` و`trustedFallback` ويعيد `q.Explanation`، و`question_ai_context.go:18-86` يسقط `speechText` و`optionTexts`.
4. **`optionsEmbeddedInImage` يُخفي النص والاختيارات حتى عند غياب الصورة:** 7 شاشات (`QuestionDisplayContent`, `AttemptQuestionCard`, `ReviewQuestionCard`, `ReviewPracticePage`, `ReviewLibraryPage`, `QuestionReviewContent`, `QuestionReviewDetailModal`) لا تشترط وجود صورة قبل الإخفاء؛ و`AssessmentResultsPage.tsx:326` يمرر `hasReviewImage(...)` (أي صورة!) بدل `optionsEmbeddedInImage`؛ و`questionImportUploadExecutor.ts:219` ما زال يكتب `optionsEmbeddedInImage: true`.

#### P1 — أعطال وظيفية وموثوقية
5. **تعارض حد الشرح (`30KB` مقابل `20KB`) + `render.yaml`:**
   - `version_input.go:37` يسمح بشرح `30,000` بايت، بينما `formula/protocol.go:19` يرفض فوق `20,000` بايت، و`workflow.go:113-124` يطوي `ErrInvalid` إلى **HTTP `503`** دائم!
   - `render.yaml:16-18` يبني `bin/almeaago-formula-worker` لكنه **لا يضبط `FORMULA_APPROVAL_WORKER_PATH`** → أي سؤال فيه `$` أو `\` أو `&` يرجع `503` بالإعداد الافتراضي.
6. **`SearchPublicQuestions` يتجاهل `isVisible`:** `internal/questionbank/repository/postgres/public_search.go:20-32` يسرّب أسئلة المسارات والمواد المخفية عبر `/api/v1/search`.
7. **`QF-19` انهيار فواصل الأسطر:** `.question-rich-content` بلا `white-space: pre-wrap` (`styles.css:432-436`) و`questionHtml.ts` لا يحوّل `\n`.
8. **`QF-17` خطأ الاعتماد/الرفض مخفي خلف الحوار:** `QuestionReviewDetailModal.tsx:63` و`QuestionRejectionDialog.tsx:23` و`ContentAdminModals.tsx:132` تغطي الشاشة ولا تعرض الخطأ داخلها.
9. **الاستيراد الجماعي والوسائط:**
   - `QuestionImportReport.tsx:70` يتجاهل `issue.message`؛ `questionbank-client.ts:427-436` يبتلع رسالة الخادم؛ `import_service.go:442` يطوي كل فشل `normalizeVersion` في رسالة عامة واحدة.
   - `DUPLICATE_IMAGE_HASH` داخل الدفعة (`import_service.go:251-254`) يرفض حتى مع `allowRepeatedImages: true`.
   - `import_service.go:466` يقيّد الصورة بـ `.webp` فقط بينما `media` يسمح `jpeg/png/webp`.
   - `create.go:31` يقبل مسافات/عربي في `questionCode` بينما `media/application/service.go:359` يشترط `[a-zA-Z0-9._-]`.
   - الرفع المباشر لـ R2 بلا `magic bytes` (`media/application/service.go:147-194`) وبلا فحص ملكية `CreatedBy` للأنواع غير الفيديو في `FindLiveBySHA`.
10. **إدخال الصور والرسم (في `main` قبل `#728`):** لصق صورة مزدوج (`QuestionAuthoringPanel.tsx:112,118` + `useQuestionMediaUpload.ts:183-189`)، وإغلاق لوحة الرسم رغم فشل الرفع (`:147`)، وفصل الصورة القديمة قبل نجاح الرفع (`:91-103`).
11. **محرك الرياضيات والـ RTL:**
    - `$$$x$$$` و`$$a \\$$` تُفكَّك خطأً (`questionMath.ts:48`).
    - `mathEntities` يسقط `&quot;` و`&#34;` و`&#x22;` (`questionMathAuthoring.ts:14`).
    - `DIGIT_RUN_RE` يسقط الفاصلة العشرية `,` و`،` (`arabicRtlMath.ts:41`).
    - الدالة القديمة `renderRtlMathText` (`arabicRtlMath.ts:467`) تكسر `\$5` و`H2O`.
    - تضارب افتراضي `numericStyle`: `'preserve'` في العرض مقابل `'context'` في المحرر.
    - `QuestionPresentationEditor` و`WrittenQuestionUpdatePanel` يتجاوزان فحص الرياضيات صامتًا.
    - `arabicRtlMath.ts` لا يدعم `\sin/\cos/\tan/\log/\ln/\lim/\sum/\int/\prod` ولا `cases`/`aligned`.
    - `pmatrix` موضوعة خطأً في تبويب الفيزياء (`MathPhysicsToolbar.tsx:83`).
    - `backend.yml:85` يتخطى اختبارات تكافؤ `formula-worker` (`t.Skip`)، و`@types/katex ^0.16.8` متخلف عن `katex 0.19.1`.
12. **CSRF، البحث، الفيديوهات، والإتاحة:**
    - `AuthProvider.tsx:73-79` لا يجدد رمز CSRF عند `403`.
    - `QuestionFiltersPanel.tsx:59` بلا `debounce` (طلبان لكل ضغطة زر).
    - `expectedVersion` مفقود في `SetAssignment`/`SetQuestionSection`/`SetQuestionCollectionIDs`/`SaveCollection` مع بديل صامت `1` في `useQuestionWorkflowActions.ts:50`.
    - `LessonVideoSection.tsx:138,174` يمنع معاينة الفيديو المرفوع على R2؛ و`LessonStudentPreview.tsx:84-89` يطبع رابطًا نصيًا خامًا.
    - `TeachingBoard` و`PracticeCheckpoint` و`SmartTeacherDialogueSidebar` و`QuestionAssistantPanel` و`SupervisorTestsModals` و`ClassroomLivePollBanner` و`TeacherWorksheetDialog` تتجاوز `QuestionRichContent`/`AutomaticChoiceGrid`/`pathPresentation`.
    - `InteractiveSmartTeacher` ينقصه حبس التركيز وإعادة التركيز؛ `DailySpeedDrillModal` و`StepSolutionModal` ينقصهما `Escape`/ARIA/focus trap.
13. **كود ميت:** `AiExamGeneratorModal.tsx` (480 سطرًا) + `useAiExamGenerator.ts` (239 سطرًا)، `TaxonomyLibraryModal.tsx` (`LIB-1`)، و`internal/media/provider/cloudinary/client.go` (226 سطرًا غير موصول).

---

## 4. قرار مكتبات الرياضيات العربية (`KaTeX4Arabic` مقابل `arabicRtlMath` مقابل `MathLive`)

| الخيار | القرار | السبب الهندسي الحاسم |
|---|---|---|
| **`KaTeX4Arabic`** (`AhmedAlmaghz/KaTeX4Arabic`) | **لا نعتمدها** | مستودع صغير (~3 نجوم، غير معياري على npm، ترخيص وتوافق `katex 0.19.1` غير مثبتين)، يتعارض مع `provenance.json` ومحرّك الخادم `goja` (`32 MiB`)، ويعرّض سياسة `numericStyle` (`context`/`preserve`) وعدم تعديل المصدر للخطر. |
| **تطوير `arabicRtlMath.ts` الحالي + `katex 0.19.1`** | **نعم — المسار الأساسي** | يجمع متصفحًا وخادمًا (`goja`) بنفس المصدر وSHA-256، صفر CSS في الحزمة الابتدائية (تحميل كسول)، محصّن ضد XSS. نوسّعه لإضافة `\sin/\cos/\tan/\cot/\sec/\csc/\log/\ln/\lim/\sum/\prod/\int` و`cases`/`aligned` والفاصلة العشرية وتحديد `\left.` وإخراج MathML/ARIA دلالي، مع إصلاح أخطاء `questionMath.ts`. |
| **`MathLive` (`<math-field>`)** | **نعم — إضافة اختيارية محمّلة كسولًا فقط** | رخصة MIT، Web Component متوافق مع React 19، **حجمه ~700KB مضغوطًا قليلًا** فلا يُحمّل أبدًا في مسار الطالب حتى لا ينفجر `bundle-budget.mjs` (`300KB` JS gzip). يُربط بتبويب «محرر مرئي» داخل `QuestionFormulaComposer` لمسارات **LTR / تحصيلي / فيزياء / كيمياء / `\almeaaLTR{}`** فقط، ويُمرَّر ناتجه عبر `validateFormulaLatex` + `inspectUnbracedArguments` (صفر تعديل على قاعدة البيانات أو الخادم). |
| **`MathJax4Arabic` / `Edraak` / `Temml`** | **لا** | لا نخلط محركَين للعرض داخل منصة مبنية أصلًا على `KaTeX 0.19.1` + `goja`. |

---

## 5. التصميم المستهدف وتقسيم مستودع الأسئلة وفق مبدأ SOLID

### أ. المبادئ الخمسة المطبّقة
- **S — مسؤولية واحدة (SRP):** كل شريحة/مجلد يملك عملية واحدة واضحة؛ لا يجمع ملف واحد (مثل `store.go` أو `QuestionContentEditor`) أكثر من مسؤولية.
- **O — مفتوح للتمديد مغلق للتعديل (OCP):** سجل أنواع أسئلة `QuestionTypeRegistry` + عقد `AnswerSpec` واحد، فإضافة نوع سؤال جديد (مثل `numeric` أو `matching`) لا تتطلب تعديل `if/switch` في 5 ملفات.
- **L — قابلية الاستبدال (LSP):** كل مصادِر العرض (`attempt`, `review`, `checkpoint`, `classroom`, `draft`) تنتج نفس `QuestionViewModel` القابل للاستبدال في `QuestionCard`.
- **I — فصل الواجهات (ISP):** إلغاء الـ 11+ `type assertion` العشوائية في `internal/questionbank/application/` واستبدالها بواجهات صغيرة محددة بالاسم (`QuestionWriter`, `QuestionReader`, `WorkflowStore`, `CollectionStore`, `ImportStore`, `ReservationStore`, `DeletionStore`, `SectionStore`, `SimilarityReader`, `StemDuplicateReader`).
- **D — قلب التبعيات (DIP):** كل شريحة تعتمد على عقود `domain`/`shared` موحدة (`sha256Hex`, `UUID`, `QuestionCode`, `MediaUploadPort`, `Clock`, `QuestionDisplayPolicy`).

### ب. مخطط المعمارية الكلية

```mermaid
flowchart LR
  subgraph Input["مداخل التأليف (واجهة واحدة)"]
    UQE["UnifiedQuestionEditor\n(create | edit | import | ai-review)"]
    IMP["BulkImport + ZIP\n(preflight -> commit)"]
    BF["BookFactory\n(PDF -> Package)"]
  end

  subgraph Core["العقد المشترك (Domain / Shared)"]
    SPEC["AnswerSpec & QuestionTypeRegistry"]
    MATH["questionMath + arabicRtlMath + KaTeX 0.19.1\n(نفس المصدر في المتصفح و goja worker)"]
    VM["QuestionViewModel & PresentationPolicy"]
  end

  subgraph Backend["الخلفية (SOLID Ports)"]
    QB["internal/questionbank\n(catalog | authoring | workflow | import | collections | search)"]
    MEDIA["internal/media\n(presign + magic bytes + draft figures)"]
    FW["cmd/formula-worker\n(goja + SHA-256 provenance)"]
  end

  subgraph Display["عرض الطالب الموحد"]
    QC["QuestionCard\n(QuestionStemLayout + AutomaticChoiceGrid + QuestionRichContent)"]
    VP["VideoPlayer Facade\n(interactive | passive | preview)"]
  end

  UQE --> SPEC --> QB
  IMP --> SPEC --> QB
  BF --> IMP
  QB --> MEDIA
  QB --> FW
  MATH --> FW
  MATH --> QC
  VM --> QC
  QB --> VM
  VP --> QC
```

### ج. هيكلة Backend المستهدفة (`internal/questionbank/`)

الهدف: تفكيك `store.go` (686L)، `import_service.go` (607L)، `import.go` (585L)، `list.go` (450L)، و`handler.go` (380L) إلى وحدات صغيرة (100–250 سطرًا للملف):

```text
internal/questionbank/
├── README.md                          # جدول: "العيب / العرض ← الملف ← الاختبار"
├── domain/
│   ├── question.go                    # كيانات السؤال والإصدار والحالات
│   ├── answer_spec.go                 # عقد AnswerSpec + سجل الأنواع (MCQ/TF/Essay)
│   ├── question_code.go               # قاعدة موحدة لـ questionCode (مشتركة مع media)
│   ├── limits.go                      # ثوابت الأطوال الموحدة (بايت/حرف — تحل تعارض 30KB/20KB!)
│   ├── learner_presentation.go        # قواعد العرض والاتجاه والحروف
│   ├── collection.go / classroom.go / public_search.go / errors.go
├── ports/                             # واجهات ISP صريحة (صفر type assertion!)
│   ├── repositories.go                # QuestionReader, QuestionWriter, WorkflowStore, ImportStore...
│   └── validators.go                  # FormulaValidator, TaxonomyAuthorizer, MediaVerifier
├── application/
│   ├── authoring/                     # create.go, version.go, normalize.go, reservations.go, duplicates.go
│   ├── workflow/                      # transitions.go, publishability.go, math_gate.go, assignment.go
│   ├── catalog/                       # list.go, read.go, section.go, delete.go, classroom_reader.go
│   ├── collections/                   # collections.go, bulk_filter.go
│   └── importer/                      # preflight.go, commit.go, rollback.go, asset_checks.go, similarity.go
├── repository/postgres/
│   ├── questions_read.go              # قراءة + learner published (مع passage وبلا videoUrl)
│   ├── questions_write.go             # إنشاء + إضافة إصدار + قفل تفاؤلي + rebind رسم
│   ├── workflow.go                    # انتقالات الحالة + التحقق من التصنيف
│   ├── list_query.go / list_filters.go / coverage.go
│   ├── public_search.go               # مع isVisible الإلزامي
│   ├── import_preflight.go / import_write.go / import_conflicts.go / import_similarity.go
│   ├── collections.go / reservations.go / sections.go / review_reader.go / classroom_reader.go
├── transport/http/
│   ├── routes.go                      # تسجيل المسارات فقط
│   ├── presenters.go                  # presentStaff / presentLearner / presentPublished
│   ├── error_map.go                   # تحويل أخطاء Domain إلى HTTP (422 vs 409 vs 503)
│   ├── authoring_handler.go / workflow_handler.go / list_handler.go
│   ├── import_handler.go / collections_handler.go / section_handler.go
└── validation/formula/                # يظل كما هو مع مواءمة limits.go مع protocol.go
```

### د. هيكلة Frontend المستهدفة (`apps/web/src/features/questionbank/`)

الهدف: إنهاء تسطيح الـ **159 ملفًا** وتحويلها إلى شرائح رأسية واضحة (**كل شريحة تضم UI + Hook + Logic + Test**) مع إبقاء `README.md` (أسلوب `#728` الممتاز) كخريطة تشخيص فورية:

```text
apps/web/src/features/questionbank/
├── README.md                          # جدول تشخيص: "أين يظهر العيب؟ ← ابدأ هنا ← الاختبار"
├── index.ts                           # Public API فقط للميزات الأخرى
├── shared/
│   ├── api/                           # client مقسّم: questions.ts, import.ts, collections.ts, figures.ts
│   ├── contracts/                     # types + answerSpec + factoryContract
│   └── presentation/                  # defaults, mathWarnings, saveCheck, digitInput
├── authoring/                         # شريحة التأليف والتحرير (Create + Edit + Presentation)
│   ├── components/                    # UnifiedQuestionEditor, Content/Options/Explanation/DisplaySettings
│   ├── hooks/                         # useQuestionDraftState (مصدر واحد بدل التكرار!)
│   ├── rich-text/                     # QuestionTextTools, wordPasteNormalize, questionTextEditing
│   └── formula/                       # QuestionFormulaComposer, SymbolToolbar, optional LazyMathLiveField
├── drawing/                           # شريحة الرسم (متوافقة مع فصل كودكس في #728)
│   ├── components/                    # QuestionDrawingPad, DrawingToolbar, DrawingLabelLayer, FigureLibrary
│   └── model/                         # figureGeometry, figureRaster, figureFiles, figureScene, figureSourceStore
├── bulk-import/                       # شريحة الاستيراد الجماعي + PDF Crop + الحزم
│   ├── components/                    # ImportPanel, ItemReview, Report, Status, DraftBanners, PageCropper
│   ├── hooks/                         # useImportBatch, useImportUpload, useImportDraft, usePageCrop
│   └── logic/                         # uploadExecutor, batchHelpers, zipReader/Writer, factoryPackageDocuments
├── updates/                           # شريحة تحديث الأسئلة المكتوبة بالدفعات
│   └── ...                            # WrittenQuestionUpdatePanel + parser + validators
├── book-factory/                      # شريحة تحليل كتب PDF
│   └── ...                            # BookFactoryPanel, BookLocalReviewPanel, workPacket
├── catalog/                           # شريحة جدول البنك والبحث والتصفية والعمليات الجماعية
│   └── ...                            # QuestionBankAdminPage (thin!), FiltersPanel (debounced!), Table, BulkActions
├── review/                            # شريحة المراجعة والاعتماد والرفض
│   └── ...                            # ReviewDetailModal (بـ ModalDialog + خطأ داخلي!), RejectionDialog, ReviewContent
├── collections/                       # شريحة المجموعات والتصنيف السريع
│   └── ...                            # QuestionCollections, QuickClassificationDialog
└── quiz-generator/                    # شريحة مولد الذكاء الاصطناعي
    └── ...                            # QuizGeneratorPage, useQuizGeneration, generatedQuestionHandoff
```

### هـ. مكوّنات مشتركة عابرة للميزات (`apps/web/src/shared/`)
- `shared/api/hash.ts` ← **`sha256Hex` واحد** بدل 7 نسخ مكررة.
- `shared/api/http.ts` ← خطاف تجديد CSRF لمرة واحدة عند رفض CSRF فقط (`QF-18`).
- `shared/questionModel.ts` ← عقد `QuestionViewModel` + تطبيع `optionsEmbeddedInImage = Boolean(flag && hasStemMedia)` في مكان واحد.
- `shared/components/QuestionCard.tsx` ← باب العرض الواحد فوق `QuestionDisplayContent` + `QuestionStemLayout` + `AutomaticChoiceGrid` + `QuestionRichContent`.
- `shared/components/ModalDialog.tsx` ← غلاف `<dialog>.showModal()` موحد (Escape + focus trap + return focus + مكان مخصص لرسالة خطأ `role="alert"` ينهي `QF-17` للأبد).
- `shared/components/ConfirmDialog.tsx` ← بديل موحد للـ 9+ `window.confirm`.
- `shared/components/media/` ← نقل `QuestionAssetImage`, `ChoiceArtwork`, `QuestionImageZoomModal`, `VideoPlayer` facade, `useMediaUpload`.

---

## 6. جدول تحديد مكان العيب بسرعة (Bug-Locator Cheat Sheet)

| العَرَض / الشكوى | الموضع الوحيد المسؤول (بعد التنظيم) |
|---|---|
| `VideoURL` أو شرح أو إجابة تظهر قبل المحاولة | `internal/learning/application/review_practice.go` + `internal/questionbank/repository/postgres/published.go` + `internal/ai/application/question_tutor.go` |
| سؤال من مسار مخفي يظهر في بحث الزائر | `internal/questionbank/repository/postgres/public_search.go` |
| رسمة تخفي النص والاختيارات رغم غياب الصورة | `apps/web/src/shared/components/QuestionDisplayContent.tsx` + `shared/questionModel.ts` |
| فواصل أسطر تنهار في نص السؤال | `apps/web/src/app/styles.css` (`.question-rich-content`) + `apps/web/src/lib/questionHtml.ts` |
| معادلة عربية أو فاصلة عشرية أو `$$$` أو `\$` | `apps/web/src/lib/questionMath.ts` + `apps/web/src/lib/rtlMath/arabicRtlMath.ts` (+ `generate.cjs`) |
| خطأ اعتماد `503` بدل `422` أو تعارض طول الشرح | `internal/questionbank/validation/formula/protocol.go` + `domain/limits.go` + `workflow/math_gate.go` |
| رسالة خطأ الرفض مخفية خلف النافذة | `apps/web/src/features/questionbank/review/` + `shared/components/ModalDialog.tsx` |
| بحث البنك يطلق طلبين مع كل حرف | `apps/web/src/features/questionbank/catalog/QuestionFiltersPanel.tsx` |
| استيراد يخفي سبب الرفض أو يكرر صورة/رمز | `internal/questionbank/application/importer/` + `features/questionbank/bulk-import/` |
| لصق صورة يرفع مرتين أو إغلاق الرسم يمحو البكسلات | `features/questionbank/authoring/` + `features/questionbank/drawing/` |
| فيديو مرفوع لا يُعايَن عند المؤلف | `features/content/components/LessonVideoSection.tsx` + `shared/components/media/VideoPlayer.tsx` |

---

## 7. خارطة التنفيذ بـ 5 موجات (بلا تعارض مع كودكس)

| الموجة | النطاق | العلاقة بـ PRs كودكس |
|---|---|---|
| **الموجة 1 (مرفوعة في هذا الـ Draft PR للمراجعة فقط، صفر تعارض!)** | سد تسريبات P0 (`review_practice.go`, `published.go`, `question_tutor.go`, `question_ai_context.go`) + `public_search.go` `isVisible` + توحيد حد `protocol.go` (30KB) + حارس `optionsEmbeddedInImage` (`QuestionDisplayContent`, `AssessmentResultsPage`) + `QF-17` (قابلية عرض الخطأ داخل `QuestionReviewDetailModal`/`QuestionRejectionDialog`، وربط التمرير بعد `#726`) + debounce في `QuestionFiltersPanel` + إصلاحات `questionMath.ts`/`questionMathAuthoring.ts`/`arabicRtlMath.ts` (مع إعادة توليد `bundle.js`/`provenance.json`) + إنشاء أسس `shared/api/hash.ts` و`shared/components/ModalDialog.tsx` و`shared/questionModel.ts`. (مؤجل عمدًا: `QF-19` `white-space: pre-wrap` في `styles.css` للتحقق البصري في الموجة 4.) | **صفر تداخل** مع `#726`, `#727`, `#728`, `#729`, `#730`! |
| **الموجة 2 (بعد دمج `#726` و`#729` و`#730`)** | تفكيك Backend `internal/questionbank/` (إلغاء الـ 11 `type assertion` عبر `ports/`، تقسيم `store.go`/`import_service.go`/`import.go`/`list.go`/`handler.go`، توحيد `questionCode` و`UUID` و`SHA-256`، إصلاح `INVALID_QUESTION` و`allowRepeatedImages` و`.webp` في `importer/`، إضافة `expectedVersion` الناقصة، `magic bytes` للرفع المباشر لـ R2، وإعداد `FORMULA_APPROVAL_WORKER_PATH`). | تعتمد على دمج `#726` لتفادي تعارض `store.go`/`workflow.go`/`import_service.go`. |
| **الموجة 3 (بعد دمج `#728`)** | إعادة تنظيم `apps/web/src/features/questionbank/` في الـ 10 شرائح أعلاه + استخراج `useQuestionDraftState` + `UnifiedQuestionEditor` + `QuestionImportReport` (إظهار `issue.message` وتكرار الاختيارات) + حذف الكود الميت (`AiExamGeneratorModal`, `TaxonomyLibraryModal`, `cloudinary`). | تعتمد على دمج `#728` لتفادي تعارض 53 ملفًا. |
| **الموجة 4 (توحيد العرض والفيديو والرياضيات)** | نقل جميع السطوح المتبقية (`TeachingBoard`, `PracticeCheckpoint`, `SmartTeacherDialogueSidebar`, `QuestionAssistantPanel`, `SupervisorTestsModals`, `ClassroomLivePollBanner`, `TeacherWorksheetDialog`) إلى `QuestionCard`/`QuestionRichContent`، توحيد `VideoPlayer` ومعاينة فيديو المؤلف المرفوع (`LESSON-2/3/4`)، وإزالة مسار التصحيح الاحتياطي في `SharedVideoPlayer` + توسيع `arabicRtlMath.ts` (مثلثات/لوغاريتم/تكامل/مجموع/نهاية/`cases`) + خيار `MathLive` المحمّل كسولًا لمسارات LTR. | صفر تعارض بعد `#728`. |
| **الموجة 5 (بوابات القبول والإطلاق)** | تشغيل `formula-worker` parity بلا تخطٍ في `backend.yml`، توحيد `AnswerSpec` بين JSON schema و`/import-batches`، فحص ZIP تجريبي بصور الرأس والاختيارات المستقلة، ورحلة شاملة (390/820/1440 ليلي/نهاري) على SHA واحد مع `P079-Q15`. | قرار إطلاق ناصف. |

---

## 8. قرارات منتج معلقة لناصف (خارج الإصلاحات الهندسية)
1. **دمج الدفعات الجاهزة بالترتيب:** `#726` وحده ← ثم `#729` و`#730` ← ثم إعادة تأسيس `#727` و`#728`.
2. **`ReviewLibrary`:** هل تبقى مكتبة مذاكرة بعد المحاولة فقط (تُخفي الحل للبطاقات المستحقة غير المحلولة) أم مرجعًا مفتوحًا؟
3. **أرشفة السؤال:** نهائية بلا استعادة أم قابلة للاستعادة للمدير مع سجل تدقيق؟
4. **`formula-worker` على Render:** تفعيل `FORMULA_APPROVAL_WORKER_PATH` في `render.yaml` وبيئة الإنتاج.
5. **قاعدة `GAT`:** حسم صيغة لغة/حروف `GAT` الإنجليزي مقابل الكمي.
6. **المحتوى (قرارات ناصف السابقة محفوظة):** «التزم زي الكتاب» للرياضيات والأحياء، وحذف المكرر من المنصف فقط، وعدم رفع 1082 رسمة كمي قبل ثبوت `P079-Q15` حيًا.
