# ADR-0008: دمج بحوث العمليات (Operations Research) للتعلم التكيفي وتكوين الاختبارات والجدولة المدرسية
## Architectural Decision Record: Operations Research & Mathematical Optimization Engine

**التاريخ**: 21 نوفمبر 2026  
**الحالة**: معتمد للتنفيذ المرحلي (Accepted for Phased Implementation)  
**المالك**: منصة المئة (ALMEAA EdTech Architecture)  
**النطاقات المستهدفة**: `internal/assessment`, `internal/learning`, `internal/organizations`  

---

## 1. السياق والمشكلة (Context & Problem Statement)

تعتمد معظم المنصات التعليمية والتقويمية على استعلامات عشوائية أو قواعد ثابتة وبسيطة (Heuristics) لاختيار الأسئلة وتوليد خطط الدراسة، مما يؤدي إلى:
1. **اختبارات غير متوازنة**: اختبارات قد تحتوي على أسئلة مكررة من نفس الفكرة، أو تباين عشوائي في درجات الصعوبة، أو عدم توازن في تمثيل المهارات المعتمدة من المركز الوطني للقياس (قياس).
2. **خطط مذاكرة غير فعالة**: توزيع متساوٍ ساذج لوقت الطالب دون مراعاة وزنه النسبي في الاختبار وفجوات الإتقان الحقيقية.
3. **تعقيد الجدولة المدرسية**: صعوبة توزيع حصص المعلمين وجداول الفصول والتدخلات العلاجية مع تزايد عدد الطلاب إلى الآلاف وتجنب التعارضات الزمانية والمكانية.

---

## 2. القرار المعماري (Architectural Decision)

اعتماد **بحوث العمليات (Operations Research - OR)** ومحركات التحسين الرياضي المقيد (Constraint Programming & Mixed-Integer Linear Programming) كطبقة ذكاء قرار رياضي (Decision Intelligence Layer) مكملة للذكاء الاصطناعي التوليدي، مع دمجها وفق نمط **Modular Monolith** دون الإخلال بـ Stack المنصة الأساسي (Go + PostgreSQL + Redis + React).

---

## 3. مجالات التطبيق الثلاثة في ALMEAA (Core Use Cases)

```mermaid
flowchart TD
    subgraph Data["1. قاعدة البيانات والمدخلات الحقيقية"]
        D1["بنك الأسئلة (15,483 سؤالاً) مع وسوم الصعوبة والوقت"]
        D2["سجلات إتقان الطالب (MasteryEvidence & SkillProgress)"]
        D3["المحددات والقيود (الوقت المتاح، عدد الأسئلة، نسب المهارات)"]
    end

    subgraph OR_Engine["2. محرك بحوث العمليات (Optimization Engine)"]
        O1["Automated Test Assembly (ATA)<br/>تكوين الاختبارات المتوازنة رياضياً"]
        O2["Adaptive Study Planner (Knapsack)<br/>توزيع وقت الطالب لتعظيم درجة التحسن"]
        O3["School Timetabler (CP-SAT)<br/>منع تعارض حصص المعلمين والفصول"]
    end

    subgraph Outputs["3. المخرجات الذكية للمستخدم"]
        R1["اختبار متوازن وفق مواصفات معتمدة ومختبرة"]
        R2["جدول أسبوعي مخصص للطالب لسد نقاط الضعف"]
        R3["جدول مدرسي متوازن خالي من أي تعارضات"]
    end

    Data --> OR_Engine
    OR_Engine --> Outputs
```

### أولاً: تجميع وتكوين الاختبارات الآلي (Automated Test Assembly - ATA)
تحويل عملية اختيار الأسئلة من مجرد عشوائية إلى مسألة برمجة خطية مقيدة:
- **دالة الهدف**: $\max \sum_{i} \text{Relevance}(i, \text{Student}) \times \text{Discrimination}(i)$ (تعظيم ملاءمة السؤال وقدرته التمييزية).
- **القيود الصارمة (Hard Constraints)**:
  1. $\sum x_i = N$ (عدد الأسئلة الإجمالي محدد بدقة).
  2. $\sum_{i \in \text{Skill}_k} x_i = C_k$ (تمثيل كل مهارة فرعية بنسبة مئوية محددة بدقة).
  3. $L_{\text{avg}} - \epsilon \le \frac{\sum d_i x_i}{N} \le L_{\text{avg}} + \epsilon$ (متوسط صعوبة الاختبار مضبوط في نطاق قياس المعياري).
  4. منع التكرار ضمن نافذة تعرض معتمدة؛ 30 يومًا مثال تجريبي.
  5. قيد التجميع (All-or-None): أسئلة القطع القرائية تُجلب كاملة لنفس القطعة أو تُستبعد كاملة.

