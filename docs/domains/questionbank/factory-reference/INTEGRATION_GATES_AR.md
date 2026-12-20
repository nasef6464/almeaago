# بوابات التكامل — غير منفذة
## تشغيل المرجع
من جذر المستودع: node --test docs/domains/questionbank/factory-reference/validate-package*.test.mjs
لتجربة HTML محليًا: cd docs/domains/questionbank/factory-reference ثم python3 -m http.server 8765 --bind 127.0.0.1 ثم افتح http://127.0.0.1:8765/prototype.html. لا تنشره للعامة.
## ترتيب العمل
1. تحقق من أحدث main وPRs وملكية الملفات وأوامر resume/maturity. لا تنقل المرجع إلى production مباشرة.
2. اقرأ taxonomy bootstrap وquestionbank-client والعقود المركبة. أثبت إمكانية استخراج scope حقيقي دون بيانات شخصية. استبدل snapshot التجريبي بمرجع مصرح؛ تحقق من التغير في الخادم.
3. اختبر شروط import_service كاملة، خصوصًا provenance والصور، قبل بناء adapter للأسئلة المكتوبة. لا تختلق imageHash أو إحداثيات PDF. لا تغيير في preflight أو صلاحياته.
4. اربط React بالمكونات الحالية وQuestionRichContent. لا تنقل HTML التجريبي أو fetch الخاص بالعينة إلى التطبيق. حافظ على shared/api/http. عالج سباق قراءة الملف وتغيير المسودة، وحدود حجم الملف، والتعريب.
5. اختبر dry-run ثم commit في PostgreSQL معزول، إعادة المحاولة، انتهاء preflight، رفض تغيير manifest، صلاحيات المدرسة والمعلم، rollback، الإصدارات التاريخية.
6. اختبر RTL والرياضيات والرسوم وغياب الإجابة في learner DTO قبل التسليم. تحقق من XSS عبر sanitizer الفعلي؛ validator المحلي ليس sanitizer.
## حالة الأدلة
المرجع والاختبارات مكتوبة على الفرع؛ لم يتم تشغيلها في هذه الجولة. لا تكامل إنتاجي ولا اعتماد. حدود 1000 سؤال و5 MiB في الماكيت مقترحات تحتاج قياسًا. سجل النتائج exact-head في السجلات المعتمدة بعد تنسيق الملكية.
