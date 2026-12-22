# QF-8 — قبول الأداء والأمان والوصول (محلي)

**التاريخ:** 21 ديسمبر 2026 — **الأساس:** `9a84a94f` — **النوع:** REAL LOCAL (Go API + PostgreSQL + Redis؛ بيانات اصطناعية فقط).

## تحديث 21 ديسمبر — QF-8B: إغلاق الوصول + المحرر السباعي/مكتبة الرسومات

### تدقيق الوصول (axe + لوحة مفاتيح) — قبل/بعد
- الاختبار: `question-factory-accessibility.spec.ts` — 6 شاشات × 3 مقاسات (390×844، 820×1180، 1440×1000) = **21 مسحًا**؛ يتطلب `QF7_LIVE=1`.
- **قبل الإصلاح:** 21 عنصرًا مخالفًا فريدًا (تكراريًا على الشاشات) شملت `color-contrast` على نصوص رمادية صغيرة، و`label` على 9 مربعات اختيار صفوف في بنك الأسئلة، و`scrollable-region-focusable` في جدول البنك عند 390px.
- **بعد الإصلاح:** **0 مخالفات** (كل الشاشات والمقاسات)، و12 محطة Tab لها اسم وصول غير فارغ، ولا أسماء مفقودة.
- الإصلاحات: رفع تباين `text-gray-400` → `text-gray-600` في مكوّنات المصنع، إضافة `aria-label` لكل مربع اختيار صف باسم السؤال، وجعل حاوية الجدول `role="region" aria-label="جدول بنك الأسئلة" tabIndex={0}`.
- النتيجة الخام: [accessibility-audit-after.json](accessibility-audit-after.json). لا يُدّعى تدقيق WCAG يدوي/قارئ شاشة؛ هذا فحص آلي + Tab + أسماء وصول.

### المحرر السباعي ومكتبة الرسومات (أساس QF-6C/QF-3)
- أُضيف فهرس تنقل للأقسام السبعة: التصنيف والهوية، المحتوى العلمي، الاختيارات والإجابة، الشرح والتلميحات، إعدادات العرض، المصدر والذكاء الاصطناعي، التحقق والمعاينة (المعاينة القائمة أصبحت داخل قسم مربوط).
- عُرضت الحقول التي كانت مدعومة في الحالة/العقد ولكن لم تكن لها واجهة: مستوى الصعوبة، نوع الاختبار، المصدر، التلميح، نص AI القابل للقراءة، وصف الرسم للذكاء الاصطناعي، ومفتاحا إظهار سياق AI/الشرح الصوتي وملاحظات صوتية — عبر نفس `QuestionCreateState` و`buildQuestionCreatePayload` دون منطق مكرر.
- أُضيفت مكتبة رسومات مستقلة `QuestionFigureLibrary.tsx` بسبعة قوالب علمية (مثلث، دائرة، مستطيل، متوازيان، خط أعداد، محاور، دائرة كهربائية) تعيد استخدام `renderFigureTemplateSvg`، وتحوّل SVG إلى PNG في المتصفح ثم تمرّر الناتج لنفس مسار التحقق والرفع `handleInsertDrawing`.
- تم فصل فهرس الأقسام (`QuestionEditorSectionNav`) وقسم المصدر/AI (`QuestionSourceAiSection`) وحقول الصعوبة/التلميح (`QuestionAuthoringMetadataFields`) إلى مكوّنات مستقلة. ما زال عملًا مستقبليًا: فصل بقية الحقول إلى مكوّنات لكل قسم، وتوسيع محرر القوالب لتحرير قيم الأضلاع/الزوايا لا الاختيار من قوالب جاهزة.

### R2 الحقيقي — كان محجوبًا ثم تم حله في QF-8C
- لا توجد `R2_*` في بيئة التشغيل المحلية (المتغيرات تُقرأ من env فقط؛ لا شاشة إدارة تخزين في المنصة). استدعاء حقيقي لـ`POST /api/v1/media/uploads/presign` أعاد **503 `Media provider unavailable`** (لا رفع فعلي ولا مفاتيح).
- **تحديث QF-8C:** تم تشغيل R2 الحقيقي بنجاح (run 50895933767) عبر GitHub Actions باستخدام الأسرار الموجودة: PresignPut→PUT 200→Head→PresignGet→Public URL 200 ثم حذف الكائن. التفاصيل في [../qf8c-r2-live/README_AR.md](../qf8c-r2-live/README_AR.md) و[r2-live-smoke.json](../qf8c-r2-live/r2-live-smoke.json). وغُطّيت لاحقًا دورة API الكاملة (presign→PUT→complete→asset) عبر PostgreSQL في QF-8D (run 50962486710، evidence/qf8d-r2-media-api). الدليل السابق محفوظ في [r2-readiness.json](r2-readiness.json).

## 1) قياس الأداء — `scripts/performance/qf8-import-benchmark.mjs`

البيئة: PostgreSQL محلي معزول `127.0.0.1:55650/almeaa_qf8_perf_20261221` (89 migrations + seed)، Redis 56380، Go API 8080 (log warn)، Vite غير مطلوب للقياس.