### ثانياً: تحسين خطة التعلم التكيفي (Adaptive Study Plan - Knapsack Problem)
- طالب لديه وقت محدد أسبوعياً (مثلاً $T = 6$ ساعات).
- **الهدف**: تعظيم قيمة تعليمية تجريبية قابلة للتفسير، لا زيادة مضمونة في درجة الاختبار الرسمي.
- **القيد**: الوقت المستغرق في دراسة الدروس وحل التدريبات $\le T$.
- **الأولوية**: تركز على المهارات التي تمثل وزناً كبيراً في اختبار قياس والتي يعاني فيها الطالب من فجوة إتقان (Low Mastery Score).

### ثالثاً: الجدولة المدرسية والتدخلات العلاجية (School Timetabling & Interventions)
- استخدام نموذج مطابقة القيود (Constraint Satisfaction Problem - CSP) لتوزيع مجموعات التقوية والتدخلات العلاجية للطلاب المتعثرين على المعلمين المتاحين دون أي تضارب زمني.

---

## 4. التكامل التقني في معمارية المنصة (Technical Implementation Strategy)

### المرحلة 1: محرك داخلي خفيف في Go (Native Go Optimizer)
- يُبنى كحزمة داخلية في `internal/assessment/application/optimizer.go`.
- يحل مسائل تجميع الاختبارات السريعة (Automated Test Assembly) عبر خوارزميات حتمية/heuristics ملائمة للمسألة (Knapsack أو Branch-and-Bound عند الجدوى) دون LLM. لا وعد بزمن ثابت؛ قس الزمن والذاكرة والجودة على بيانات تمثيلية وحدد budgets وfallback.

### المرحلة 2: محرك Google OR-Tools عبر Worker منفصل (Async OR Worker)
- للمسائل المعقدة جداً (مثل جدولة مدرسة كاملة تضم 1000 طالب و 50 معلماً، أو تجميع خطة فصل دراسي كامل):
  - تشغيل كود `Google OR-Tools (CP-SAT Solver)` داخل `cmd/worker` أو خدمة مصغرة خفيفة.
  - يستقبل المعطيات والقيود عبر Redis Task Queue، ويقوم المحرك بحساب الحل الرياضي الأمثل ثم تخزينه في جداول PostgreSQL (`study_plans`, `school_interventions`).

---

## 5. خطة التنفيذ المعتمدة (Phased Roadmap)

| الخطوة | التطبيق العملي | النطاق البرمجي | العائد على المنصة |
| :---: | :--- | :--- | :--- |
| **1** | محرك الاختبار المتوازن (Smart Balanced Quiz) | `internal/assessment` | نماذج تستوفي القيود المعتمدة مع تحقق مستقل ومنع التكرار ضمن السياسة؛ لا ادعاء تطابق رسمي دون معيار ودليل |
| **2** | مجدول المذاكرة التكيفي الذكي (Optimal Study Scheduler) | `internal/learning` | خطة دراسة واقعية تحسب للطالب بالضبط كم دقيقة يقضيها في كل مهارة حسب وقته الفعلي |
| **3** | جدولة الفصول والتدخلات المدرسية (School Interventions Matching) | `internal/organizations` | ميزة تنافسية كبرى لمدراء المدارس والمجمعات لإنشاء جداول الدعم بنقرة زر |

---

## 6. قواعد الجودة والأمان (Rules of Engagement)
1. محرك التحسين الرياضي يتخذ قرارات توزيع وجدولة فقط؛ **لا يغير نظام التصحيح الأكاديمي أو حساب درجات الطلاب**.
2. يجب أن يحترم المحرك العزل الصارم للمدارس والصلاحيات (Multi-Tenant Isolation).
3. تغطية المحرك باختبارات وحدة آلية (`optimizer_test.go`) تثبت التزام النتائج بكافة القيود الصارمة (Zero Constraint Violations).

## 7. ترتيب التنفيذ والحدود القياسية — توضيح حاكم
[Masterplan §§4–5,12–14,18](../learning-intelligence/ALMEAA_GLOBAL_IMPLEMENTATION_MASTERPLAN_AR.md) يتبع plan03: تثبيت المنتج ثم قياس موثوق/Shadow G1، رحلة الطالب G2، المدارس G3، الإدارة G4، OR G5، المعايرة G6، pilot واعتماد G7. لا تجاوز للأولوية أو ادعاء تنفيذ. Coverage لا تعني readiness؛ all-wrong/full coverage وتوافق mastery_goals اختباران إلزاميان ضمن G1. لا عتبات غير معايرة.
Readiness current/history بعد جرد الموجود، versioned policy/data_revision، sparse history، لا snapshot لكل قراءة. Bayes/Wilson/n_eff بعد تعريف العناقيد، نتائج القدرات/التحصيلي اختيارية بموافقة ومعايرة مستقلة، حماية المجموعات الصغيرة، CI يمنع Mock كحقيقة، إطلاق متدرج. التفاصيل في Masterplan دون تكرار. Go baseline أولًا؛ OR-Tools CP-SAT عبر worker معزول فقط عند benchmark وحاجة؛ تحقق القيود في Go قبل الحفظ وtimeout/fallback آمن، لا solver في التصحيح ولا تغيير درجات/استحقاقات/نشر تلقائي.
