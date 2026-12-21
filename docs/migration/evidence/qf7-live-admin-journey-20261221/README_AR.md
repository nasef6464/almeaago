# QF-7A/QF-7B — إثبات رحلة المصنع الحقيقية (أدمن + معلم + طالب)

**التاريخ:** 21 ديسمبر 2026 — **الأساس:** main `1cff6c68` (بعد #612) — **النوع:** REAL LOCAL (بدون اعتراض أي طلب API).

## البيئة

- PostgreSQL 18.6 محلي معزول: `127.0.0.1:55650` / قاعدة `almeaa_qf7_20261221` (89 ترحيلًا + `cmd/seed` قياسي).
- Redis 8.10.1 محلي: `127.0.0.1:56380` (مجلد مؤقت).
- Go API: `127.0.0.1:8080` مع `APP_ENV=test`, `WEB_ORIGIN=http://127.0.0.1:5280`, `COOKIE_SECURE=false`.
- Vite: `127.0.0.1:5280` مع proxy إلى API 8080.
- حسابات تجريبية من seed المحلي فقط (أدمن + معلم)؛ لا أسرار إنتاج ولا بيانات حقيقية.

## ما أثبته الاختبار `apps/web/tests/e2e/question-factory-live.spec.ts`

1. **دخول حقيقي من صفحة /login** بحساب أدمن عبر `POST /api/v1/auth/login` → 200، ثم فتح `/admin-dashboard/questions`.
2. `GET /api/v1/taxonomy/admin/bootstrap` → 200 مع snapshot خادمي `tax-v1-…`.
3. اختيار المسار/المادة النشطين من التصنيف الحقيقي ثم **تصدير حزمة التأليف JSON** من عملية «تصدير الحزمة»؛ snapshot الحزمة = snapshot الخادم.
4. بناء حزمة خارجية من `packageContract.example` (نص/خيارات/شرح/مصدر اصطناعي) برمز سؤال فريد ومهارة حقيقية.
5. رفع الحزمة في «الاستيراد الجماعي» → الـadapter يحوّلها إلى manifest بحقول `sourceMeta` نصية بلا imageHash/pdfPageIndex.
6. `POST /api/v1/questions/import-batches` dry-run → 200 `PASS`، والطلب يحمل `taxonomySnapshot` المطابق.
7. كتابة الدفعة → 201 `IMPORTED` / `inserted=1`، وتظهر رسالة «تم حفظ الدفعة كقيد مراجعة (pending_review)».
8. البحث عن رمز السؤال في بنك الأسئلة → الصف يظهر «بانتظار المراجعة».
9. الاعتماد من زر الاعتماد → `PATCH /api/v1/questions/{id}/workflow` → 200 `workflowStatus=approved`.
10. **إعادة تحميل الصفحة** ثم البحث → الصف يظهر «معتمد»؛ و`GET /api/v1/questions?search=…` يعيد السؤال `approved`.
11. استعلام PostgreSQL مباشر: `workflow_status=approved`, `source_document_code` و`source_item_id` صحيحان، `source_pdf_page_index IS NULL`, `image_hash IS NULL`، إصدار 1، نوع mcq، correct_option_index 1.
12. **دور المعلم:** دخول حقيقي، وصول لتبويب المصنع و«إنشاء سؤال»، وعدم ظهور الاستيراد/التصدير/التحديث، و`GET /api/v1/taxonomy/admin/bootstrap` → 403.

بيانات آخر تشغيل: `questionCode=QUDRAT-QNT-QF7LIVEIM93L-P001-Q01`، `batchId=QF7LIVE-MXXIMA4V`، `taxonomySnapshot` كما في `qf7-live-result.json`.

### دور الطالب (QF-7B)
- تسجيل دخول طالب حقيقي في سياق متصفح مستقل.
- السؤال قبل الاعتماد: `GET /api/v1/questions/{id}` → **404**.
- بعد الاعتماد: نفس الطلب → **200** وتحتوي الاستجابة النص والخيارات فقط، دون `correctOptionIndex` أو `explanation` أو `hint` أو `solvingStrategy`؛ ونص الشرح غير موجود في JSON.
- `GET /api/v1/questions/{id}/staff` للطالب → **403**.

### دور المعلم/المدرسة والفصل (QF-7C)
- **مراجعة:** `GET /api/v1/questions/{id}/staff` للأدمن بعد الاعتماد → **200** ويحتوي `correctOptionIndex=1` و`explanation` («٢ + ٣ = ٥»)، بينما الطالب يحصل على 403.
- **فصل/مدرسة:** المعلم الحقيقي يجلب `teacher-workspace` فيرى مدرسته وفصله، ثم ينشئ `POST /api/v1/questions/classroom-templates` → **201** بعنوان وفصل ونفس `questionId` المعتمد، ويظهر القالب في `GET ...classroom-templates?schoolId=…`.
- **fixture ملاحظة:** `cmd/seed` لا ينشئ teaching assignment؛ أُضيف على قاعدة QF-7 المحلية فقط صف `classes` بكود `QF7-CLASS-1` و`teaching_assignments` نشط للمعلم (school 018f…0001, teacher 018f…0004, subject QNT). لم يُغيّر أي بيانات إنتاج.

## الأدلة

- [qf7-live-imported-pending-review.png](qf7-live-imported-pending-review.png) — بعد كتابة الدفعة (pending_review).
- [qf7-live-approved.png](qf7-live-approved.png) — بعد الاعتماد (رسالة النجاح).
- [qf7-live-approved-reloaded.png](qf7-live-approved-reloaded.png) — بعد إعادة التحميل: الصف «معتمد» والعدّاد 1.
- [qf7-live-result.json](qf7-live-result.json) — نتيجة التشغيل المختصرة.
- [qf7-live-classroom-result.json](qf7-live-classroom-result.json) — أثر قالب الفصل الذي أنشأه المعلم.

## إعادة التشغيل

```powershell
# بعد تجهيز قاعدة محلية جديدة وتشغيل migrations و seed (ALLOW_SEED=true APP_ENV=test)
# وتشغيل Redis محلي وAPI على 8080 مع DATABASE_URL إلى القاعدة نفسها وREDIS_URL إلى Redis:
$env:QF7_LIVE='1'
$env:QF7_ADMIN_EMAIL='<admin seed email>'
$env:QF7_TEACHER_EMAIL='<teacher seed email>'
$env:QF7_STUDENT_EMAIL='<student seed email>'
$env:QF7_PASSWORD='<seed-test-password>'
$env:PLAYWRIGHT_VITE_PORT='5280'
cd apps/web
npx playwright test tests/e2e/question-factory-live.spec.ts --reporter=line --timeout=240000
```

بدون `QF7_LIVE=1` يُتخطى الاختبار (كما في CI العادي)؛ لا يُعد النجاح في وضع mock إثباتًا لهذه الرحلة.

## حدود الإثبات

- هذه الشريحة تغطي رحلة الأدمن من الدخول حتى الاعتماد والاستمرارية، وجزءًا من دور المعلم (RBAC).
- تغطي هذه الجولة الأدمن والمعلم والطالب والمدرسة (عبر teaching assignment) والفصل (classroom template) والمراجعة (staff key + approve). لم تُغطَّ بعد مسارات الذكاء الاصطناعي التي تحتاج مزودًا خارجيًا ولا وسائط R2 الحقيقية (لم يُستخدم upload وسائط هنا).
- لا يُنتج هذا الاختبار محتوى تعليميًا حقيقيًا؛ عينة اصطناعية للتحقق البرمجي فقط.
