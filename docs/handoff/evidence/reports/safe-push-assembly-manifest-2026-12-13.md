# بيان تجميع الرفع الآمن — فرع سمر (2026-12-13، تحقق 17:08 Asia/Riyadh)

## المشكلة ببساطة
النسخة المحلية في `~/workspace/projects/almeaago` على فرع `samar/fixes-and-journey-acceptance`
لكن رأسها المحلي عند `c371dbaa` (نفس main)، بينما الفرع المرفوع على GitHub متقدم عنه
بالتزامين (`8f821498` إصلاحات CSRF والجولة، `18f62eff` إصلاحات دورة الحياة).
فوق الرأس المحلي كومة غير ملتزمة: 46 ملفًا معدلًا + ملفات جديدة، أغلبها نسخ مطابقة
لما هو مرفوع أصلًا. دفع مباشر من هنا إما يُرفض (غير متقدم) أو يكرر شغلًا مرفوعًا
ويخلط ثلاث دفعات في التزام واحد يصعب على Codex مراجعته.

## الجديد الحقيقي فقط (مقارنة بشجرة الفرع المرفوع، تحقق محلي اليوم)
### التزام 1 — دفعة الأمان D2/D6 (9 ملفات)
- معدل: `internal/identity/application/admin_service.go`
- معدل: `internal/questionbank/application/service.go` + `internal/questionbank/transport/http/handler_test.go`
- معدل: `internal/reporting/repository/postgres/admin_user_directory.go` + `admin_user_directory_test.go`
- جديد: `internal/identity/application/admin_service_directory_redaction_test.go`
- جديد: `internal/questionbank/application/learner_get_access_test.go`
- جديد: `internal/reporting/repository/postgres/admin_user_directory_scope_test.go`
- جديد: `internal/reporting/repository/postgres/admin_user_directory_scope_integration_test.go`

### التزام 2 — شريحة سلسلة المدرسة (3 ملفات)
- معدل: `apps/web/src/features/auth/pages/UsersAdminPage.tsx`
- جديد: `apps/web/src/features/auth/pages/usersAdminPayload.ts` + `usersAdminPayload.test.ts`

### التزام 3 — تقارير الجولات (اختياري، بقرار ناصف)
- `docs/audit/samar/` — 24 ملفًا غير موجودة على الفرع المرفوع حاليًا.

## لا يُعاد رفعها (مطابقة حرفيًا لما على الفرع المرفوع — تحقق بالهاش)
14 ملف اختبار/توثيق غير متتبع محليًا (CSRF، استئناف الاختبار، الباقات، رحلات
real-stack...) كلها مطابقة لنسخها المرفوعة. وبقية الـ46 المعدلة هي نفس محتوى
الالتزامين المرفوعين.

## فحص أسرار
تعديل `.env.example` المحلي يضيف مفاتيح بقيم فارغة فقط (تحقق من الأطوال دون طباعة
القيم) — لا سر فيه. لا يُرفع أصلًا ضمن الالتزامات الثلاثة أعلاه.

## التسلسل الآمن المقترح (يحتاج إذن ناصف بالرفع، وهو معلق أصلًا)
1. نسخة احتياطية من شجرة العمل الحالية قبل أي لمس.
2. الانتقال محليًا إلى رأس الفرع المرفوع `18f62eff` كقاعدة.
3. تطبيق ملفات الالتزامين 1 و2 فقط، التزامًا لكل دفعة، وإعادة تشغيل اختباراتهما
   المتأثرة على القاعدة الجديدة (الأدلة السابقة كانت على قاعدة main).
4. دفع الفرع (fast-forward نظيف) لمراجعة Codex وInstinct؛ لا دمج ولا نشر.
5. تقارير `docs/audit/samar` التزام ثالث منفصل إن وافق ناصف.

## حدود التحقق
تحقق محلي قراءة فقط (git status/diff/hash) في 2026-12-13 ~17:08 Asia/Riyadh؛
لم يُجلب من GitHub في هذا الفحص، فحالة الفرع المرفوع كما في آخر جلب محلي
(`origin/samar/fixes-and-journey-acceptance` = `18f62eff`) — يُعاد الجلب قبل التنفيذ.
