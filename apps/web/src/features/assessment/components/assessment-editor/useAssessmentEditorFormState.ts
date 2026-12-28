import { useEffect, useMemo, useRef, useState } from 'react';
import { assessmentClient } from '../../api/assessment-client';
import type { AssessmentDetail, AssessmentQuestionPlacement, AssessmentSection, AssessmentVersion } from '../../api/assessment-types';
import type { AssessmentEditorPanelProps } from './assessmentEditorTypes';
import { baseVersion, editableFingerprint } from './assessmentEditorUtils';

export type AssessmentEditorFormState = ReturnType<typeof useAssessmentEditorFormState>;

export function useAssessmentEditorFormState(p: AssessmentEditorPanelProps) {
  const command=p.isAdmin && !p.assessmentId?p.bankDraftCommand:undefined;

  const [activeTab, setActiveTab] = useState<'info' | 'sections' | 'questions' | 'settings' | 'access'>('info');

  const [detail, setDetail] = useState<AssessmentDetail | null>(null);

  const [code, setCode] = useState(p.initialCode || '');

  const [version, setVersion] = useState<AssessmentVersion>(() => ({ ...baseVersion(p.initialPathId, p.initialSubjectId), ...(p.initialNormalMode ? { normalMode: p.initialNormalMode } : {}), ...(p.initialAccessType ? { accessType: p.initialAccessType } : {}), ...(p.initialSubjectMock && !p.assessmentId ? {kind:'mock' as const,normalMode:'' as const,mockCategory:'specialized',mockTargetScore:60,mockStrictSectionLock:false,mockPresentationMode:'flexible',timeLimitSeconds:null} : {}) }));

  const [sections, setSections] = useState<AssessmentSection[]>([]);

  const [questions, setQuestions] = useState<AssessmentQuestionPlacement[]>([]);

  const [loading, setLoading] = useState(Boolean(p.assessmentId));

  const [saving, setSaving] = useState(false);

  const savingRef = useRef(false);

  const [createdId, setCreatedId] = useState('');

  const [writeUncertain, setWriteUncertain] = useState(false);

  const savedWrite = useRef<{ assessment: AssessmentDetail; fingerprint: string } | null>(null);

  const effectiveId = p.assessmentId || createdId;

  const [isVisible, setIsVisible] = useState(true);

  const [visibilitySaving, setVisibilitySaving] = useState(false);

  const [error, setError] = useState('');

  const [successNotice, setSuccessNotice] = useState('');

  const [reviewNotes, setReviewNotes] = useState('');

  const [rejectionNoticeFailed, setRejectionNoticeFailed] = useState(false);

  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null);

  const schoolPath = p.schoolDraftSchoolId ? p.initialPathId : '';
  const schoolSubject = p.schoolDraftSchoolId ? p.initialSubjectId : '';
  useEffect(() => {
      if (!p.assessmentId) return;
      const c = new AbortController();
      savedWrite.current = null;
      setLoading(true);
      setError('');
      assessmentClient
        .get(p.assessmentId, c.signal)
        .then((r) => {
          if (c.signal.aborted) return;
          if (p.schoolDraftSchoolId && (r.assessment.schoolDraftSchoolId !== p.schoolDraftSchoolId ||
            r.assessment.workflowStatus !== 'draft' || r.assessment.isPublished || r.assessment.isVisible ||
            r.assessment.version.kind !== 'normal' || r.assessment.version.accessType !== 'private' ||
            r.assessment.version.pathId !== schoolPath || r.assessment.version.subjectId !== schoolSubject)) {
            setDetail(null);
            setError('لم تعد هذه المسودة الخاصة متاحة للتعديل في المدرسة الحالية.');
            return;
          }
          setDetail(r.assessment);
          setCode(r.assessment.code);
          setVersion(r.assessment.version);
          setIsVisible(r.assessment.isVisible);
          setSections(r.assessment.sections || []);
          setQuestions(r.assessment.questions || []);
          savedWrite.current = { assessment: r.assessment, fingerprint: editableFingerprint(r.assessment.code, r.assessment.isVisible, r.assessment.version, r.assessment.sections || [], r.assessment.questions || []) };
        })
        .catch((e) => { if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل الاختبار'); })
        .finally(() => { if (!c.signal.aborted) setLoading(false); });
      return () => c.abort();
    }, [p.assessmentId, p.schoolDraftSchoolId, schoolPath, schoolSubject]);

  const subjects = useMemo(
      () => p.taxonomy.subjects.filter((s) => s.pathId === version.pathId),
      [p.taxonomy.subjects, version.pathId]
    );

  const selectedPath = useMemo(
      () => p.taxonomy.paths.find((path) => path.id === version.pathId),
      [p.taxonomy.paths, version.pathId]
    );

  const isTahsili = useMemo(
      () =>
        (selectedPath?.code || '').toUpperCase().includes('TAHSILI') ||
        (selectedPath?.name || '').includes('تحصيلي'),
      [selectedPath]
    );

  const isQudrat = useMemo(
      () =>
        (selectedPath?.code || '').toUpperCase().includes('QUDRAT') ||
        (selectedPath?.name || '').includes('قدرات'),
      [selectedPath]
    );

  return {
    command,
    activeTab,
    setActiveTab,
    detail,
    setDetail,
    code,
    setCode,
    version,
    setVersion,
    sections,
    setSections,
    questions,
    setQuestions,
    loading,
    setLoading,
    saving,
    setSaving,
    savingRef,
    createdId,
    setCreatedId,
    writeUncertain,
    setWriteUncertain,
    savedWrite,
    effectiveId,
    isVisible,
    setIsVisible,
    visibilitySaving,
    setVisibilitySaving,
    error,
    setError,
    successNotice,
    setSuccessNotice,
    reviewNotes,
    setReviewNotes,
    rejectionNoticeFailed,
    setRejectionNoticeFailed,
    zoomedImageUrl,
    setZoomedImageUrl,
    subjects,
    selectedPath,
    isTahsili,
    isQudrat,
  };
}
