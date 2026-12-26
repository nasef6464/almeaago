import { apiFetch } from '../../../../shared/api/http';
import { useEffect, useState, useMemo } from 'react';
import { assessmentClient } from '../../../assessment/api/assessment-client';
import type { PracticeFeedbackMode, QuestionSummary as AssessmentBankQuestion } from '../../../assessment/api/assessment-types';
import { contentClient } from '../../../content/api/content-client';
import type { TaxonomyPath, TaxonomySkill, TaxonomySubject } from '../../../content/api/content-types';
import { resolveTeacherComposeScope } from '../supervisorTestsManagerLogic';
import type { SupervisorTestsScope } from './supervisorTestsTypes';
import type { SupervisorUiState } from './useSupervisorUiState';
import { createUuid } from './supervisorTestsUtils';

export type SupervisorComposeState = ReturnType<typeof useSupervisorComposeState>;

export function useSupervisorComposeState(scope: SupervisorTestsScope, ui: SupervisorUiState) {
  const { schoolId, roleMode, teacherAssignments, directSchoolDraft } = scope;
  const { setReloadTick, setFeedback, composeModalOpen, setComposeModalOpen, getCsrf, user } = ui;

  const [taxonomyPaths, setTaxonomyPaths] = useState<TaxonomyPath[]>([]);

  const [taxonomySubjects, setTaxonomySubjects] = useState<TaxonomySubject[]>([]);

  const [taxonomySkills, setTaxonomySkills] = useState<TaxonomySkill[]>([]);

  const [taxonomyLoading, setTaxonomyLoading] = useState(false);

  const [composePathId, setComposePathId] = useState('');

  const [composeSubjectId, setComposeSubjectId] = useState('');

  const [composeCount, setComposeCount] = useState(15);

  const [composeDuration, setComposeDuration] = useState(45);

  const [composeDifficulty, setComposeDifficulty] = useState<'all' | 'easy' | 'medium' | 'hard'>('all');

  const [composeTitle, setComposeTitle] = useState(
      roleMode === 'teacher' ? 'اختبار صفي مقترح من معلم المادة' : 'اختبار تشخيصي مقترح من المشرف التربوي'
    );

  const [composeKind, setComposeKind] = useState<'normal' | 'mock' | 'drill'>('normal');
  const [composeFeedbackMode, setComposeFeedbackMode] = useState<PracticeFeedbackMode>('after_submission');

  useEffect(() => {
    if (!composeModalOpen) setComposeFeedbackMode('after_submission');
  }, [composeModalOpen]);

  const [composeTargetClass, setComposeTargetClass] = useState<string>('all');

  const [availableComposeQuestions, setAvailableComposeQuestions] = useState<AssessmentBankQuestion[]>([]);

  const [selectedComposeQuestionIds, setSelectedComposeQuestionIds] = useState<string[]>([]);

  const [composeQuestionsLoading, setComposeQuestionsLoading] = useState(false);

  const [composeError, setComposeError] = useState('');

  const [savingCompose, setSavingCompose] = useState(false);

  const teacherAssignmentKey = teacherAssignments
      .map((assignment) => (assignment.subjectId || '').trim())
      .join('|');

  const teacherScope = useMemo(
      () => resolveTeacherComposeScope(teacherAssignments, taxonomyPaths, taxonomySubjects),
      [teacherAssignmentKey, taxonomyPaths, taxonomySubjects],
    );

  const pathOptions = roleMode === 'teacher' ? teacherScope.pathOptions : taxonomyPaths;

  const subjectOptions = roleMode === 'teacher' ? teacherScope.subjectOptions : taxonomySubjects;

  const teacherHasNoAssignment =
      roleMode === 'teacher' && taxonomySubjects.length > 0 && !teacherScope.hasAssignment;

  useEffect(() => {
      const controller = new AbortController();
      contentClient
        .taxonomyCore(controller.signal)
        .then((core) => {
          if (controller.signal.aborted) return;
          setTaxonomyPaths(core.paths || []);
          setTaxonomySubjects(core.subjects || []);
          if (roleMode !== 'teacher') {
            setComposePathId((prev) => prev || core.paths?.[0]?.id || '');
          }
        })
        .catch(() => {
          // filter dropdowns remain usable with empty taxonomy
        });
      return () => controller.abort();
    }, [roleMode]);

  useEffect(() => {
      if (!composeModalOpen) return;
      if (taxonomyPaths.length > 0 && taxonomySubjects.length > 0 && taxonomySkills.length > 0) return;
      const controller = new AbortController();
      setTaxonomyLoading(true);
      contentClient
        .taxonomyFull(controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setTaxonomyPaths(res.paths || []);
          setTaxonomySubjects(res.subjects || []);
          setTaxonomySkills(res.skills || []);
          if (roleMode !== 'teacher' && !composePathId && res.paths?.[0]?.id) {
            setComposePathId(res.paths[0].id);
          }
        })
        .catch(async () => {
          if (controller.signal.aborted) return;
          try {
            const core = await contentClient.taxonomyCore(controller.signal);
            if (controller.signal.aborted) return;
            setTaxonomyPaths(core.paths || []);
            setTaxonomySubjects(core.subjects || []);
            if (roleMode !== 'teacher' && !composePathId && core.paths?.[0]?.id) {
              setComposePathId(core.paths[0].id);
            }
          } catch {
            // handled gracefully in compose modal
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setTaxonomyLoading(false);
        });
      return () => controller.abort();
    }, [composeModalOpen, taxonomyPaths.length, taxonomySubjects.length, taxonomySkills.length, composePathId, roleMode]);

  const composeFilteredSubjects = useMemo(
      () => subjectOptions.filter((s) => !composePathId || s.pathId === composePathId),
      [subjectOptions, composePathId],
    );

  useEffect(() => {
      if (roleMode !== 'teacher' || !teacherScope.hasAssignment) return;
      const valid = teacherScope.subjectOptions.some(
        (subject) => subject.id === composeSubjectId && subject.pathId === composePathId,
      );
      if (!valid) {
        setComposePathId(teacherScope.defaultPathId);
        setComposeSubjectId(teacherScope.defaultSubjectId);
      }
    }, [roleMode, teacherScope, composePathId, composeSubjectId]);

  useEffect(() => {
      if (composeFilteredSubjects.length > 0 && !composeFilteredSubjects.some((s) => s.id === composeSubjectId)) {
        setComposeSubjectId(composeFilteredSubjects[0].id);
      }
    }, [composeFilteredSubjects, composeSubjectId]);

  useEffect(() => {
      if (!composeModalOpen || !composePathId || !composeSubjectId) {
        setAvailableComposeQuestions([]);
        setSelectedComposeQuestionIds([]);
        return;
      }
      if (
        roleMode === 'teacher' &&
        !teacherScope.subjectOptions.some((subject) => subject.id === composeSubjectId && subject.pathId === composePathId)
      ) {
        // Never ask the picker for a subject outside the assignment.
        setAvailableComposeQuestions([]);
        setSelectedComposeQuestionIds([]);
        return;
      }
      const controller = new AbortController();
      setComposeQuestionsLoading(true);
      setComposeError('');
      assessmentClient
        .questions(
          composePathId,
          composeSubjectId,
          '',
          composeDifficulty === 'all' ? undefined : composeDifficulty,
          50,
          controller.signal,
          1,
          undefined,
          roleMode !== 'teacher' ? schoolId : undefined,
        )
        .then((page) => {
          if (controller.signal.aborted) return;
          const items = (page.items || []).filter(q =>
            !directSchoolDraft || roleMode !== 'teacher' || q.ownerType !== 'school' || q.ownerId === schoolId,
          );
          setAvailableComposeQuestions(items);
          setSelectedComposeQuestionIds(items.slice(0, composeCount).map((q) => q.id));
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          setAvailableComposeQuestions([]);
          setSelectedComposeQuestionIds([]);
          setComposeError(err instanceof Error ? err.message : 'تعذر تحميل الأسئلة المعتمدة.');
        })
        .finally(() => {
          if (!controller.signal.aborted) setComposeQuestionsLoading(false);
        });
      return () => controller.abort();
    }, [composeModalOpen, composePathId, composeSubjectId, composeDifficulty, composeCount, roleMode, schoolId, teacherScope, directSchoolDraft]);

  const handleComposeSave = async () => {
      if (savingCompose) return;
      setComposeError('');
      if (!composeTitle.trim() || composeTitle.trim().length < 2) {
        setComposeError('أدخل عنوانًا صالحًا للاختبار.');
        return;
      }
      if (roleMode !== 'teacher' && !schoolId) {
        setComposeError('يرجى تحديد المدرسة أولاً.');
        return;
      }
      if (teacherHasNoAssignment) {
        setComposeError('لا يوجد إسناد مادة لحسابك في هذه المدرسة؛ تواصل مع إدارة المدرسة لإسناد مادة إليك أولًا.');
        return;
      }
      if (!composePathId || !composeSubjectId) {
        setComposeError('اختر المسار والمادة الدراسية.');
        return;
      }
      if (
        roleMode === 'teacher' &&
        !teacherScope.subjectOptions.some((subject) => subject.id === composeSubjectId && subject.pathId === composePathId)
      ) {
        setComposeError('المادة المختارة خارج إسنادك في هذه المدرسة؛ اختر مادة مسندة إليك.');
        return;
      }
      if (selectedComposeQuestionIds.length === 0) {
        setComposeError('اختر سؤالًا معتمدًا واحدًا على الأقل من بنك الأسئلة.');
        return;
      }
      setSavingCompose(true);
      let createdId = '';
      let activeCsrf = '';
      try {
        const csrf = await getCsrf();
        if (!csrf) throw new Error('تعذر التحقق من الجلسة؛ حاول تسجيل الدخول مجددًا.');
        activeCsrf = csrf;
        const isMock = composeKind === 'mock' && roleMode !== 'teacher';
        const selectedQuestions = selectedComposeQuestionIds
          .map((id) => availableComposeQuestions.find((q) => q.id === id))
          .filter((q): q is AssessmentBankQuestion => Boolean(q));
        const sectionId = isMock ? createUuid() : '';
        const createdRes = await assessmentClient.create(
          {
            code: `${roleMode === 'teacher' ? 'TCH' : 'SUP'}-${Date.now().toString(36).toUpperCase()}`,
            ownerType: roleMode === 'teacher' ? 'teacher' : 'school',
            ownerUserId: roleMode === 'teacher' ? (user?.id || '') : '',
            ownerSchoolId: roleMode === 'teacher' ? '' : (schoolId || ''),
            assignedTeacherId: roleMode === 'teacher' ? (user?.id || '') : '',
            schoolDraftSchoolId: directSchoolDraft && roleMode === 'teacher' ? schoolId : undefined,
            isVisible: !directSchoolDraft && roleMode !== 'teacher',
            version: {
              version: 1,
              accessType: 'private',
              title: composeTitle.trim(),
              description: '',
              pathId: composePathId,
              subjectId: isMock ? '' : composeSubjectId,
              kind: isMock ? 'mock' : 'normal',
              normalMode: isMock ? '' : composeKind === 'drill' ? 'practice' : 'exam',
              practiceFeedbackMode: !isMock && composeKind === 'drill' ? composeFeedbackMode : 'after_submission',
              showExplanations: true,
              showAnswers: true,
              showResultsReport: true,
              returnToSourceOnFinish: true,
              maxAttempts: 2,
              passingScore: 60,
              timeLimitSeconds: composeDuration > 0 ? composeDuration * 60 : null,
              randomizeQuestions: true,
              randomizeOptions: false,
              showProgressBar: true,
              requireAnswerBeforeNext: false,
              allowQuestionReview: true,
              optionLayout: 'auto',
              mockCategory: isMock ? 'qudrat' : '',
              mockTargetScore: isMock ? 80 : null,
              mockStrictSectionLock: isMock ? false : null,
              mockPresentationMode: isMock ? 'flexible' : '',
              presentation: {},
              revisionNote: 'إنشاء من مدير الاختبارات',
            },
            sections: isMock
              ? [
                  {
                    id: sectionId,
                    title: composeTitle.trim(),
                    subjectId: composeSubjectId,
                    sortOrder: 0,
                    timeLimitSeconds: composeDuration > 0 ? composeDuration * 60 : null,
                    domain: 'general',
                    strictLock: false,
                  },
                ]
              : [],
            questions: selectedQuestions.map((q, idx) => ({
              questionId: q.id,
              questionVersion: q.currentVersion || 1,
              sectionId: isMock ? sectionId : '',
              sortOrder: idx,
              points: 1,
            })),
          },
          csrf,
        );

        let rev = createdRes.assessment.revision || 1;
        createdId = createdRes.assessment.id;
        if (directSchoolDraft) {
          setFeedback(`✅ تم حفظ «${composeTitle.trim()}» كمسودة. لم يُنشر للطلاب.`);
        } else if (roleMode === 'teacher') {
          await assessmentClient.workflow(createdId, rev, 'pending_review', 'رفع مسودة المعلم للمراجعة', csrf);
          setFeedback(`✅ تم حفظ "${composeTitle.trim()}" في الخادم وإرساله للمراجعة.`);
        } else {
          const pendingRes = await assessmentClient.workflow(createdId, rev, 'pending_review', 'رفع للاعتماد المدرسي', csrf);
          rev = pendingRes.assessment.revision || rev + 1;
          const approvedRes = await assessmentClient.workflow(createdId, rev, 'approved', 'اعتماد المدرسة', csrf);
          rev = approvedRes.assessment.revision || rev + 1;
          await assessmentClient.publication(createdId, rev, true, csrf);
          if (composeTargetClass !== 'all' && schoolId) {
            const assignRes = await apiFetch(`/api/v1/assessments/${encodeURIComponent(createdId)}/assignments`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
              credentials: 'include',
              body: JSON.stringify({
                schoolId,
                classIds: [composeTargetClass],
                userIds: [],
                supervisorMessage: '',
                opensAt: new Date().toISOString(),
                closesAt: null,
                maxAttemptsOverride: 2,
              }),
            });
            if (!assignRes.ok) {
              const body = await assignRes.json().catch(() => ({}));
              throw new Error(body?.message || 'تم إنشاء الاختبار لكن تعذر توجيهه للفصل المحدد.');
            }
          }
          setFeedback(`✅ تم إنشاء واعتماد ونشر "${composeTitle.trim()}" في الخادم بنجاح.`);
        }

        setComposeModalOpen(false);
        setReloadTick((t) => t + 1);
      } catch (err) {
        if (createdId) {
          let rolledBack = false;
          if (roleMode === 'teacher' && activeCsrf) {
            try {
              await assessmentClient.deleteAssessment(createdId, activeCsrf);
              rolledBack = true;
            } catch {
              rolledBack = false;
            }
          }
          if (!rolledBack) {
            setReloadTick((t) => t + 1);
          }
        }
        setComposeError(err instanceof Error ? err.message : 'تعذر إنشاء الاختبار في الخادم.');
      } finally {
        setSavingCompose(false);
      }
    };

  return {
    taxonomyPaths,
    setTaxonomyPaths,
    taxonomySubjects,
    setTaxonomySubjects,
    taxonomySkills,
    setTaxonomySkills,
    taxonomyLoading,
    setTaxonomyLoading,
    composePathId,
    setComposePathId,
    composeSubjectId,
    setComposeSubjectId,
    composeCount,
    setComposeCount,
    composeDuration,
    setComposeDuration,
    composeDifficulty,
    setComposeDifficulty,
    composeTitle,
    setComposeTitle,
    composeKind,
    setComposeKind,
    composeFeedbackMode,
    setComposeFeedbackMode,
    composeTargetClass,
    setComposeTargetClass,
    availableComposeQuestions,
    setAvailableComposeQuestions,
    selectedComposeQuestionIds,
    setSelectedComposeQuestionIds,
    composeQuestionsLoading,
    setComposeQuestionsLoading,
    composeError,
    setComposeError,
    savingCompose,
    setSavingCompose,
    teacherAssignmentKey,
    teacherScope,
    pathOptions,
    subjectOptions,
    teacherHasNoAssignment,
    composeFilteredSubjects,
    handleComposeSave,
  };
}
