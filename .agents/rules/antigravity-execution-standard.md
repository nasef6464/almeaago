---
trigger: always_on
---

# ALMEAA Permanent Multi-Agent Execution Rule

عند التعاون أو التسليم، اتبع [مهارة ورشة الفريق](../skills/almeaa-team-workshop/SKILL.md) واقرأ [سجل الفريق](../../TEAM_STATUS.md) و[بطاقة التسليم](../../HANDOVER.md).

## المبدأ الحاكم الملزم
المرجع الإلزامي لقواعد التنفيذ لجميع الوكلاء (Antigravity, Codex, DeepSeek) في مستودع `nasef6464/almeaago`:
`docs/engineering/ANTIGRAVITY_EXECUTION_STANDARD_AR.md`

## القواعد الأساسية غير القابلة للتفاوض
1. **منع الفجوة**: لا يعني PASS في Mock أو Typecheck أو Build اكتمال وظيفة. الإغلاق هو سلسلة أدلة كاملة: Legacy contract → UI → exact HTTP payload → Go decoder/auth/application → PostgreSQL → persisted observable effect → negative scenarios → screenshots (390/820/1440 RTL) → exact-head CI.
2. **عزل الوكلاء**: كاتب واحد فقط لكل مجموعة ملفات، وكل مهمة كتابة مستقلة داخل Git Worktree وفرع واضح؛ ممنوع تعديل الملف نفسه بواسطة وكيلين دون مالك واحد واضح.
3. **لا تجاوز لبوابات الأمان**: يُمنع استخدام `|| true` أو إضعاف بوابات الأمان `govulncheck` و`npm audit`.
4. **لا حذف للتأكيدات (Zero Disabled Assertions)**: ممنوع حذف Assertions أو تمديد Timeouts للتغطية على عيب غير مشخص.
5. **منع المساس بالإنتاج**: ممنوع تعديل بيانات الإنتاج، أو النشر للإنتاج، أو تنفيذ أي عمليات مدمرة دون تفويض صريح مستقل.
6. **سياسة Local First / Cloud Last وتفعيل البيئة المحلية**: التزم بقسم `Local First / Cloud Last` في `AGENTS.md` وبروتوكول `docs/engineering/AGENT_LOCAL_ACTIVATION.md`: نفّذ وطوّر واختبر محليًا (Go/React/PostgreSQL/Playwright) قبل الرفع، واجمع الدفعة المختبرة في رفع واحد متماسك، ولا تستنفد CI أو Vercel بتغييرات توثيق أو تجارب غير مختبرة.

## تحميل السياق وتنسيق العمل
ابدأ بـ `AGENTS.md` و`node scripts/engineering/agent-toolchain.mjs resume` و`node scripts/engineering/skill-router.mjs <task>`؛ اقرأ أقسام البروتوكول والمحاور والمهارات اللازمة فقط. وكيل واحد افتراضيًا وأربعة أدوار منطقية عند الحاجة (Main, Backend/DB, Frontend/RTL, Reviewer/QA). لا قراءة كاملة إجبارية ولا تشغيل جماعي. اختبارات مستهدفة أثناء العمل والبوابات المطلوبة قبل الدمج. لا Turbo أو أدوات واسعة الصلاحيات في الإنتاج؛ لا أسرار أو بيانات طلاب في الخدمات الخارجية.
