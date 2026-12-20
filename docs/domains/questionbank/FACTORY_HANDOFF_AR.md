# سجل تسليم موسى — PARTIAL
المرجع الوحيد للتنفيذ ../../migration/03_EXECUTION_AND_HANDOFF_PLAN_AR.md.
الفرع design/question-factory-foundation؛ الأساس 8c7c7ee54712183e52d5bfc3ab01234fd59bdc3f.
الموجود: FACTORY_FOUNDATION_AR.md، FACTORY_UI_SPEC_AR.md، FACTORY_DATA_RELATIONS_AR.md.
لا شهادة تشغيل ولا دمج ولا نشر.
## أول مهمة تنفيذية
شغل agent-toolchain resume/maturity، افحص PRs المفتوحة وملكية الملفات، ثم اقرأ صفحة QuestionBankAdminPage كاملة واختباراتها. استخرج فقط تنقل المصنع باستخدام المكونات الحالية مع حفظ جميع الأفعال. اكتب اختبارًا يفشل أولًا ثم نفذ أقل تعديل. لا تغيّر renderer أو API في نفس الشريحة. تحقق من عدم زيادة طلبات البنك ومن صلاحيات المعلم والإدارة. بعد قبول الشريحة انتقل لعقد التصدير الحقيقي ثم الاستيراد وفق الخطة الموحدة.
## الاستلام
لكل شريحة: الملفات، سبب التعديل، الاختبار، SHA، نتيجة CI، المخاطر، التالي. لا ادعاء PARITY_PROVEN دون الأدلة. حدّث checkpoint والسجلات بعد تنسيق الملكية.
