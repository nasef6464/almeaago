# نتائج التحقق المرجعي
مصدر الكود والاختبارات: فرع design/question-factory-foundation بعد commit 1c7bce0d5e9f10131edae2c6af12b688a2945b6f.
تم استرجاع validator والعينة وملفي الاختبار وتشغيل أجسام الاختبارات الـ13 في JavaScript isolate باستخدام بدائل test/assert وstructuredClone للبيانات JSON وTextEncoder لحساب طول UTF-8. المحاولة الأولى لم تتوفر فيها TextEncoder؛ أعيد التشغيل بالبديل. النتيجة 13/13. ليست نتيجة node --test ولا CI، ولا اختبار متصفح.
الناجح: العينة، snapshot قديم، index خاطئ، تكرار المفاتيح، مهارة مجهولة وحقول ملكية، اتجاه عرض خاطئ، ترتيب الدفعات، مدخلات غير صالحة، UTF-8، إحداثيات المصدر، خيارات فارغة، تجاوز العدد، عدم تعديل المدخلات.
المتبقي: تشغيل Node الأصلي، JSON Schema conformance، browser race/RTL، taxonomy الحقيقي، Go import adapter، PostgreSQL وCI. لا اعتماد إنتاجي. اتبع INTEGRATION_GATES_AR.md.
