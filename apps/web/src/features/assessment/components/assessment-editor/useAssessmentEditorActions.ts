import { assessmentClient, AssessmentHttpError } from '../../api/assessment-client';
import { assessmentPlacementClient } from '../../api/assessment-placement-client';
import type { AssessmentDetail, AssessmentWorkflowStatus } from '../../api/assessment-types';
import type { AssessmentEditorPanelProps } from './assessmentEditorTypes';
import type { AssessmentEditorFormState } from './useAssessmentEditorFormState';
import type { AssessmentEditorQuestionBankState } from './useAssessmentEditorQuestionBankState';
import type { AssessmentEditorAutoGenerationState } from './useAssessmentEditorAutoGenerationState';
import { editableFingerprint, sourceIDs } from './assessmentEditorUtils';
import { useConfirmDialog } from '../../../../shared/components/ConfirmDialog';

export type AssessmentEditorActionsState = ReturnType<typeof useAssessmentEditorActions>;

export function useAssessmentEditorActions(p: AssessmentEditorPanelProps, form: AssessmentEditorFormState, bank: AssessmentEditorQuestionBankState, auto: AssessmentEditorAutoGenerationState) {
  const { command, detail, setDetail, code, version, sections, questions, setSaving, savingRef, setCreatedId, writeUncertain, setWriteUncertain, savedWrite, effectiveId, isVisible, setIsVisible, visibilitySaving, setVisibilitySaving, setError, setSuccessNotice, setReviewNotes, setRejectionNoticeFailed } = form;
  const { preparedDrafts } = bank;
  const { showPreparedDraft } = auto;
  const { askConfirm, confirmDialog } = useConfirmDialog();

  async function promptForMissingPlacement(assessment: AssessmentDetail): Promise<boolean> {
      if (!p.isAdmin || !p.onManagePlacements || assessment.ownerType !== 'platform' || (assessment.kind !== 'normal' && !(assessment.kind==='mock' && assessment.version.mockCategory==='specialized' && assessment.subjectId))) return false;
      const placements = await assessmentPlacementClient.staffList(assessment.id, 1, 100).catch(() => null);
      if (!placements?.items || placements.items.some((item) => item.assessmentVersion === assessment.currentVersion && item.isVisible && (assessment.kind!=='mock'||(item.slot==='tests' && item.subjectId===assessment.subjectId && item.pathId===assessment.pathId)))) return false;
      if (!(await askConfirm({ title: 'فتح أماكن الظهور', description: 'تم نشر الاختبار، لكنه لن يظهر للطلاب قبل إضافة مكان ظهور. هل تريد فتح أماكن الظهور الآن؟', confirmLabel: 'فتح أماكن الظهور', variant: 'primary' }))) return false;
      p.onManagePlacements(assessment);
      return true;
    }

  async function save(andPublish = false) {
      if (p.schoolDraftSchoolId && (!detail || detail.schoolDraftSchoolId !== p.schoolDraftSchoolId ||
        detail.workflowStatus !== 'draft' || !effectiveId || version.kind !== 'normal' || version.accessType !== 'private' ||
        version.pathId !== p.initialPathId || version.subjectId !== p.initialSubjectId || isVisible || andPublish)) {
        setError('احفظ المسودة الخاصة في نفس المدرسة والمادة دون نشرها.'); return;
      }

      if (command) {
        if (andPublish) return;
        if (!preparedDrafts) { setError('جهّز المسودة أولًا.'); return; }
        if (version.kind!=='normal' || version.pathId!==preparedDrafts.pathId || version.subjectId!==preparedDrafts.subjectId
          || sourceIDs(version.presentation).join(',')!==preparedDrafts.bankId
          || questions.length!==preparedDrafts.groups[preparedDrafts.index].length) {
          setError('تغيّر نطاق المسودة أو عدد أسئلتها. ارجع لمركز الاختبارات لتجهيز مسودة جديدة.');
          return;
        }
      }
      if (p.lockCode && code.trim() !== p.initialCode) { setError('يجب إعادة المحاولة بالكود نفسه.'); return; }
      if (savingRef.current || visibilitySaving || writeUncertain) return;
      savingRef.current = true;
      setSaving(true);
      setError('');
      setSuccessNotice('');
      let uncertain = false;
      let confirmed = false;
      try {
        const csrf = await p.getCsrfToken();
        const input = {
          expectedRevision: detail?.revision,
          code: code.trim(),
          ownerType: (detail?.ownerType || 'platform') as 'platform' | 'teacher' | 'school',
          ownerUserId: detail?.ownerUserId || '',
          ownerSchoolId: detail?.ownerSchoolId || '',
          assignedTeacherId: detail?.assignedTeacherId || '',
          isVisible,
          version: {
            ...version,
            practiceFeedbackMode: version.kind === 'normal' && version.normalMode === 'practice' ? version.practiceFeedbackMode ?? 'after_submission' : 'after_submission',
            timeLimitSeconds: version.timeLimitSeconds ? Number(version.timeLimitSeconds) : null,
          },
          sections,
          questions,
        };
        // Ownership is normalized by the server for teachers; track only fields
        // the editor can change so a retry does not create an extra version.
        const fingerprint = editableFingerprint(code, isVisible, version, sections, questions);
        let current = savedWrite.current?.fingerprint === fingerprint ? savedWrite.current.assessment : null;
        confirmed = Boolean(current);
        if (!current) {
          if (detail?.workflowStatus === 'approved') {
            throw new Error('الاختبار معتمد؛ يلزم إعادته إلى المسودة قبل تعديل محتواه.');
          }
          let response: { assessment: AssessmentDetail };
          try {
            response = effectiveId
              ? await assessmentClient.update(effectiveId, input, csrf)
              : await assessmentClient.create(input, csrf);
          } catch (cause) {
            // A transport/server failure can occur after commit. Do not create or
            // update another version until the administrator checks the list.
            if (!(cause instanceof AssessmentHttpError) || cause.status >= 500) { uncertain = true; setWriteUncertain(true); if (!effectiveId) p.onUncertainCreate?.(input.code); }
            throw cause;
          }
          current = response.assessment;
          confirmed = true;
          savedWrite.current = { assessment: current, fingerprint };
          setDetail(current);
          if (!p.assessmentId) setCreatedId(current.id);
          p.onPersisted?.(current);
        }
        if (andPublish) {
          const advance = async (status: AssessmentWorkflowStatus) => {
            try {
              return (await assessmentClient.workflow(current!.id, current!.revision, status, '', csrf)).assessment;
            } catch (cause) {
              // A response can be lost after the server committed the transition.
              const latest = await assessmentClient.get(current!.id).catch(() => null);
              if (latest?.assessment.workflowStatus === status) return latest.assessment;
              throw cause;
            }
          };
          if (current.workflowStatus === 'draft' || current.workflowStatus === 'rejected') {
            current = await advance('pending_review');
            savedWrite.current = { assessment: current, fingerprint }; setDetail(current);
          }
          if (p.isAdmin && current.workflowStatus === 'pending_review') {
            current = await advance('approved');
            savedWrite.current = { assessment: current, fingerprint }; setDetail(current);
          }
          if (p.isAdmin && current.workflowStatus === 'approved' && !current.isPublished) {
            try {
              current = (await assessmentClient.publication(current.id, current.revision, true, csrf)).assessment;
            } catch (cause) {
              const latest = await assessmentClient.get(current.id).catch(() => null);
              if (!latest?.assessment.isPublished) throw cause;
              current = latest.assessment;
            }
            savedWrite.current = { assessment: current, fingerprint }; setDetail(current);
          }
          if (p.isAdmin ? !current.isPublished : current.workflowStatus !== 'pending_review') {
            throw new Error('تعذر استكمال حالة الاختبار المطلوبة.');
          }
          if (await promptForMissingPlacement(current)) return;
        }
        if(command && preparedDrafts && preparedDrafts.index+1<preparedDrafts.groups.length) {
          savedWrite.current=null;
          setDetail(null);
          setCreatedId('');
          showPreparedDraft({...preparedDrafts,index:preparedDrafts.index+1});
          setSuccessNotice('حُفظت المسودة السابقة. راجع هذه المسودة واضغط حفظ لحفظها أيضًا.');
          return;
        }
        p.onSaved(current);
      } catch (e) {
        const reason = e instanceof Error ? e.message : 'تعذر حفظ الاختبار';
        if (uncertain) setError('تعذر تأكيد نتيجة الحفظ. ارجع إلى قائمة الاختبارات وابحث بالكود قبل إعادة المحاولة حتى لا تُنشئ نسخة أخرى.');
        else if (confirmed) setError(`حُفظ الاختبار، لكن لم تكتمل العملية: ${reason} يمكنك إعادة المحاولة لنفس الاختبار.`);
        else setError(reason);
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    }

  async function workflow(status: AssessmentWorkflowStatus, notes = '') {
      if (p.schoolDraftSchoolId) return;
      if (!effectiveId || !detail || savingRef.current || visibilitySaving) return;
      if (status === 'draft' && detail.isPublished && !(await askConfirm({ title: 'إلغاء نشر الاختبار', description: 'سيُلغى نشر الاختبار فورًا. لن يستطيع الطلاب بدء محاولات جديدة حتى إعادة اعتماده ونشره. هل تريد المتابعة؟', confirmLabel: 'إلغاء النشر' }))) return;
      if (status === 'rejected' && !notes.trim()) { setError('اكتب ملاحظات المراجعة قبل رفض الاختبار حتى يعرف المؤلف ما يجب إصلاحه.'); return; }
      savingRef.current = true; setSaving(true); setError('');
      try {
        const csrf = await p.getCsrfToken();
        const response = await assessmentClient.workflow(effectiveId, detail.revision, status, notes.trim(), csrf);
        if (status === 'rejected') {
          setDetail(response.assessment);
          if (savedWrite.current) savedWrite.current.assessment = response.assessment;
          setReviewNotes('');
          setSuccessNotice(response.authorNotified
            ? 'رُفض الاختبار وحُفظت ملاحظات المراجعة، وأُرسل إشعار داخل المنصة إلى المؤلف بالملاحظات.'
            : 'رُفض الاختبار وحُفظت ملاحظات المراجعة، ويراها المؤلف في محرر الاختبار.');
        } else if (status === 'draft') {
          setDetail(response.assessment);
          if (savedWrite.current) savedWrite.current.assessment = response.assessment;
          setSuccessNotice('أُعيد الاختبار إلى المسودة وأُلغي نشره؛ يمكنك تعديل المحتوى ثم إعادة نشره.');
        } else p.onSaved(response.assessment);
      } catch (e) {
        // A 502 here means the rejection saved but its notification failed:
        // adopt the saved state and offer resending the notification alone.
        if (status === 'rejected' && e instanceof AssessmentHttpError && e.status === 502 && e.body?.assessment) {
          setDetail(e.body.assessment);
          if (savedWrite.current) savedWrite.current.assessment = e.body.assessment;
          setReviewNotes('');
          setRejectionNoticeFailed(true);
          setError('الرفض اتحفظ، والإشعار ما اتبعتش. أعد إرسال إشعار الرفض دون إعادة الرفض.');
        } else {
          setError(e instanceof Error ? e.message : 'تعذر تحديث الحالة');
        }
      } finally { savingRef.current = false; setSaving(false); }
    }

  async function resendRejectionNotification() {
      if (!effectiveId || savingRef.current) return;
      savingRef.current = true; setSaving(true); setError('');
      try {
        const csrf = await p.getCsrfToken();
        const response = await assessmentClient.resendRejectionNotification(effectiveId, csrf);
        setDetail(response.assessment);
        if (savedWrite.current) savedWrite.current.assessment = response.assessment;
        setRejectionNoticeFailed(!response.authorNotified);
        setSuccessNotice(response.authorNotified
          ? 'أُرسل إشعار داخل المنصة إلى المؤلف بملاحظات الرفض.'
          : 'رُفض الاختبار وحُفظت ملاحظات المراجعة، ويراها المؤلف في محرر الاختبار.');
      } catch (e) {
        setRejectionNoticeFailed(true);
        setError('الرفض اتحفظ، والإشعار ما اتبعتش. أعد إرسال إشعار الرفض دون إعادة الرفض.');
      } finally { savingRef.current = false; setSaving(false); }
    }

  async function publish() {
      if (!effectiveId || !detail || savingRef.current || visibilitySaving) return;
      if (detail.isPublished && !(await askConfirm({ title: 'إلغاء نشر الاختبار', description: 'سيتم إلغاء نشر الاختبار وإخفاؤه عن الطلاب حتى إعادة نشره. هل تريد المتابعة؟', confirmLabel: 'إلغاء النشر' }))) return;
      savingRef.current = true; setSaving(true); setError('');
      try {
        const csrf = await p.getCsrfToken();
        const response = await assessmentClient.publication(effectiveId, detail.revision, !detail.isPublished, csrf);
        if (!detail.isPublished && await promptForMissingPlacement(response.assessment)) return;
        p.onSaved(response.assessment);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'تعذر تحديث النشر');
      } finally { savingRef.current = false; setSaving(false); }
    }

  async function changeApprovedVisibility(visible: boolean) {
      if (!effectiveId || !detail || !p.isAdmin || visibilitySaving || savingRef.current) return;
      savingRef.current = true;
      setVisibilitySaving(true);
      setError('');
      setSuccessNotice('');
      try {
        const csrf = await p.getCsrfToken();
        const response = await assessmentClient.visibility(effectiveId, detail.revision, visible, csrf);
        setDetail(response.assessment);
        setIsVisible(response.assessment.isVisible);
        savedWrite.current = { assessment: response.assessment, fingerprint: editableFingerprint(response.assessment.code, response.assessment.isVisible, response.assessment.version, response.assessment.sections || [], response.assessment.questions || []) };
        setSuccessNotice(visible ? (response.assessment.isPublished ? 'تم إظهار الاختبار للطلاب.' : 'تم تفعيل الظهور. يلزم نشر الاختبار لإتاحته.') : 'تم إخفاء الاختبار عن الطلاب.');
      } catch (e) {
        setError(e instanceof Error ? e.message : 'تعذر تغيير ظهور الاختبار');
      } finally {
        savingRef.current = false;
        setVisibilitySaving(false);
      }
    }

  return {
    promptForMissingPlacement,
    save,
    workflow,
    resendRejectionNotification,
    publish,
    changeApprovedVisibility,
    confirmDialog,
  };
}
