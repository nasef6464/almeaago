import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { SharedVideoPlayerHandle } from '../../learning/components/SharedVideoPlayer';
import { contentClient, ContentRequestError } from '../api/content-client';
import type {
  CreateLessonInput,
  LessonDetail,
  LessonType,
  TaxonomyCore,
  TaxonomyFull,
  UpdateLessonInput,
} from '../api/content-types';
import { toLocalDateTime, type InteractiveVideoQuestion } from './lessonEditorConstants';
import { interactiveVideoError, interactiveVideoQuestionsChanged } from './interactiveVideoValidation';

export interface UseLessonEditorOptions {
  lessonId?: string;
  coreTaxonomy: TaxonomyCore;
  initialPathId: string;
  initialSubjectId: string;
  initialSkillIds?: string[];
  requiredSkillIds?: string[];
  lockScope: boolean;
  getCsrfToken(): Promise<string>;
  onSaved(lesson: LessonDetail): void;
  onPersisted?(lesson: LessonDetail): void;
  onCreateDispatched?(input: CreateLessonInput): void;
  onCreateRejected?(): void;
}

export function useLessonEditor({
  lessonId,
  coreTaxonomy,
  initialPathId,
  initialSubjectId,
  initialSkillIds = [],
  requiredSkillIds = [],
  lockScope,
  getCsrfToken,
  onSaved,
  onPersisted,
  onCreateDispatched,
  onCreateRejected,
}: UseLessonEditorOptions) {
  const [existing, setExisting] = useState<LessonDetail | null>(null);
  const activeLessonId = existing?.id || lessonId || '';
  const editing = Boolean(activeLessonId);
  const [taxonomy, setTaxonomy] = useState<TaxonomyFull>({ ...coreTaxonomy, skills: [] });
  const [loading, setLoading] = useState(editing);
  const [taxonomyLoading, setTaxonomyLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [creationUncertain, setCreationUncertain] = useState(false);
  const [error, setError] = useState('');
  const errorRef = useRef<HTMLDivElement | null>(null);

  const [pathId, setPathId] = useState(initialPathId);
  const [subjectId, setSubjectId] = useState(initialSubjectId);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<LessonType>('video');
  const [contentText, setContentText] = useState('');
  const [durationSeconds, setDurationSeconds] = useState(0);
  const [videoUrl, setVideoUrl] = useState('');
  const [previewVideoUrl, setPreviewVideoUrl] = useState('');
  const [videoSource, setVideoSource] = useState<CreateLessonInput['videoSource']>('youtube');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [meetingAt, setMeetingAt] = useState('');
  const [recordingUrl, setRecordingUrl] = useState('');
  const [joinInstructions, setJoinInstructions] = useState('');
  const [showRecording, setShowRecording] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [skillIds, setSkillIds] = useState<string[]>(() => [...new Set([...initialSkillIds, ...requiredSkillIds])]);
  const [assetIds, setAssetIds] = useState<string[]>([]);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [videoUploadProgress, setVideoUploadProgress] = useState(0);
  const [videoUploadError, setVideoUploadError] = useState('');
  const videoUploadAbortRef = useRef<AbortController | null>(null);
  const [interactiveQuestions, setInteractiveQuestions] = useState<InteractiveVideoQuestion[]>([]);
  const [showQuestionPicker, setShowQuestionPicker] = useState(false);
  const [showVideoPreview, setShowVideoPreview] = useState(false);
  const [showStudentPreview, setShowStudentPreview] = useState(false);
  const [previewVideoTime, setPreviewVideoTime] = useState(0);
  const previewPlayerRef = useRef<SharedVideoPlayerHandle | null>(null);
  const previewVideoUrlRef = useRef('');
  previewVideoUrlRef.current = previewVideoUrl;
  useEffect(() => () => {
    // Release a local object URL minted for a just-uploaded file preview.
    if (previewVideoUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(previewVideoUrlRef.current);
    }
  }, []);

  function updateInteractiveQuestion(id: string, updater: (prev: InteractiveVideoQuestion) => InteractiveVideoQuestion) {
    setInteractiveQuestions((prev) => prev.map((q) => (q.id === id ? updater(q) : q)));
  }

  function removeInteractiveQuestion(id: string) {
    setInteractiveQuestions((prev) => prev.filter((q) => q.id !== id));
  }

  function applyLesson(row: LessonDetail) {
    setExisting(row);
    setPathId(row.pathId);
    setSubjectId(row.subjectId);
    setTitle(row.title);
    setDescription(row.description || '');
    setType(row.type as LessonType);
    setContentText(row.contentText || '');
    setInteractiveQuestions([]);
    if (row.type === 'video' && row.contentText) {
      try {
        const parsed = JSON.parse(row.contentText);
        if (Array.isArray(parsed.interactiveQuestions)) {
          setInteractiveQuestions(parsed.interactiveQuestions);
        }
        if (typeof parsed.text === 'string') {
          setContentText(parsed.text);
        }
      } catch {
        // ignore non-json
      }
    }
    setDurationSeconds(row.durationSeconds || 0);
    setVideoUrl(row.videoUrl || '');
    // Reopening an uploaded-video lesson restores its playable preview from
    // the staff signed URL; the canonical videoUrl stays empty by contract.
    setPreviewVideoUrl(row.previewVideoUrl || '');
    setVideoSource(row.videoSource || '');
    setMeetingUrl(row.meetingUrl || '');
    setMeetingAt(toLocalDateTime(row.meetingAt));
    setRecordingUrl(row.recordingUrl || '');
    setJoinInstructions(row.joinInstructions || '');
    setShowRecording(row.showRecording);
    setIsVisible(row.isVisible);
    setIsLocked(row.isLocked);
    setSkillIds(row.skillIds || []);
    setAssetIds(row.assetIds || []);
  }

  useEffect(() => {
    const controller = new AbortController();
    contentClient
      .taxonomyFull(controller.signal)
      .then(setTaxonomy)
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'تعذر تحميل المهارات.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTaxonomyLoading(false);
      });

    if (lessonId) {
      contentClient
        .lesson(lessonId, controller.signal)
        .then((result) => applyLesson(result.lesson))
        .catch((cause: unknown) => {
          if (!controller.signal.aborted) {
            setError(cause instanceof Error ? cause.message : 'تعذر تحميل الدرس.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }

    return () => controller.abort();
  }, [lessonId]);

  const subjects = useMemo(
    () => taxonomy.subjects.filter((subject) => !pathId || subject.pathId === pathId),
    [pathId, taxonomy.subjects],
  );
  const skills = useMemo(
    () => taxonomy.skills.filter((skill) => skill.subjectId === subjectId),
    [subjectId, taxonomy.skills],
  );

  useEffect(() => {
    if (subjectId && !subjects.some((subject) => subject.id === subjectId)) {
      setSubjectId('');
      setSkillIds([]);
    }
  }, [subjectId, subjects]);

  useEffect(() => {
    if (taxonomyLoading || (editing && !existing)) return;
    setSkillIds((current) => current.filter((id) => skills.some((skill) => skill.id === id)));
  }, [skills, taxonomyLoading, editing, existing]);

  const lockedByWorkflow = Boolean(
    existing &&
      (existing.workflowStatus === 'approved' || existing.workflowStatus === 'archived'),
  );
  const scopeMismatch = Boolean(
    existing &&
      lockScope &&
      (existing.pathId !== initialPathId ||
        existing.subjectId !== initialSubjectId ||
        requiredSkillIds.some((id) => !existing.skillIds.includes(id))),
  );
  const canMutate = !lockedByWorkflow && !scopeMismatch && !creationUncertain;
  const requiredSkillName = taxonomy.skills.find((skill) => skill.id === requiredSkillIds[0])?.name;
  const liveType = ['live_youtube', 'zoom', 'google_meet', 'teams'].includes(type);

  function reportError(message: string) {
    setError(message);
    window.requestAnimationFrame(() => {
      errorRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      errorRef.current?.focus({ preventScroll: true });
    });
  }

  async function saveLesson(submitForReview = false) {
    if (savingRef.current || saving || uploadingVideo || creationUncertain) return;
    setError('');

    if (scopeMismatch) {
      reportError('الدرس لا ينتمي إلى هذه المهارة أو مادتها. حدّث البيانات قبل التعديل.');
      return;
    }
    if (requiredSkillIds.some((id) => !skills.some((skill) => skill.id === id) || !skillIds.includes(id))) {
      reportError('المهارة المحددة لم تعد متاحة ضمن مادة الدرس؛ أعد فتح منشئ الدرس.');
      return;
    }
    if (!pathId || !subjectId || !title.trim() || skillIds.length === 0) {
      reportError('أكمل المسار والمادة والعنوان ومهارة واحدة على الأقل.');
      return;
    }

    let finalContent = contentText.trim();
    if (type === 'video') {
      let existingObj: Record<string, unknown> = {};
      try {
        existingObj = JSON.parse(contentText) as Record<string, unknown>;
      } catch {
        // ignore non-json
      }
      finalContent = JSON.stringify({
        ...existingObj,
        text: typeof existingObj.text === 'string' ? existingObj.text : contentText || '',
        interactiveQuestions,
      });
    }

    const base: CreateLessonInput = {
      pathId,
      subjectId,
      title: title.trim(),
      description: description.trim(),
      type,
      contentText: finalContent,
      durationSeconds: Math.max(0, Math.trunc(durationSeconds || 0)),
      videoUrl: type === 'video' && videoSource !== 'upload' ? videoUrl.trim() : '',
      videoSource: type === 'video' ? videoSource || '' : '',
      meetingUrl: meetingUrl.trim(),
      meetingAt: meetingAt ? new Date(meetingAt).toISOString() : null,
      recordingUrl: recordingUrl.trim(),
      joinInstructions: joinInstructions.trim(),
      showRecording,
      isVisible,
      isLocked,
      skillIds,
      assetIds,
    };

    if ((type === 'text' || type === 'assignment') && !base.contentText) {
      reportError('هذا النوع يحتاج محتوى نصيًا قبل الحفظ.');
      return;
    }
    if (
      type === 'video' &&
      (videoSource === 'upload'
        ? base.assetIds.length > 1 || (submitForReview && base.assetIds.length !== 1)
        : !base.videoUrl && base.assetIds.length === 0)
    ) {
      reportError('أدخل رابط الفيديو أو ارفع ملف فيديو إلى Media/R2.');
      return;
    }
    if (type === 'video' && (submitForReview || !existing || existing.type !== 'video' ||
      existing.videoUrl !== base.videoUrl || existing.videoSource !== base.videoSource ||
      existing.durationSeconds !== base.durationSeconds || interactiveVideoQuestionsChanged(existing.contentText, interactiveQuestions))) {
      const checkpointError = interactiveVideoError(interactiveQuestions, base.videoUrl, base.durationSeconds);
      if (checkpointError) {
        reportError(checkpointError);
        return;
      }
    }
    if (liveType && (!base.meetingUrl || !base.meetingAt)) {
      reportError('الدرس المباشر يحتاج رابط الاجتماع وموعده.');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    let createDispatched = false;
    try {
      const csrf = await getCsrfToken();
      let savedLesson: LessonDetail;
      if (existing && activeLessonId) {
        const update: UpdateLessonInput = {
          ...base,
          expectedRevision: existing.revision,
          ownerType: existing.ownerType as UpdateLessonInput['ownerType'],
          ownerUserId: existing.ownerUserId,
          ownerSchoolId: existing.ownerSchoolId,
          assignedTeacherId: existing.assignedTeacherId,
          revenueSharePercentage: existing.revenueSharePercentage,
        };
        savedLesson = (await contentClient.updateLesson(activeLessonId, update, csrf)).lesson;
      } else {
        // Mark the attempt before issuing the non-idempotent POST. A missing
        // response may still mean the database committed the lesson.
        onCreateDispatched?.(base);
        createDispatched = true;
        savedLesson = (await contentClient.createLesson(base, csrf)).lesson;
        if (!savedLesson?.id || savedLesson.pathId !== base.pathId || savedLesson.subjectId !== base.subjectId ||
          savedLesson.title !== base.title || savedLesson.type !== base.type || !Number.isInteger(savedLesson.revision) || savedLesson.revision < 1) {
          throw new Error('تعذر التحقق من استجابة إنشاء الدرس.');
        }
        createDispatched = false;
      }
      applyLesson(savedLesson);
      onPersisted?.(savedLesson);
      if (submitForReview && (savedLesson.workflowStatus === 'draft' || savedLesson.workflowStatus === 'rejected')) {
        try {
          const freshCsrf = await getCsrfToken();
          const submitted = (
            await contentClient.lessonWorkflow(savedLesson.id, savedLesson.revision, 'pending_review', '', freshCsrf)
          ).lesson;
          applyLesson(submitted);
          savedLesson = submitted;
        } catch (workflowCause) {
          reportError(
            `تم حفظ المسودة بنجاح، لكن تعذر إرسالها للمراجعة: ${
              workflowCause instanceof Error ? workflowCause.message : 'خطأ غير متوقع'
            }. يمكنك إعادة المحاولة دون تكرار الدرس.`,
          );
          return;
        }
      }
      onSaved(savedLesson);
    } catch (cause) {
      if (createDispatched && !(cause instanceof ContentRequestError && [400, 401, 403, 409, 422].includes(cause.status))) {
        setCreationUncertain(true);
        reportError('تعذر تأكيد إنشاء الدرس. ربما حُفظ بالفعل؛ لا تعاود الإنشاء قبل التحقق من مركز الدروس.');
      } else {
        if (createDispatched) onCreateRejected?.();
        reportError(cause instanceof Error ? cause.message : 'تعذر حفظ الدرس.');
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void saveLesson(false);
  }

  return {
    existing,
    editing,
    taxonomy,
    loading,
    taxonomyLoading,
    saving,
    creationUncertain,
    error,
    errorRef,
    pathId,
    setPathId,
    subjectId,
    setSubjectId,
    title,
    setTitle,
    description,
    setDescription,
    type,
    setType,
    contentText,
    setContentText,
    durationSeconds,
    setDurationSeconds,
    videoUrl,
    setVideoUrl,
    previewVideoUrl,
    setPreviewVideoUrl,
    videoSource,
    setVideoSource,
    meetingUrl,
    setMeetingUrl,
    meetingAt,
    setMeetingAt,
    recordingUrl,
    setRecordingUrl,
    joinInstructions,
    setJoinInstructions,
    showRecording,
    setShowRecording,
    isVisible,
    setIsVisible,
    isLocked,
    setIsLocked,
    skillIds,
    setSkillIds,
    assetIds,
    setAssetIds,
    uploadingVideo,
    setUploadingVideo,
    videoUploadProgress,
    setVideoUploadProgress,
    videoUploadError,
    setVideoUploadError,
    videoUploadAbortRef,
    interactiveQuestions,
    setInteractiveQuestions,
    showQuestionPicker,
    setShowQuestionPicker,
    showVideoPreview,
    setShowVideoPreview,
    showStudentPreview,
    setShowStudentPreview,
    previewVideoTime,
    setPreviewVideoTime,
    previewPlayerRef,
    subjects,
    skills,
    lockedByWorkflow,
    scopeMismatch,
    canMutate,
    requiredSkillName,
    liveType,
    updateInteractiveQuestion,
    removeInteractiveQuestion,
    saveLesson,
    submit,
  };
}
