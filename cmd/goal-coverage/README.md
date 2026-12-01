# حساب تغطية مهارات الهدف

أداة تشغيل تجريبي محلي. تقرأ لقطة JSON واحدة من الإدخال القياسي وتخرج التغطية الموزونة وأسباب غياب الدليل عن كل مهارة. الوضع الافتراضي يعمل من اللقطة فقط، والنتيجة مخصصة للمقارنة في الخلفية.

من جذر المستودع في PowerShell:

```powershell
Get-Content -Raw synthetic-goal.json | go run ./cmd/goal-coverage
```

مثال بمهارة واحدة:

```json
{
  "studentId": "synthetic-student",
  "dataRevision": "fixture-1",
  "evaluatedAt": "2026-12-01T12:00:00Z",
  "goal": {
    "id": "synthetic-goal",
    "version": "goal-1",
    "pathId": "path-1",
    "skills": [{"subjectId": "subject-1", "skillId": "skill-1", "weight": 1}]
  },
  "policy": {"version": "test-policy-1", "minimumEvidence": 3, "maxEvidenceAgeDays": 30},
  "evidence": [{
    "studentId": "synthetic-student",
    "pathId": "path-1",
    "subjectId": "subject-1",
    "skillId": "skill-1",
    "eligibleCount": 3,
    "lastEvidenceAt": "2026-11-30T12:00:00Z"
  }]
}
```

- لائحة `goal.skills` هي مجموعة الهدف كاملة، مع وزن كل مهارة. يُرفض الجمع بين مهارة وأبيها ضمن المادة إذا عُرّف `parentSkillId`.
- `evidence` ملخص أدلة مؤهلة وفريدة طبقًا لإصدار السياسة، بصف واحد على الأكثر لكل مهارة في النطاق. يُرفض تكرار الصف ضمن النطاق لاختلافه عن إعادة إرسال إجابة خام، التي يمنعها مصدر الدليل.
- عتبات المثال تجريبية. التغطية وحدها لا تكفي لاتخاذ قرار جاهزية رسمي.

## قراءة تجريبية من PostgreSQL

استخدم لقطة هدف وسياسة اختبار بمعرّفات PostgreSQL، واترك `evidence` فارغة. عيّن `GOAL_COVERAGE_DATABASE_URL` في الطرفية إلى قاعدة الاختبار المعزولة، ثم شغّل:

```powershell
Get-Content -Raw synthetic-goal.json | go run ./cmd/goal-coverage -postgres
```

هذا الوضع للقراءة فقط. يأخذ إجابات الاختبارات والمحاكيات المملوكة للمنصة من نسخ منشورة أو سابقة منشورة، ومحاولات مكتملة دون تكليف أو جلسة. لا يدخل فيه التدريب أو اختبارات المدارس أو الاختبارات الذاتية. لا يُحتسب السؤال بلا رابط مهارة وحيد، ولا يُحتسب نفس السؤال أكثر من مرة لكل مهارة داخل فترة الأدلة. وجود دليل أقدم من الفترة يظهر كدليل قديم عندما تغيب الأدلة الحديثة. معرّف نسخة الهدف والسياسة ومراجعة البيانات مدخلات صريحة من مشغّل التجربة.
