# QF-11 WIP — إدارة مفاتيح AI متعددة داخل AI Admin

**الحالة:** WIP غير مكتمل — لا يُدمج كما هو، وليس له أثر مستخدم بعد.
**الفرع:** `feat/qf11-ai-multi-keys` — **الأساس:** `566b3fecc7247c00d9b4f06f4cf8e547a98b2897` (main).
**التاريخ:** 22 ديسمبر 2026 — **المالك:** deepseek.

## الهدف
إضافة أكثر من مفتاح API لنفس المزوّد (خصوصًا Gemini) من **نفس شاشة AI Admin** `/admin-dashboard/ai` و**نفس API** `/api/v1/ai/admin/providers`، والتدوير تلقائيًا عند نفاد/رفض المفتاح الحالي، من دون صفحة أو إدارة موازية.

## المُنفَّذ حتى الآن (WIP فقط)
- `migrations/000093_ai_provider_credentials.up.sql`: جدول `ai_provider_credentials` (UUID, provider, label, encrypted_key, key_hint, priority, enabled, failure_count, last_error, cooldown_until, timestamps, created_by) + فهارس + ترقية موديل Gemini الافتراضي إلى `gemini-3.1-flash-lite` (لأن 2.5-flash لم يعد متاحًا للحسابات الجديدة).
- `internal/ai/credential/secretbox.go`: AES-256-GCM مع AAD = اسم المزوّد.
- `internal/ai/repository/postgres/provider_credentials.go`: list/create/update/delete + audit + record success/failure. لا يخزّن/يسجل المفتاح الصريح.
- `internal/ai/application/provider_credentials.go`: تحقق إداري، add/list/update/delete، إحصاءات، providerReady، attempts، تدوير عبر المفاتيح النشطة وتهدئة 429 (30 دقيقة) و401/403 (24 ساعة).
- `internal/ai/application/service.go`: سلسلة المزوّدين تستدعي مساعد التدوير الجديد.
- `internal/ai/domain/provider.go`: أنواع credential + حقول مؤقتة وآلية (لا تُعرض عبر HTTP).

## ما لم يُنفَّذ بعد (مطلوب لإكمال الميزة)
1. **ربط الإعدادات:** إضافة `AI_KEY_ENCRYPTION_KEY` إلى config + إنشاء Box في `cmd/api/main.go` واستدعاء `aiService.WithProviderCredentials(aiRepository, box)`.
2. **دعم المفتاح داخل عميل المزوّد:** `internal/ai/provider/client.go` ما زال يستخدم env فقط؛ يجب أن يستخدم `setting.CredentialSecret` عند وجوده (Gemini + OpenAI-compatible + multimodal).
3. **HTTP endpoints:** `GET/POST /api/v1/ai/admin/providers/{provider}/credentials` و`PATCH/DELETE .../{credentialId}` في handler/router، مع CSRF/صلاحية admin/tabular presenter بلا ciphertext.
4. **إدارة/admin:** تحديث `AdminProviders` / `UpdateProvider` / `TestProvider` / `ResetCircuitBreakers` لاستخدام المخزن والعدّادات و`providerReady`.
5. **مسار التوليد:** `assessment_generator.go` لا يزال يستدعي `CallMultimodal` مباشرة.
6. **الواجهة:** `ai-types.ts` / `ai-client.ts` / `AiAdminPage.tsx` (إضافة/تعديل/تعطيل/حذف المفاتيح، الحالة/التهدئة، إظهار آخر 4 فقط). لم يُبدأ.
7. **الاختبارات:** لا اختبارات جديدة بعد للمفاتيح/التدوير/التشفير ولا migration up/down ولا E2E. اختبارات AI الحالية تمر لأن الميزة غير مربوطة بعد.

## تحقق محلي
- `gofmt` ثم `go test ./internal/ai/...` **PASS** (اختبارات قائمة فقط؛ لا تثبت الميزة).
- **تم اختبار Gemini الحقيقي على main القديم (env)**: بعد تحويل الموديل إلى `gemini-3.1-flash-lite` نجح test المزوّد (200، `OK`). لم يُختبر بعد مسار question-assistant كاملًا ولا التدوير متعدد المفاتيح.
- تحذير: المفتاح الذي أرسله المالك ظهر في المحادثة (مكشوف)؛ يجب تدويره. لم يُكتب في git، وملف الاختبار المؤقت حُذف.

## ملفات التغيير
`git diff --stat origin/main...HEAD` — ومرفق patch كامل خارج المستودع في حزمة التسليم.

## أول خطوة للمستلم
أكمل البنود 1–3 أعلاه ثم اختبار unit لمزوّد يدعم credential override، وبعدها الواجهة والـE2E. **لا يظهر أي فرق للمستخدم على main الآن.**