| الحجم | إجمالي الوقت | throughput | dry-run p95 | write p95 | قراءة أول صفحة p50 |
|---|---:|---:|---:|---:|---:|
| 100 | 1,039 ms | 96/s | 498.5 ms | 537.2 ms | 12.5 ms |
| 1,000 | 9,536 ms | 105/s | 223.3 ms | 1,291.1 ms | 23.9 ms |
| 10,000 | 96,445 ms | 104/s | 483.4 ms | 1,108.2 ms | 178.2 ms |

- 100/1000/10000 عبر دفعات 100 (1/10/100 دفعة؛ dry-run ثم write لكل دفعة).
- إجمالي 240 طلب HTTP و11,100 سؤالًا مُدرجًا في سيناريو القياس (`benchmark-result.json`).
- إجمالي الصفوف بعد تشغيل smoke إضافي 100 سؤال: 11,200؛ PostgreSQL شغل 59,061,951 بايت وقت القياس؛ RSS للـAPI: 17.4MB قبل → 73.1MB بعد؛ xact_commit: 124 → 2,596 (Δ 2,472).
- حدّ المعرفة: هذا قياس محلي بجهاز واحد وليس SLA/إنتاج؛ لم نلتقط p99 ولم نجرِ EXPLAIN لكل استعلام. النتيجة الخام: [benchmark-result.json](benchmark-result.json) والملخص: [qf8-acceptance-summary.json](qf8-acceptance-summary.json).

## 2) الأمان والصلاحيات (اختبار حي)

- snapshot قديم عبر HTTP حقيقي على `/api/v1/questions/import-batches` → **400 INVALID** مع `TAXONOMY_SNAPSHOT_MISMATCH`.
- الطالب: السؤال قبل الاعتماد 404، بعده 200 بلا مفتاح/شرح/تلميح/استراتيجية، و`/staff` = 403.
- المعلم: `admin/bootstrap` = 403، وعمليات الأدمن مخفية، و`إنشاء سؤال` متاح.
- المراجع (أدمن): `/staff` = 200 ويعرض `correctOptionIndex` والشرح.
- عيّنة الـresult: `qf7-live-result.json` (staleSnapshotStatus=400, pendingLearnerStatus=404, approvedLearnerStatus=200, studentStaffStatus=403, reviewerStaffStatus=200).

## 3) الوصول والاستجابة (اختبار حي)

- 390×844 / 820×1180 / 1440×900 على بيانات حقيقية: لا تجاوز أفقي (`scrollWidth <= innerWidth + 1`).
- تبويبات RTL تستجيب لسهم لوحة المفاتيح (بنك → مصنع) مع `aria-selected`.
- الأسماء/التسميات العربية تُستخدم كمحددات وصول في رحلة الأدمن/المعلم/الطالب.
- ملاحظة: هذا فحص انحدار آلي محدود؛ لا يُعد شهادة WCAG 2.2 AA كاملة (لم يُجرَ تدقيق بشري متخصص/قارئ شاشة).

## 4) الحدود الخارجية — بدائل محلية

- **تخزين الوسائط:** `TestImportHTTPMediaEndToEndPostgres` PASS — 13.18s، عبر local object-store stub + HTTP/PostgreSQL حقيقيين (لا R2 سحابي).
- **الذكاء الاصطناعي:** `go test ./internal/ai/...` PASS مع المزوّدات/الـfakes المحلية القائمة؛ لم يُجرَ اتصال بمزود مدفوع ولا اختبار UI AI كامل. هذا حدّ بيئي معلن وليس فشلًا وظيفيًا.

## 5) الاعتماد

- الأدوار المحلية مغطاة باختبار حي zero-mock: `question-factory-live.spec.ts` — 2/2 PASS (1.3m) على `9a84a94f` (والنسخة المبنية من API على نفس الأساس).
- بوابات المصنع: unit 235، lint، architecture، وحوكمة السجلات. `npm test`/CI تُثبت بقية الاختبارات الوهمية بينما يُتخطى اختبار LIVE دون `QF7_LIVE=1`.
- القرار: **QF-8 مقبول محليًا في حدود ما هو قابل للاختبار**؛ يبقى AI provider حقيقي/R2 سحابي وWCAG اليدوي وتدقيق إنتاج خارج النطاق.

## إعادة التشغيل
```powershell
# DB: almeaa_qf8_perf_20261221 (migrate+seed) وAPI 8080/Redis 56380
$env:QF8_ADMIN_EMAIL="<seed admin email>"
$env:QF8_PASSWORD="<seed password>"
node scripts/performance/qf8-import-benchmark.mjs
# الاختبار الحي (على QF-7 DB مع fixture الفصل الموثق):
$env:QF7_LIVE="1"; $env:QF7_ADMIN_EMAIL="..."; $env:QF7_TEACHER_EMAIL="..."; $env:QF7_STUDENT_EMAIL="..."; $env:QF7_PASSWORD="..."
cd apps/web; $env:PLAYWRIGHT_VITE_PORT="5280"; npx playwright test tests/e2e/question-factory-live.spec.ts --timeout=240000
```
