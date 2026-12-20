# عقد خارجي تجريبي — غير متصل بالإنتاج
هذه شريحة MCQ مكتوبة فقط، وليست DTO الخادم ولا عقدًا معتمدًا. المثال يستخدم رموزًا وهمية لا يجوز استيرادها. المصدر الحقيقي للتصنيف هو Taxonomy؛ snapshot يصدر من نطاق مصرح ويعاد التحقق منه قبل الحفظ.
## التحويل
clientKey للتتبع المحلي؛ لا يستخدم كهوية سؤال. skillCode يحل إلى UUID واحد داخل snapshot والنطاق؛ لا تخمين. text -> version.textContent؛ options -> version.options [{text}]؛ correctOptionIndex صفرية؛ explanation -> version.explanation؛ presentation -> version.sourceMeta.learnerPresentation؛ source -> sourceMeta بعد تحقق العقد الفعلي. questionCode يولد وفق سياسة الخادم القائمة، لا من AI. pathId/subjectId/skillLinks من التصنيف الموثوق، main واحد. لا يقبل الملف owner أو workflow أو reviewer أو asset IDs.
## تحقق إضافي
JSON Schema لا يثبت صحة الإجابة أو تطابق index مع طول الخيارات أو تفرد clientKey/sourceItemId أو صلاحية المهارة. تحقق منها صراحة، ومن حدود UTF-8 bytes في Go، ومن HTML sanitizer. لا إرسال مباشر إلى import-batches: افحص شروط imageHash وPDF provenance الفعلية، ثم صمم adapter متوافقًا مع الصور القديمة. قسم 1000 إلى دفعات <=100؛ لكل دفعة preflight مطابق ثم commit، واستئناف مستقل، ولا وعد بمعاملة واحدة عبر الدفعات. لا نشر تلقائي.
## القبول
اختبر index خارج الخيارات، مفتاح مكرر، مهارة غير موجودة، snapshot قديم، HTML ضار، Unicode، رفض المعلم للاستيراد الإداري، تغير manifest بعد dry run. لا مكتبات جديدة قبل فحص الموجودة. الحالة SPECIFICATION / UNVERIFIED.
