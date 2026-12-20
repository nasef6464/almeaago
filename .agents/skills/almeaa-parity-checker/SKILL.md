---
name: almeaa-parity-checker
description: >-
  Audits visual, structural, and interaction parity between Legacy (nasef6464/almeaacodax)
  and Target (almeaago). Enforces the zero-redesign rule: Legacy is the 100% authoritative
  visual and functional reference. Detects missing buttons, incorrect padding, altered colors,
  moved navigation, or unlinked handlers.
---

# ALMEAA Parity Checker

## الغرض الحاكم
التأكد من أن كل شاشة أو مكون في `almeaago` يطابق نظيره المعتمد في `nasef6464/almeaacodax/main` بصرياً ووظيفياً، ومنع أي إعادة تصميم غير مصرح بها (وفق `docs/architecture/VISUAL_PARITY_POLICY.md`: أي تغيير مقصود يتطلب تصنيف `INTENTIONALLY_CHANGED`/`PROPOSED` وموافقة صريحة).

## متى تُستدعى هذه المهارة
- قبل إغلاق أي شريحة عمل للواجهات.
- عند مقارنة مكون جديد بالمكون القديم.
- عند التحقق من وجود الأزرار الأصلية وحالات الضغط (Hover, Active, Disabled).

## خطوات العمل الصارمة
1. **تحديد المرجع الأصلي:** فحص ملف المكون أو الصفحة في checkout المرجعي لـ `nasef6464/almeaacodax` (للقراءة فقط) واستخراج:
   - كافة عناصر الـ DOM والـ JSX.
   - ترتيب القوائم والروابط.
   - النصوص العربية الدقيقة وحالات الرسائل الفارغة (Empty states) وحالات التحميل (Loading).
2. **فحص المكون المستهدف في `almeaago`:** فحص الملف المقابل في `apps/web/src/features/...` ومقارنة:
   - الـ Layout والمسافات والـ Breakpoints.
   - وجود كافة الحقول والأزرار وتوصيلها بالـ Handlers المناسبة.
3. **تصنيف الفروقات:**
   - `VERIFIED`: تطابق تام في العناصر والتفاعل.
   - `PARTIAL`: وجود واجهة لكن مع نقص في الروابط أو التفاصيل البصرية.
   - `MISSING`: غياب الشاشة أو عناصر أساسية منها.
   - `BLOCKED`: تعذر المقارنة بسبب عدم توفر البيانات أو الخدمات.
4. **تدقيق المشغل التفاعلي والفيديو التعليمي (Pedagogical Parity):**
   - مطابقة حجب عناصر واجهة YouTube الخارجية ومنع اختراق الماوس (`pointer-events: none`).
   - التحقق من ظهور السؤال التفاعلي في توقيته المحدد وتوقف الفيديو تلقائياً.
   - فحص استعادة الأسئلة المجابة (`answeredQuestionIds`) عبر التحديثات (`Reload`).
   - التحقق من قفل إكمال الدرس إذا بقيت أسئلة إلزامية (`mustPass`) غير مجابة.
   - فحص التراجع التلقائي 15 ثانية (`actionOnFail: 'rewatch'`) عند الخطأ.
5. **منع إعادة التصميم:** أي فرق ناتج عن "تحسين مظهر" غير مصرح به يُرفض فوراً وتتم استعادة التصميم الأصلي.
