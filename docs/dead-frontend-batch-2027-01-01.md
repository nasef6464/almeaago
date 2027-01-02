# حذف ميت ووصل ضروري — عند e7f7f9a

لا دمج ولا نشر ولا تكلفة ولا أسرار. الحذف كود قابل للرجوع من Git.

## المنهج

خريطة استيراد من `src/main.tsx` (إنتاج) وجذور اختبارات الوحدة وE2E،
ثم بحث بالاسم في `apps/` و`scripts/` و`.github/` و`internal/` و`cmd/`.
المرشحون 12 ملفًا صفرية الوصول إنتاجًا واختبارًا وE2E. حُذف 10 ثبت أن
لها بديلًا حيًا أو أنها alias إعادة تصدير؛ وأُبقي 2 لهما مستهلك اختبار
parity فقط (أدناه) فلا يتحقق شرط «صفر اختبار».

## حُذف (10 ملفات، 1800 سطر)

| الملف | البديل الحي |
|---|---|
| `assessment/components/AiExamGeneratorModal.tsx` + `useAiExamGenerator.ts` | `QuizGeneratorPage`/`useQuizGeneration` على نفس `aiClient.generateAssessment` |
| `organizations/components/ClassReportPanel.tsx` | `TeacherClassroomReportsSection` |
| `organizations/components/ClassSkillsMapPanel.tsx` | `DirectorSkillsRadar` وتقارير المعلم |
| `learning/components/SmartLearningPathWidget.tsx` | `dashboard/SmartPathTab` |
| `reporting/student/StudentMasteryGoalsPanel.tsx` | أهداف `ReportsPage` الحية (`learningClient.goals`) |
| `reporting/student/StudentWeeklyPlanPanel.tsx` | `StudyPlanPage` (`/plan`) |
| `reporting/student/StudentSmartRemediationPanel.tsx` | `StudyPlanPage` وصفحة التدخلات |
| `taxonomy/pages/TaxonomyDisplayEditor.tsx` | `PathSettingsTab` + `TaxonomyPathModal` (نفس الحقول) |
| `support/ChatWidget.tsx` | alias إعادة تصدير؛ `App.tsx` يستورد `ai/components/ChatWidget` مباشرة |

توابع: حارس الرفع الموحد 22→21 مدخلًا (`unifiedUploadGuard.test.ts` كان
المرجع الوحيد لملف محذوف، بالمسار لا بالاستيراد).

## وُصل الضروري: تدخلات مدير المدرسة

المشرف وُصل في e7f7f9a. بقي مدير المدرسة: قسمه داخل اللوحة يعرض
وينقل فقط، والإنشاء والقياس والإكمال في الصفحة المستقلة
`/school-director-dashboard/interventions` بلا أي رابط. أضيف رابط
«إنشاء وقياس التدخلات» في `DirectorInterventionsSection` مشروطًا بـ
`canManage` (`SCHOOL_INTERVENTIONS_MANAGE`)، والقسم نفسه لا يظهر إلا
بـ`SCHOOL_INTERVENTIONS_VIEW` + وحدة `INTERVENTION_CENTER`.
اختبار: `DirectorInterventionsSection.test.ts` (RED قبل، GREEN بعد).

## aliases أُبقيت بدليل (لا حذف لمجرد موت رابط داخلي)

- `/pricing` و`/memberships`: تحويل يحفظ `search` و`#vouchers`→`/redeem`؛
  إعلانات CTA مخزنة قد تشير إليهما (`/pricing` في اختبارات الإعلانات).
- `/results`: يحفظ `attempt/attemptId/view`.
- `/barcode-test` و`/barcode-test/:slug` و`/b/:slug`: جلسات التقييم
  تولّد `/barcode-test/<sessionCode>` حيًا.
- `/quiz/:quizId` و`/category/:pathId/packages|/:subjectId` و`/section/:catId`:
  تحويلات legacy تحفظ السياق.
- أسماء بديلة لصفحات حية (`/schools`، `/quizzes`، `/my-quizzes`،
  `/path|paths/:pathId`، `/course/:courseId`، `/favorites`،
  `/trainer|coach-dashboard`، `/school-director`، `/verify/:code`):
  لا دليل صفر استخدام خارجي (روابط محفوظة/مطبوعة)، وحذفها يكسرها.
  `/favorites?tab=mistakes` و`/verify/...` مستعملان داخليًا فعلًا.

## مفتوح

- ~~`learning/pages/learning-route.ts` و`taxonomy/components/packageScope.ts`~~:
  حُذفا في دفعة إغلاق الغربلة (2027-01-01) بعد إثبات صفر وصول إنتاجي
  (لا مستورد ولا مستعمل لصادراتهما خارج اختباري parity)، وحُذف معهما
  `header-category-route.test.mjs` و`packageScope.test.mjs` وفرع loader
  الميت في `admin-skills-separation.test.mjs`. البدائل الحية:
  `learningRouteSelection.ts` و`pathPackageScope.ts`.
- توابع يتيمة داخل ملفات حية لم تُلمس: سياسة رفع `aiExamSource`
  (مطابقة `quizReference` الحية)، وأنواع `PathDisplayInput`/
  `SubjectDisplayInput`، ودوال/أنواع أسبوعي/علاجي في
  `studentReportDomain.ts`/`studentReportTypes.ts`.
- ملفات صفرية الإنتاج لكن حية في E2E/اختبار أُبقيت:
  `DailySpeedDrillCard/Modal` و`ShareScorecard` و`speed-drill-client`
  و`useInteractiveAnswers` و`rtlMathAudit` و`dailySpeedDrillData`.
