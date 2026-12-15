# أول دفعة أمان (D2/D6): جاهزية تنفيذ — فحص محلي 2026-12-13

الغرض: تقليل زمن البدء بعد اعتماد ناصف وتأكيد الملكية في issue #414، دون تنفيذ أو لمس كود قبل الاعتماد.

## ما تُحقق منه محليًا (2026-12-13 ~16:08 Asia/Riyadh)
- الملفات المرشحة الثلاثة موجودة في النسخة المحلية `~/workspace/projects/almeaago`:
  - `internal/identity/application/admin_service.go`
  - `internal/reporting/repository/postgres/admin_user_directory.go`
  - `internal/questionbank/application/service.go`
- اختبارات قائمة بجانبها يمكن البناء عليها لاختبارات RED/GREEN:
  - `internal/identity/application/admin_service_query_test.go` و`admin_service_mutation_test.go`
  - `internal/reporting/repository/postgres/admin_user_directory_test.go`
  - `internal/questionbank/application/service_test.go`
- مسار قائمة المستخدمين مؤكد في الكود: `GET /admin/users` في `internal/identity/transport/http/handler.go:109` ويصل إلى `ListUsers` عبر `admin_handler.go:57`.
- لا تعديلات محلية غير ملتزمة في الملفات المرشحة الثلاثة، فلا تعارض ظاهر مع شغل سمر المحلي الحالي في هذه الملفات تحديدًا.

## حدود الفحص
- النسخة المحلية عند `c371dbaa` مع تعديلات فرع سمر غير الملتزمة؛ رأس الفرع المرفوع `114381e2` لم يُجلب محليًا هنا، وحالة CI عليه ما زالت غير متحقق منها.
- محاولة قراءة تعليقات #414 عبر موصل GitHub أعادت الصفحة الأولى فقط (تعليقات 2026-12-10)، فلم تُحسم ردود جديدة بعد 09:38 UTC؛ تأكيد الملكية ما زال شرطًا قبل التنفيذ ويُتحقق منه عند التسليم/البدء.
- لم يُنفذ أي إصلاح ولم يُلمس main أو إنتاج.

## تسلسل البدء فور الاعتماد
1. نشر نص القرار الجاهز في #414 وانتظار تأكيد الملكية والملفات من ChatGPT/Codex.
2. اختبار RED لكل خرق (D2: معلم/مشرف بلا إسناد؛ D6: حساب بلا استحقاق) ثم الإصلاح الأصغر ثم GREEN.
3. اختبارات الحزم المتأثرة كاملة، ثم إعادة تجربة حية محلية: معلم ومشرف وطالب وولي ومدير وضيف.
4. رفع على فرع سمر للمراجعة المستقلة (Codex وInstinct)؛ لا دمج ولا نشر دون إذن ناصف.
