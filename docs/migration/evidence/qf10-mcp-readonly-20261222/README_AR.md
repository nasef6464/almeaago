# QF-10A — MCP قراءة فقط لبنك الأسئلة (محلي)

**التاريخ:** 22 ديسمبر 2026 — **الفرع:** `feat/qf10-readonly-mcp` — **النوع:** LOCAL REAL (API حقيقي، بلا مفاتيح خارجية).

## ما تم
- خادم MCP محلي عبر stdio: `scripts/mcp/almeaa-questionbank-readonly.mjs` (لا قاعدة بيانات مباشرة، لا كتابة، لا اعتماد).
- ثلاث أدوات قراءة فقط:
  - `search_questions` (scope: `questions:read`) — بحث/فلترة مع ملخصات مختصرة (نص مقطوع 320 حرفًا، بلا بيانات إسناد/مراجعة).
  - `get_question` (scope: `questions:detail:read`) — تفاصيل للمراجعة/التأليف (خيارات/شرح/استراتيجية) مع حذف `reviewerNotes` و`assigned*` و`sourceMeta` و`aiContext` و`revenueSharePercentage`.
  - `get_taxonomy` (scope: `taxonomy:read`) — لقطة التصنيف وما يتبعها من مسارات/مواد/مهارات مختصرة.
- `initialize` + capability discovery + `tools/list` مفلترة حسب `ALMEAA_MCP_SCOPES`؛ `tools/call` لا يسمح بأي أداة خارج scopes.
- الجلسة: كوكي جلسة شخصية عبر `ALMEAA_MCP_SESSION_COOKIE` (الأفضل) أو بريد/كلمة مرور اختباريين. `ALMEAA_MCP_SESSION_MAX_MINUTES` (افتراضي 60).
- حدود: `ALMEAA_MCP_RATE_LIMIT_PER_MINUTE` (افتراضي 30)؛ سجل تدقيق JSONL عبر `ALMEAA_MCP_AUDIT_LOG` (يسجل اسم الأداة والصلاحية والمدة والخطأ، بلا أسرار).

## نتيجة الاختبار
- الأمر: `node scripts/mcp/qf10-readonly-smoke.mjs` (مع `QF10_ADMIN_EMAIL` و`QF10_PASSWORD` و`QF10_EVIDENCE`).
- **22 فحصًا كلها PASS** على API حقيقي: discovery، بحث، تفصيل، تصنيف، Redaction، منع scope، رفض جلسة مفقودة، انتهاء جلسة، حد معدل، وسجل تدقيق (3 صفوف).
- الدليل: [smoke-result.json](smoke-result.json).

## إعداد العميل (مثال)
مثال على ملف إعداد عميل MCP محلي (لا يُحفظ فيه سر): [mcp-config.example.json](mcp-config.example.json).
ضع كوكي جلستك الشخصية في متغير البيئة وقت التشغيل فقط ولا تضعها في git أو المحادثة.

## حدود معلنة
- هذا **ليس خادمًا عامًا** ولا OAuth/PAT من الخادم؛ يعتمد على جلسة المستخدم الحالية. إلغاء الوصول = تسجيل الخروج/إبطال الجلسة أو إيقاف العملية؛ الـscopes تُفرض في إعداد الخادم المحلي (لا توجد مفاتيح scoped مُصدرة من الخادم بعد).
- لا توجد كتابة/معاينة/اعتماد؛ لا SQL؛ لا رفع ملفات. هذه المرحلة قراءة فقط.
- اختبرنا البروتوكول عبر هيكل JSON-RPC حقيقي، ولم نربطه بعد بعميل MCP خارجي (Claude/Cursor) لأن ذلك يتطلب تفويضًا وإعدادًا خارجيًا.
- ما زال مطلوبًا لاحقًا: server-issued scoped tokens، وربط عميل خارجي، ومراجعة أمنية مستقلة قبل أي تفويض كتابة.
