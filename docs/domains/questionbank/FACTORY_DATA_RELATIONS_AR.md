# علاقات البيانات — تصميم مرجعي
لا ترحيل جديد في هذه الدفعة. راجع migrations 000020, 000022, 000075 والعقود الفعلية قبل التنفيذ.
```mermaid
erDiagram
 QUESTIONS ||--o{ QUESTION_VERSIONS : versions
 QUESTIONS ||--o{ QUESTION_COLLECTION_MEMBERS : membership
 QUESTION_COLLECTIONS ||--o{ QUESTION_COLLECTION_MEMBERS : contains
 QUESTION_VERSIONS ||--o{ ASSESSMENT_VERSION_QUESTIONS : pinned
 ASSESSMENT_VERSION_QUESTIONS ||--o{ ASSESSMENT_ANSWERS : answered
 QUESTION_VERSIONS ||--o{ MASTERY_EVIDENCE : evidence
 QUESTION_VERSIONS ||--o{ REVIEW_CARDS : review
```
العلاقات منطقية؛ الرسم لا يحل محل تعريفات FK المركبة. الهوية question_id ثابتة، version يثبت المحتوى التاريخي. لا تعديل محاولة قديمة عند نشر نسخة جديدة. المجموعة عضوية وليست نسخة سؤال. السؤال يحتفظ بنطاق التصنيف، والتحقق من المهارات والأدوار في الخادم. ملفات الوسائط في Media/R2، لا base64 في JSON. التكرار: sourceItemID ورمز السؤال وفق العقد الحالي؛ لا رفض مطلق لتكرار الرسم المشترك. لا فهارس جديدة دون EXPLAIN ANALYZE على بيانات اختبار ممثلة.
## اختبار القبول
سؤال واحد في مجموعتين واختبارين؛ محاولة على v1 ثم تحديث v2؛ تحقق أن نتيجة v1 لم تتغير، وأن الاختبار الجديد يختار النسخة وفق سياسته. رفض ربط نطاق مدرسة أخرى. اختبار حذف/أرشفة مع مراجع تاريخية.
