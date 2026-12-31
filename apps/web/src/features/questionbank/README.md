# صيانة محرر الأسئلة

ابدأ من الصف الذي يصف المشكلة. المسارات نسبية لمجلد هذا الدليل.

| أين تظهر المشكلة؟ | ابدأ هنا | اختبار مرتبط |
| --- | --- | --- |
| رقم تغيّر أثناء الكتابة أو بعد تبديل اللغة | [إدخال الأرقام](utils/questionDigitInput.ts) | [حفظ الأرقام الأصلية](utils/questionDigitInput.test.ts) |
| اتجاه السؤال أو شكل الأرقام في المعاينة وعند الطالب | [سياسة العرض](../../shared/questionPresentation.ts) و[عرض المحتوى](../../shared/components/QuestionRichContent.tsx) | [اللغة والاتجاه](../../shared/questionPresentation.test.ts) |
| أزرار النص والجداول في السؤال والاختيارات والشرح | [شريط الأدوات](components/QuestionTextTools.tsx) و[عمليات التنسيق](utils/questionTextEditing.ts) | [تحرير النص والجداول](utils/questionTextEditing.test.ts) |
| موضع الإدراج أو التراجع أو اختيار الحقل النشط | [ربط الحقول](hooks/useRichQuestionFields.ts) | [التأليف والحفظ](../../../tests/e2e/question-rich-authoring-live.spec.ts) |
| خانة في نافذة المعادلة أو ناتج قالبها | [النافذة](components/QuestionFormulaComposer.tsx) و[القوالب وحدود المعادلة](utils/questionFormulaComposer.ts) | [القوالب](utils/questionFormulaComposer.test.ts) |
| اختفاء اختيار أو تغيّر ترتيب الصور عند حفظ تعديل | [فحص الإصدار قبل الحفظ](utils/questionAuthoringSaveCheck.ts) | [خيارات الإصدار](utils/questionAuthoringSaveCheck.test.ts) |
| أزرار الرسم والألوان والسُّمك | [شريط الرسم](components/DrawingToolbar.tsx) | [تجربة الرسم](../../../tests/e2e/drawing-labels.spec.ts) |
| شكل المثلث أو اتجاه الخط في اللوحة والصورة | [رسم الأشكال](utils/figureAuthoring/figureGeometry.ts) | [اتجاه المثلث](../../../tests/e2e/drawing-labels.spec.ts) |
| حركة المؤشر أو الشبكة أو لصق صورة | [أحداث اللوحة](components/QuestionDrawingPad.tsx) و[إحداثيات اللوحة](components/questionCanvas.ts) | [تحرير الرسم](../../../tests/e2e/question-drawing-authoring-live.spec.ts) |
| موضع النص أو المعادلة على الرسم | [طبقة التسميات](components/DrawingLabelLayer.tsx) | [التسميات والتصدير](../../../tests/e2e/drawing-labels.spec.ts) |
| الصورة النهائية بيضاء أو الخط غير ظاهر | [تصدير الصورة](utils/figureAuthoring/figureRaster.ts) | [فحص البكسلات](../../../tests/e2e/drawing-labels.spec.ts) |
| ملف الرسم لا يفتح أو لا يُنزَّل | [قراءة وتنزيل الملف](utils/figureAuthoring/figureFiles.ts) و[بنية المصدر](utils/figureAuthoring/figureScene.ts) | [سلامة المصدر](utils/figureAuthoring/figureScene.test.ts) |
| استعادة الرسم بعد إغلاق المتصفح | [التخزين المؤقت والحفظ على الخادم](utils/figureAuthoring/figureSourceStore.ts) و[طلبات الخادم](api/questionbank-client.ts) | [الملفات والذاكرة المحلية](utils/figureAuthoring/figureSourceStore.test.ts) |

## التحقق بعد التعديل

شغّل الاختبار المرتبط فقط أثناء التطوير من مجلد `apps/web` مع تثبيت تبعيات المشروع. مثال لاختبار إدخال الأرقام وفحص المتصفح للرسم على الترتيب

```sh
node --experimental-strip-types --test src/features/questionbank/utils/questionDigitInput.test.ts
npx playwright test tests/e2e/drawing-labels.spec.ts --project=chromium
```

اختبارات `live` تحتاج بيئة اختبار معزولة. للتحقق من الحفظ الدائم افتح جلسة متصفح جديدة واسترجع الرسم من الخادم، ثم عدّل عنصرًا واحفظه وافتحه مرة أخرى. نجاح اختبار الذاكرة المحلية وحده لا يثبت الحفظ الدائم.

تستخدم اللوحة والصورة المصدّرة دالة رسم الأشكال نفسها. حافظ على إحداثيات الرسم عند تغيير لغة التسميات. يظل مصدر الرسم القابل للتحرير منفصلًا عن الصورة التي يراها الطالب.
