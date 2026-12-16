import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Check,
  Copy,
  Eye,
  FilePlus2,
  FileText,
  LayoutGrid,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCcw,
  Send,
  Star,
  Target,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/state/AuthProvider';
import { TrainerCourses } from '../components/TrainerCourses';
import { assessmentClient } from '../../assessment/api/assessment-client';
import type {
  AssessmentDetail,
  AssessmentSummary,
  AssessmentWorkflowStatus,
} from '../../assessment/api/assessment-types';
import {
  questionBankClient,
  type QuestionDetail,
  type QuestionSummary,
} from '../../questionbank/api/questionbank-client';
import { contentClient } from '../../content/api/content-client';
import type {
  LessonSummary,
  LessonType,
  TaxonomyFull,
  TrainerScope,
} from '../../content/api/content-types';
import { reportingClient } from '../../reporting/api/reporting-client';
import type { TrainerOverview } from '../../reporting/api/reporting-types';

interface QaItem {
  id: string;
  courseId?: string;
  courseTitle?: string;
  pathId?: string;
  pathName?: string;
  subjectId?: string;
  subjectName: string;
  authorId: string;
  authorName: string;
  question: string;
  latestReply?: string;
  latestReplyBy?: string;
  repliesCount: number;
  hasAnswer: boolean;
  isResolved: boolean;
  createdAt: string;
  updatedAt: string;
}

interface QaReplyItem {
  id: string;
  questionId: string;
  authorId: string;
  authorName: string;
  body: string;
  isInstructor: boolean;
  createdAt: string;
}

const LIVE_LESSON_TYPES = new Set<LessonType>(['live_youtube', 'zoom', 'google_meet', 'teams']);

function statusLabel(status: string): string {
  switch (status) {
    case 'approved':
      return 'معتمد';
    case 'pending_review':
      return 'قيد المراجعة';
    case 'rejected':
      return 'مرفوض';
    case 'archived':
      return 'مؤرشف';
    default:
      return 'مسودة';
  }
}

export const PlatformTrainerDashboardPage: React.FC = () => {
  const { user, getCsrfToken } = useAuth();
  const [activeTab, setActiveTab] = useState<
    'overview' | 'courses' | 'live-sessions' | 'quizzes' | 'questions' | 'skills' | 'qa'
  >('overview');
  const [feedback, setFeedback] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  // Server state
  const [trainerScope, setTrainerScope] = useState<TrainerScope | null>(null);
  const [taxonomy, setTaxonomy] = useState<TaxonomyFull | null>(null);
  const [overview, setOverview] = useState<TrainerOverview | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);

  const [coursesRefreshKey, setCoursesRefreshKey] = useState(0);
  const [liveLessons, setLiveLessons] = useState<LessonSummary[]>([]);
  const [liveLoading, setLiveLoading] = useState(false);

  const [quizzes, setQuizzes] = useState<AssessmentSummary[]>([]);
  const [quizzesLoading, setQuizzesLoading] = useState(false);
  const [previewQuiz, setPreviewQuiz] = useState<AssessmentDetail | null>(null);

  const [questions, setQuestions] = useState<QuestionSummary[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [reviewNotesById, setReviewNotesById] = useState<Record<string, string>>({});
  const [previewQuestion, setPreviewQuestion] = useState<QuestionDetail | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [qaItems, setQaItems] = useState<QaItem[]>([]);
  const [qaLoading, setQaLoading] = useState(false);
  const [qaRepliesById, setQaRepliesById] = useState<Record<string, QaReplyItem[]>>({});
  const [qaReplyDrafts, setQaReplyDrafts] = useState<Record<string, string>>({});

  // Modals
  const [showCreateCourseModal, setShowCreateCourseModal] = useState(false);
  const [showScheduleLiveModal, setShowScheduleLiveModal] = useState(false);
  const [courseSkillId, setCourseSkillId] = useState('');
  const [courseFormError, setCourseFormError] = useState('');
  const [quizFormError, setQuizFormError] = useState('');
  const [sessionPathId, setSessionPathId] = useState('');
  const [sessionSubjectId, setSessionSubjectId] = useState('');
  const [sessionSkillId, setSessionSkillId] = useState('');
  const [sessionFormError, setSessionFormError] = useState('');
  const [showCreateQuizModal, setShowCreateQuizModal] = useState(false);
  const [showCreateQuestionModal, setShowCreateQuestionModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Scoped taxonomy helpers
  const scopedPaths = useMemo(() => {
    const all = taxonomy?.paths ?? [];
    if (!trainerScope || trainerScope.pathIds.length === 0) return all;
    const allowed = new Set(trainerScope.pathIds);
    const filtered = all.filter((p) => allowed.has(p.id));
    return filtered.length > 0 ? filtered : all;
  }, [taxonomy?.paths, trainerScope]);

  const [selectedPathId, setSelectedPathId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');

  const scopedSubjects = useMemo(() => {
    const all = (taxonomy?.subjects ?? []).filter((s) => !selectedPathId || s.pathId === selectedPathId);
    if (!trainerScope || trainerScope.subjectIds.length === 0) return all;
    const allowed = new Set(trainerScope.subjectIds);
    const filtered = all.filter((s) => allowed.has(s.id));
    return filtered.length > 0 ? filtered : all;
  }, [taxonomy?.subjects, selectedPathId, trainerScope]);

  // Modal-local taxonomy selection: changing or cancelling inside the
  // schedule modal must not move the courses-tab filters.
  const sessionSubjects = useMemo(() => {
    const all = (taxonomy?.subjects ?? []).filter((s) => !sessionPathId || s.pathId === sessionPathId);
    if (!trainerScope || trainerScope.subjectIds.length === 0) return all;
    const allowed = new Set(trainerScope.subjectIds);
    const filtered = all.filter((s) => allowed.has(s.id));
    return filtered.length > 0 ? filtered : all;
  }, [taxonomy?.subjects, sessionPathId, trainerScope]);

  useEffect(() => {
    if (!showScheduleLiveModal) return;
    setSessionFormError('');
    setSessionSkillId('');
    setSessionPathId((prev) =>
      scopedPaths.some((p) => p.id === prev)
        ? prev
        : selectedPathId && scopedPaths.some((p) => p.id === selectedPathId)
          ? selectedPathId
          : scopedPaths[0]?.id || '',
    );
  }, [showScheduleLiveModal, scopedPaths, selectedPathId]);

  useEffect(() => {
    if (!showScheduleLiveModal) return;
    setSessionSubjectId((prev) =>
      sessionSubjects.some((s) => s.id === prev)
        ? prev
        : selectedSubjectId && sessionSubjects.some((s) => s.id === selectedSubjectId)
          ? selectedSubjectId
          : sessionSubjects[0]?.id || '',
    );
  }, [showScheduleLiveModal, sessionSubjects, selectedSubjectId]);

  const sessionSkills = useMemo(
    () => (taxonomy?.skills ?? []).filter((sk) => (!sessionSubjectId || sk.subjectId === sessionSubjectId) && sk.kind === 'main'),
    [taxonomy?.skills, sessionSubjectId],
  );

  useEffect(() => {
    setCourseSkillId('');
  }, [selectedSubjectId]);

  useEffect(() => {
    if (!showCreateCourseModal) return;
    setCourseFormError('');
    setCourseSkillId('');
  }, [showCreateCourseModal]);

  useEffect(() => {
    if (!showCreateQuizModal) return;
    setQuizFormError('');
  }, [showCreateQuizModal]);

  const subjectSkills = useMemo(() => {
    return (taxonomy?.skills ?? []).filter(
      (sk) => (!selectedSubjectId || sk.subjectId === selectedSubjectId) && sk.kind === 'main',
    );
  }, [taxonomy?.skills, selectedSubjectId]);

  useEffect(() => {
    if (scopedPaths.length > 0 && !scopedPaths.some((p) => p.id === selectedPathId)) {
      setSelectedPathId(scopedPaths[0].id);
    }
  }, [scopedPaths, selectedPathId]);

  useEffect(() => {
    if (scopedSubjects.length > 0 && !scopedSubjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(scopedSubjects[0].id);
    }
  }, [scopedSubjects, selectedSubjectId]);

  // Create Course form
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseDescription, setNewCourseDescription] = useState('');
  const [newCourseLevel, setNewCourseLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('intermediate');
  const [newCourseDuration, setNewCourseDuration] = useState(120);

  // Create Live Session form
  const [newSessionTitle, setNewSessionTitle] = useState('');
  const [newSessionType, setNewSessionType] = useState<'zoom' | 'google_meet' | 'teams' | 'live_youtube'>('zoom');
  const [newSessionMeetingUrl, setNewSessionMeetingUrl] = useState('');
  const [newSessionMeetingAt, setNewSessionMeetingAt] = useState('');
  const [newSessionDuration, setNewSessionDuration] = useState(60);

  // Create Quiz form
  const [newQuizTitle, setNewQuizTitle] = useState('');
  const [newQuizKind, setNewQuizKind] = useState<'practice' | 'exam' | 'mock'>('exam');
  const [newQuizPassingScore, setNewQuizPassingScore] = useState(60);
  const [newQuizTimeMinutes, setNewQuizTimeMinutes] = useState(30);

  // Create Question form
  const [newQuestionText, setNewQuestionText] = useState('');
  const [newQuestionDifficulty, setNewQuestionDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');
  const [newQuestionSkillId, setNewQuestionSkillId] = useState('');
  const [newQuestionOptions, setNewQuestionOptions] = useState(['', '', '', '']);
  const [newQuestionCorrectIdx, setNewQuestionCorrectIdx] = useState(0);
  const [newQuestionExplanation, setNewQuestionExplanation] = useState('');

  useEffect(() => {
    if (subjectSkills.length > 0 && !subjectSkills.some((sk) => sk.id === newQuestionSkillId)) {
      setNewQuestionSkillId(subjectSkills[0].id);
    }
  }, [subjectSkills, newQuestionSkillId]);

  const showToast = (msg: string) => {
    setErrorBanner('');
    setFeedback(msg);
  };

  const showError = (err: unknown, fallback: string) => {
    setFeedback('');
    setErrorBanner(err instanceof Error && err.message ? err.message : fallback);
  };

  const loadOverview = (signal?: AbortSignal) => {
    setOverviewLoading(true);
    reportingClient
      .trainerOverview(signal)
      .then((res) => {
        if (!signal?.aborted) setOverview(res);
      })
      .catch(() => {
        if (!signal?.aborted) setOverview(null);
      })
      .finally(() => {
        if (!signal?.aborted) setOverviewLoading(false);
      });
  };

  const loadQuizzes = (signal?: AbortSignal) => {
    setQuizzesLoading(true);
    assessmentClient
      .list({ page: 1, limit: 50 }, signal)
      .then((res) => {
        if (!signal?.aborted) setQuizzes(res.items || []);
      })
      .catch((err) => {
        if (!signal?.aborted) showError(err, 'تعذر تحميل قائمة الاختبارات.');
      })
      .finally(() => {
        if (!signal?.aborted) setQuizzesLoading(false);
      });
  };

  const loadQuestions = (signal?: AbortSignal) => {
    setQuestionsLoading(true);
    questionBankClient
      .list({ page: 1, limit: 50 }, signal)
      .then((res) => {
        if (!signal?.aborted) setQuestions(res.items || []);
      })
      .catch((err) => {
        if (!signal?.aborted) showError(err, 'تعذر تحميل أسئلة المدرب.');
      })
      .finally(() => {
        if (!signal?.aborted) setQuestionsLoading(false);
      });
  };

  const loadLiveLessons = (signal?: AbortSignal) => {
    setLiveLoading(true);
    contentClient
      .lessons({ page: 1, limit: 50 }, signal)
      .then((res) => {
        if (!signal?.aborted) {
          setLiveLessons((res.items || []).filter((l) => LIVE_LESSON_TYPES.has(l.type as LessonType)));
        }
      })
      .catch((err) => {
        if (!signal?.aborted) showError(err, 'تعذر تحميل اللقاءات المباشرة.');
      })
      .finally(() => {
        if (!signal?.aborted) setLiveLoading(false);
      });
  };

  const loadQa = (signal?: AbortSignal) => {
    setQaLoading(true);
    contentClient
      .qaList({ limit: 30 }, signal)
      .then((res) => {
        if (!signal?.aborted) setQaItems(res.items || []);
      })
      .catch((err) => {
        if (!signal?.aborted) showError(err, 'تعذر تحميل استفسارات الطلاب.');
      })
      .finally(() => {
        if (!signal?.aborted) setQaLoading(false);
      });
  };

  useEffect(() => {
    if (!user?.id) return;
    const ctrl = new AbortController();
    contentClient
      .getTrainerScope('me', ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setTrainerScope(res.scope);
      })
      .catch(() => {});
    contentClient
      .taxonomyFull(ctrl.signal)
      .then((res) => {
        if (!ctrl.signal.aborted) setTaxonomy(res);
      })
      .catch(() => {});
    loadOverview(ctrl.signal);
    loadQuizzes(ctrl.signal);
    loadQuestions(ctrl.signal);
    loadLiveLessons(ctrl.signal);
    loadQa(ctrl.signal);
    return () => ctrl.abort();
  }, [user?.id]);

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseTitle.trim()) return;
    if (!selectedPathId || !selectedSubjectId || !courseSkillId) {
      setCourseFormError('اختر المسار والمادة والمهارة قبل حفظ الدورة.');
      return;
    }
    setCourseFormError('');
    setSubmitting(true);
    try {
      const csrf = await getCsrfToken();
      const { course } = await contentClient.createCourse(
        {
          pathId: selectedPathId,
          subjectId: selectedSubjectId,
          title: newCourseTitle.trim(),
          description: newCourseDescription.trim() || newCourseTitle.trim(),
          instructorName: user?.name || 'المدرب',
          durationMinutes: newCourseDuration,
          level: newCourseLevel,
          isVisible: true,
          dripContentEnabled: false,
          certificateEnabled: true,
          skillIds: [courseSkillId],
        },
        csrf,
      );
      setNewCourseTitle('');
      setNewCourseDescription('');
      setShowCreateCourseModal(false);
      setCoursesRefreshKey((k) => k + 1);
      loadOverview();
      showToast(`✅ تم إنشاء مسودة الدورة "${course.title}" وحفظها في الخادم.`);
    } catch (err) {
      showError(err, 'تعذر إنشاء الدورة التدريبية.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleScheduleLiveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSessionTitle.trim()) return;
    if (!sessionPathId || !sessionSubjectId || !sessionSkillId) {
      setSessionFormError('اختر المسار والمادة والمهارة قبل تأكيد الجدولة.');
      return;
    }
    setSessionFormError('');
    setSubmitting(true);
    try {
      const csrf = await getCsrfToken();
      const { lesson } = await contentClient.createLesson(
        {
          pathId: sessionPathId,
          subjectId: sessionSubjectId,
          title: newSessionTitle.trim(),
          description: newSessionTitle.trim(),
          type: newSessionType,
          contentText: '',
          durationSeconds: Math.max(60, newSessionDuration * 60),
          videoUrl: '',
          videoSource: '',
          meetingUrl: newSessionMeetingUrl.trim(),
          meetingAt: newSessionMeetingAt ? new Date(newSessionMeetingAt).toISOString() : null,
          recordingUrl: '',
          joinInstructions: '',
          showRecording: false,
          isVisible: true,
          isLocked: false,
          skillIds: [sessionSkillId],
          assetIds: [],
        },
        csrf,
      );
      setNewSessionTitle('');
      setNewSessionMeetingUrl('');
      setNewSessionMeetingAt('');
      setShowScheduleLiveModal(false);
      loadLiveLessons();
      showToast(`✅ تم جدولة اللقاء "${lesson.title}" وحفظه كمسودة.`);
    } catch (err) {
      showError(err, 'تعذر جدولة اللقاء المباشر.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLessonWorkflow = async (lesson: LessonSummary) => {
    if (lesson.workflowStatus === 'approved') {
      showToast('ℹ️ اللقاء معتمد من الإدارة ولا يمكن للمدرب تغيير اعتماده ذاتياً.');
      return;
    }
    const nextStatus: 'pending_review' | 'draft' =
      lesson.workflowStatus === 'pending_review' ? 'draft' : 'pending_review';
    try {
      const csrf = await getCsrfToken();
      await contentClient.lessonWorkflow(
        lesson.id,
        lesson.revision,
        nextStatus,
        'تحديث من لوحة المدرب',
        csrf,
      );
      loadLiveLessons();
      showToast(
        nextStatus === 'pending_review'
          ? `✅ تم إرسال اللقاء "${lesson.title}" للمراجعة والاعتماد`
          : `⚠️ تم سحب اللقاء "${lesson.title}" إلى المسودة`,
      );
    } catch (err) {
      showError(err, 'تعذر تحديث حالة اللقاء.');
    }
  };

  const handleDeleteLesson = async (lesson: LessonSummary) => {
    try {
      const csrf = await getCsrfToken();
      await contentClient.deleteRecord('lesson', lesson.id, csrf);
      setLiveLessons((prev) => prev.filter((item) => item.id !== lesson.id));
      showToast(`🗑️ تم حذف اللقاء "${lesson.title}".`);
    } catch (err) {
      showError(err, 'تعذر حذف اللقاء المباشر.');
    }
  };

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuizTitle.trim() || !user?.id) return;
    if (!selectedPathId || !selectedSubjectId) {
      setQuizFormError('المسار والمادة غير محددين بعد؛ حدّدهما من تبويب دوراتي ومساراتي قبل إنشاء الاختبار.');
      return;
    }
    setQuizFormError('');
    setSubmitting(true);
    try {
      const csrf = await getCsrfToken();
      const isMock = newQuizKind === 'mock';
      const code = `TRN-${Date.now().toString(36).toUpperCase()}`;
      const createUuid = () => {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
        const bytes = new Uint8Array(16);
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes);
        else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      };
      const sectionId = isMock ? createUuid() : '';
      await assessmentClient.create(
        {
          code,
          ownerType: 'teacher',
          ownerUserId: user.id,
          ownerSchoolId: '',
          assignedTeacherId: user.id,
          isVisible: true,
          version: {
            version: 1,
            accessType: 'private',
            title: newQuizTitle.trim(),
            description: '',
            pathId: selectedPathId,
            subjectId: isMock ? '' : selectedSubjectId,
            kind: isMock ? 'mock' : 'normal',
            normalMode: isMock ? '' : newQuizKind,
            showExplanations: true,
            showAnswers: true,
            showResultsReport: true,
            returnToSourceOnFinish: true,
            maxAttempts: 3,
            passingScore: newQuizPassingScore,
            timeLimitSeconds: newQuizTimeMinutes > 0 ? newQuizTimeMinutes * 60 : null,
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
            revisionNote: 'إنشاء من لوحة المدرب',
          },
          sections: isMock
            ? [
                {
                  id: sectionId,
                  title: newQuizTitle.trim(),
                  subjectId: selectedSubjectId,
                  sortOrder: 0,
                  timeLimitSeconds: newQuizTimeMinutes > 0 ? newQuizTimeMinutes * 60 : null,
                  domain: 'general',
                  strictLock: false,
                },
              ]
            : [],
          questions: [],
        },
        csrf,
      );
      setNewQuizTitle('');
      setShowCreateQuizModal(false);
      loadQuizzes();
      showToast(`✅ تم إنشاء الاختبار "${newQuizTitle.trim()}" كمسودة في الخادم.`);
    } catch (err) {
      showError(err, 'تعذر إنشاء الاختبار.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleQuizStatus = async (quiz: AssessmentSummary) => {
    if (quiz.workflowStatus === 'approved') {
      showToast('ℹ️ الاختبار معتمد من الإدارة ولا يمكن للمدرب تعديل اعتماده ذاتياً.');
      return;
    }
    const nextStatus: AssessmentWorkflowStatus =
      quiz.workflowStatus === 'pending_review' ? 'draft' : 'pending_review';
    try {
      const csrf = await getCsrfToken();
      await assessmentClient.workflow(
        quiz.id,
        quiz.revision || 1,
        nextStatus,
        'تحديث الحالة من لوحة المدرب',
        csrf,
      );
      loadQuizzes();
      showToast(
        nextStatus === 'pending_review'
          ? `✅ تم إرسال الاختبار "${quiz.title}" للمراجعة والاعتماد`
          : `⚠️ تم سحب الاختبار "${quiz.title}" إلى المسودة`,
      );
    } catch (err) {
      showError(err, 'تعذر تحديث حالة الاختبار.');
    }
  };

  const handleOpenQuizPreview = async (quizId: string) => {
    setPreviewLoading(true);
    try {
      const { assessment } = await assessmentClient.get(quizId);
      setPreviewQuiz(assessment);
    } catch (err) {
      showError(err, 'تعذر تحميل تفاصيل الاختبار.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDeleteQuiz = async (quiz: AssessmentSummary) => {
    try {
      const csrf = await getCsrfToken();
      await assessmentClient.deleteAssessment(quiz.id, csrf);
      setQuizzes((prev) => prev.filter((item) => item.id !== quiz.id));
      showToast(`🗑️ تم حذف الاختبار "${quiz.title}".`);
    } catch (err) {
      showError(err, 'تعذر حذف الاختبار.');
    }
  };

  const handleCreateQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestionText.trim() || !selectedPathId || !selectedSubjectId || !newQuestionSkillId || !user?.id) {
      return;
    }
    const filledOptions = newQuestionOptions.map((text) => ({ text: text.trim(), assetId: '' }));
    if (filledOptions.some((opt) => !opt.text)) {
      showError(null, 'يرجى تعبئة جميع الخيارات الأربعة.');
      return;
    }
    const subSkill = (taxonomy?.skills ?? []).find(
      (sk) => sk.kind === 'sub' && sk.parentSkillId === newQuestionSkillId,
    );
    const skillLinks: Array<{ skillId: string; relationType: 'main' | 'sub' }> = [
      { skillId: newQuestionSkillId, relationType: 'main' },
    ];
    if (subSkill) {
      skillLinks.push({ skillId: subSkill.id, relationType: 'sub' });
    }
    setSubmitting(true);
    try {
      const csrf = await getCsrfToken();
      await questionBankClient.create(
        {
          questionCode: `TRN-Q-${Date.now().toString(36).toUpperCase()}`,
          ownerType: 'teacher',
          ownerId: user.id,
          assignedTeacherId: user.id,
          version: {
            pathId: selectedPathId,
            subjectId: selectedSubjectId,
            type: 'mcq',
            text: newQuestionText.trim(),
            imageAssetId: '',
            imageAlt: '',
            optionsEmbeddedInImage: false,
            correctOptionIndex: newQuestionCorrectIdx,
            explanation: newQuestionExplanation.trim(),
            hint: '',
            solvingStrategy: '',
            videoUrl: '',
            sourceMeta: {},
            aiContext: {},
            voiceExplanation: {},
            difficulty: newQuestionDifficulty,
            examType: '',
            source: 'trainer_dashboard',
            year: null,
            revisionNote: 'إنشاء من لوحة المدرب',
            options: filledOptions,
            skillLinks,
          },
        },
        csrf,
      );
      setNewQuestionText('');
      setNewQuestionOptions(['', '', '', '']);
      setNewQuestionExplanation('');
      setShowCreateQuestionModal(false);
      loadQuestions();
      showToast('✅ تم إضافة السؤال الجديد وحفظه في الخادم كمسودة.');
    } catch (err) {
      showError(err, 'تعذر حفظ السؤال.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewerDecision = async (q: QuestionSummary, decision: 'approved' | 'rejected') => {
    const notes = (reviewNotesById[q.id] || '').trim();
    if (decision === 'rejected' && !notes) {
      showError(null, 'أدخل سبب الإرجاع للتعديل قبل رفض السؤال.');
      return;
    }
    try {
      const csrf = await getCsrfToken();
      await questionBankClient.workflow(q.id, q.currentVersion, decision, notes, csrf);
      showToast(decision === 'approved' ? '✅ تم اعتماد السؤال أكاديميًا' : '↩️ تم إرجاع السؤال للمؤلف للتعديل');
      loadQuestions();
    } catch (err) {
      showError(err, 'تعذر تحديث قرار المراجعة العلمية.');
    }
  };

  const toggleQuestionStatus = async (q: QuestionSummary) => {
    if (q.workflowStatus === 'approved') {
      showToast('ℹ️ السؤال معتمد ولا يمكن للمدرب تغيير حالة الاعتماد ذاتياً.');
      return;
    }
    const nextStatus: 'pending_review' | 'draft' =
      q.workflowStatus === 'pending_review' ? 'draft' : 'pending_review';
    try {
      const csrf = await getCsrfToken();
      await questionBankClient.workflow(
        q.id,
        q.currentVersion || 1,
        nextStatus,
        'مراجعة المدرب',
        csrf,
      );
      loadQuestions();
      showToast(
        nextStatus === 'pending_review'
          ? '✅ تم إرسال السؤال للمراجعة والاعتماد'
          : '⚠️ تم سحب السؤال إلى المسودة',
      );
    } catch (err) {
      showError(err, 'تعذر تحديث حالة السؤال.');
    }
  };

  const handleOpenQuestionPreview = async (q: QuestionSummary) => {
    setPreviewLoading(true);
    try {
      const { question } = await questionBankClient.get(q.id);
      setPreviewQuestion(question);
    } catch {
      try {
        const { question: preview } = await questionBankClient.getApprovedQuestionPreview(q.id);
        const options = (preview.options || []).map((opt, idx) => ({
          index: opt.index ?? idx,
          text: opt.text || preview.embeddedOptionTexts?.[idx] || '',
          assetId: opt.assetId || '',
        }));
        setPreviewQuestion({
          ...q,
          currentVersion: preview.version ?? q.currentVersion,
          questionCode: preview.questionCode || q.questionCode,
          text: preview.text || q.text,
          imageUrl: preview.imageUrl || q.imageUrl,
          difficulty: preview.difficulty || q.difficulty,
          options,
          approvedBy: '',
          approvedAt: null,
          reviewerNotes: '',
          revenueSharePercentage: null,
          version: {
            version: preview.version ?? q.currentVersion,
            type: q.type,
            text: preview.text || q.text || '',
            imageAssetId: q.imageAssetId || '',
            imageUrl: preview.imageUrl || q.imageUrl || '',
            imageAlt: '',
            optionsEmbeddedInImage: Boolean(q.optionsEmbeddedInImage),
            correctOptionIndex: null,
            explanation: '',
            hint: '',
            solvingStrategy: '',
            videoUrl: '',
            sourceMeta: {},
            aiContext: {},
            voiceExplanation: {},
            difficulty: preview.difficulty || q.difficulty,
            examType: q.examType,
            source: q.source,
            year: q.year,
            revisionNote: '',
          },
          skillLinks: [],
        });
      } catch (err) {
        showError(err, 'تعذر تحميل تفاصيل السؤال للمعاينة.');
      }
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleDeleteQuestion = async (q: QuestionSummary) => {
    try {
      const csrf = await getCsrfToken();
      await questionBankClient.deleteQuestion(q.id, csrf);
      setQuestions((prev) => prev.filter((item) => item.id !== q.id));
      showToast('🗑️ تم حذف السؤال من بنك المدرب.');
    } catch (err) {
      showError(err, 'تعذر حذف السؤال.');
    }
  };

  const handleLoadQaReplies = async (qaId: string) => {
    try {
      const res = await contentClient.qaReplies(qaId);
      setQaRepliesById((prev) => ({ ...prev, [qaId]: res.items || [] }));
    } catch (err) {
      showError(err, 'تعذر تحميل الردود.');
    }
  };

  const handleSendQaReply = async (qa: QaItem) => {
    const body = (qaReplyDrafts[qa.id] || '').trim();
    if (!body) return;
    try {
      const csrf = await getCsrfToken();
      const requestId = (() => {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
        const bytes = new Uint8Array(16);
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') crypto.getRandomValues(bytes);
        else for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256);
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
      })();
      await contentClient.qaCreateReply(qa.id, body, requestId, csrf);
      setQaReplyDrafts((prev) => ({ ...prev, [qa.id]: '' }));
      await handleLoadQaReplies(qa.id);
      loadQa();
      showToast(`✅ تم إرسال الرد على استفسار ${qa.authorName}`);
    } catch (err) {
      showError(err, 'تعذر إرسال الرد.');
    }
  };

  const handleResolveQa = async (qa: QaItem) => {
    try {
      const csrf = await getCsrfToken();
      await contentClient.qaResolve(qa.id, csrf);
      loadQa();
      showToast('✅ تم إغلاق الاستفسار كمحلول.');
    } catch (err) {
      showError(err, 'تعذر تحديث حالة الاستفسار.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/60 pb-20" dir="rtl">
      <div className="bg-gradient-to-l from-indigo-900 via-indigo-950 to-slate-950 text-white border-b border-indigo-800/40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 text-indigo-300 text-xs font-black mb-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-indigo-600/60 text-white">
                  <Star size={13} className="fill-amber-400 text-amber-400" />
                </span>
                <span>مدرب منصة المئة المعتمد (Platform Coach Workspace)</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-3">
                لوحة مدرب المنصة
                <span className="text-sm font-bold text-emerald-400 bg-emerald-500/20 border border-emerald-400/30 px-3 py-1 rounded-full">
                  {user?.name || 'المدرب'}
                </span>
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-indigo-200/80 max-w-2xl leading-relaxed">
                إدارة دوراتك التدريبية المركزية، اللقاءات المباشرة، بنك الأسئلة والاختبارات المعتمدة، وتحليل الأداء الفعلي من الخادم.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {user?.roles?.some((role) => role === 'teacher' || role === 'admin') && (
                <Link
                  to="/admin-dashboard/content?tab=courses"
                  className="flex items-center gap-2 rounded-2xl border border-indigo-300/50 px-5 py-3 text-xs font-black text-white hover:bg-indigo-800"
                >
                  <MessageSquare size={16} /> إدارة الدورات ومناقشات الدروس
                </Link>
              )}
              <button
                type="button"
                onClick={() => setShowScheduleLiveModal(true)}
                className="flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 px-5 py-3 text-xs sm:text-sm font-black text-white shadow-lg shadow-amber-500/20 active:scale-95 transition-all"
              >
                <Video size={16} /> جدولة لقاء تدريبي حي
              </button>
              <Link
                to="/admin-dashboard/content?tab=courses"
                className="flex items-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-5 py-3 text-xs sm:text-sm font-black text-white shadow-lg shadow-indigo-600/20"
              >
                <FilePlus2 size={16} /> إدارة الدورات الفعلية
              </Link>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-4">
        <div className="bg-white rounded-3xl p-2 shadow-sm border border-slate-100 flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: 'overview', label: 'نظرة عامة', icon: LayoutGrid },
            { id: 'courses', label: 'دوراتي ومساراتي', icon: BookOpen },
            { id: 'live-sessions', label: 'اللقاءات المباشرة', icon: Video },
            { id: 'quizzes', label: 'الاختبارات والتقييمات', icon: FileText },
            { id: 'questions', label: 'بنك الأسئلة والتمارين', icon: Target },
            { id: 'skills', label: 'رادار إتقان المتدربين', icon: Award },
            { id: 'qa', label: 'استفسارات الطلاب', icon: MessageSquare },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-black whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                    : 'text-slate-600 hover:text-indigo-600 hover:bg-slate-50'
                }`}
              >
                <Icon size={15} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {feedback && (
          <div role="status" className="mt-4 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-xs font-black text-emerald-800 flex items-center justify-between">
            <span>{feedback}</span>
            <button type="button" onClick={() => setFeedback('')} className="text-emerald-600 hover:text-emerald-800">
              <X size={16} />
            </button>
          </div>
        )}

        {errorBanner && (
          <div role="alert" className="mt-4 rounded-2xl bg-rose-50 border border-rose-200 p-4 text-xs font-black text-rose-800 flex items-center justify-between">
            <span>{errorBanner}</span>
            <button type="button" onClick={() => setErrorBanner('')} className="text-rose-600 hover:text-rose-800">
              <X size={16} />
            </button>
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <div className="mt-6 space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">إجمالي المتدربين</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                    <Users size={16} />
                  </span>
                </div>
                <div className="mt-3 text-2xl font-black text-slate-900">
                  {overviewLoading ? '...' : `${overview?.activeStudents ?? 0} طالب`}
                </div>
                <div className="mt-1 text-[11px] font-bold text-slate-500">
                  التسجيلات النشطة: {overview?.enrollments ?? 0}
                </div>
              </div>

              <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">الدورات النشطة</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <BookOpen size={16} />
                  </span>
                </div>
                <div className="mt-3 text-2xl font-black text-slate-900">
                  {overview?.courses?.total ?? 0} دورات
                </div>
                <div className="mt-1 text-[11px] font-bold text-indigo-600">
                  {overview?.courses?.published ?? 0} معتمدة · {overview?.courses?.pendingReview ?? 0} بانتظار المراجعة
                </div>
              </div>

              <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">متوسط نتائج الاختبارات</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <Target size={16} />
                  </span>
                </div>
                <div className="mt-3 text-2xl font-black text-slate-900">
                  {overview && overview.attemptCount > 0 && overview.avgScore !== null ? `${overview.avgScore.toFixed(1)}%` : 'غير متاح'}
                </div>
                <div className="mt-1 text-[11px] font-bold text-emerald-600">
                  {overview?.attemptCount ?? 0} محاولة مسجلة
                </div>
              </div>

              <div className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-500">معدل إكمال الدروس</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Star size={16} className="fill-amber-500 text-amber-500" />
                  </span>
                </div>
                <div className="mt-3 text-2xl font-black text-slate-900">
                  {overview?.completionRate != null ? `${Math.round(overview.completionRate)}%` : 'غير متاح'}
                </div>
                <div className="mt-1 text-[11px] font-bold text-slate-500">
                  {overview?.completedLessons ?? 0} درس مكتمل
                </div>
              </div>
            </div>

            {trainerScope ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-black text-slate-900">صلاحياتي ونطاق عملي المصرح به</h3>
                    <p className="text-xs text-slate-500">
                      المسارات المسندة: {trainerScope.pathIds.length} · المواد المسندة: {trainerScope.subjectIds.length}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs font-black">
                    {(trainerScope.permissions.manageCourses ||
                      trainerScope.permissions.manageLessons ||
                      trainerScope.permissions.manageFoundation ||
                      trainerScope.permissions.manageLibrary) ? (
                      <Link to="/admin-dashboard/content" className="rounded-xl bg-indigo-50 px-3 py-2 text-indigo-700 hover:bg-indigo-100">
                        إدارة المحتوى والدورات
                      </Link>
                    ) : null}
                    <Link to="/admin/quiz-gen" className="rounded-xl bg-violet-50 px-3 py-2 text-violet-700 hover:bg-violet-100">
                      مولد الأسئلة الذكي (AI)
                    </Link>
                    {trainerScope.permissions.manageQuestions ? (
                      <Link to="/admin-dashboard/questions" className="rounded-xl bg-emerald-50 px-3 py-2 text-emerald-700 hover:bg-emerald-100">
                        بنك الأسئلة
                      </Link>
                    ) : null}
                    {trainerScope.permissions.manageAssessments ? (
                      <Link to="/admin-dashboard/assessments" className="rounded-xl bg-amber-50 px-3 py-2 text-amber-800 hover:bg-amber-100">
                        الاختبارات
                      </Link>
                    ) : null}
                    {trainerScope.permissions.manageSkills ? (
                      <Link to="/admin-dashboard/skills" className="rounded-xl bg-sky-50 px-3 py-2 text-sky-700 hover:bg-sky-100">
                        المهارات
                      </Link>
                    ) : null}
                    {trainerScope.permissions.manageTaxonomy ? (
                      <Link to="/admin-dashboard/taxonomy" className="rounded-xl bg-purple-50 px-3 py-2 text-purple-700 hover:bg-purple-100">
                        المسارات والمواد
                      </Link>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            <div className="rounded-3xl border border-indigo-100 bg-gradient-to-l from-indigo-50/70 via-white to-white p-6 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-indigo-100 pb-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-600 text-white font-bold">
                    <BarChart3 size={20} />
                  </span>
                  <div>
                    <h2 className="text-base font-black text-slate-900">أداء موثّق من محرك التعلّم المركزي (Learning Insights)</h2>
                    <p className="text-xs text-slate-500">إحصائيات الإكمال الفعلي ومحاولات الاختبارات ومستحقات التدريب.</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => loadOverview()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white border border-indigo-200 px-3 py-1 text-xs font-black text-indigo-800 hover:bg-indigo-50"
                >
                  <RefreshCcw size={13} /> تحديث البيانات
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-5">
                <div className="rounded-2xl bg-white p-4 border border-slate-100">
                  <div className="text-xs font-bold text-slate-500">إكمال قابل للقياس</div>
                  <div className="mt-1.5 text-xl font-black text-slate-900">
                    {overview?.completionRate != null ? `${Math.round(overview.completionRate)}%` : 'غير متاح'}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">بناءً على تقدم المتدربين في دوراتك</div>
                </div>
                <div className="rounded-2xl bg-white p-4 border border-slate-100">
                  <div className="text-xs font-bold text-slate-500">محاولات الاختبارات</div>
                  <div className="mt-1.5 text-xl font-black text-slate-900">{overview?.attemptCount ?? 0} محاولة</div>
                  <div className="mt-1 text-[11px] text-emerald-600">
                    {overview && overview.attemptCount > 0 && overview.avgScore !== null ? `المتوسط: ${overview.avgScore.toFixed(1)}%` : 'لا توجد محاولات مسجلة بعد'}
                  </div>
                </div>
                <div className="rounded-2xl bg-white p-4 border border-slate-100">
                  <div className="text-xs font-bold text-slate-500">مستحقات التدريب</div>
                  <div className="mt-1.5 text-xl font-black text-slate-900">
                    {overview?.revenue?.available && overview.revenue.amountMinor != null
                      ? `${(overview.revenue.amountMinor / 100).toFixed(2)} ${overview.revenue.currency || 'SAR'}`
                      : 'غير متاح'}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {overview?.revenue?.reason || 'بيانات مستحقات المدربين غير مفعلة في هذا الحساب.'}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: COURSES */}
        {activeTab === 'courses' && user && (
          user.roles?.some((role) => role === 'teacher' || role === 'admin') ? (
            <div className="mt-6 space-y-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-black text-slate-900">الدورات والمسارات التدريبية</h2>
                  <p className="text-xs text-slate-500 mt-0.5">إدارة ومتابعة الدورات التدريبية المعتمدة والمسودات المحفوظة في الخادم.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreateCourseModal(true)}
                  className="flex items-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs font-black text-white shadow-sm"
                >
                  <Plus size={16} /> إنشاء دورة جديدة
                </button>
              </div>
              <TrainerCourses
                key={`${user.id}:${[...user.roles].sort().join(',')}:${coursesRefreshKey}`}
                actorId={user.id}
              />
            </div>
          ) : (
            <p role="alert" className="mt-6 rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-800">
              الدورات الإدارية متاحة للمدربين المخولين فقط.
            </p>
          )
        )}

        {/* TAB 3: LIVE SESSIONS */}
        {activeTab === 'live-sessions' && (
          <div className="mt-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-xl font-black text-slate-900">اللقاءات التدريبية الحية</h2>
                <p className="text-xs text-slate-500 mt-0.5">إدارة دروس البث المباشر المجدولة وحالة مراجعتها في المنصة.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowScheduleLiveModal(true)}
                className="flex items-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-600 px-4 py-2.5 text-xs font-black text-white shadow-sm"
              >
                <Video size={16} /> جدولة لقاء جديد
              </button>
            </div>

            {liveLoading ? (
              <div className="flex items-center justify-center p-10 text-slate-500 text-xs font-bold gap-2">
                <Loader2 size={16} className="animate-spin" /> جارٍ تحميل اللقاءات المباشرة...
              </div>
            ) : liveLessons.length === 0 ? (
              <div className="rounded-3xl border border-slate-100 bg-white p-8 text-center text-xs font-bold text-slate-500">
                لا توجد لقاءات مباشرة مجدولة حالياً.
              </div>
            ) : (
              <div className="space-y-4">
                {liveLessons.map((ls) => (
                  <div
                    key={ls.id}
                    className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-4">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700 font-black">
                        <Video size={22} />
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-black text-slate-700">
                            {statusLabel(ls.workflowStatus)}
                          </span>
                          <span className="text-xs font-bold text-slate-500">
                            {ls.type} · {Math.round((ls.durationSeconds || 0) / 60)} دقيقة
                          </span>
                        </div>
                        <h3 className="mt-1.5 text-base font-black text-slate-900">{ls.title}</h3>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {ls.workflowStatus !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => handleLessonWorkflow(ls)}
                          className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100"
                        >
                          {ls.workflowStatus === 'pending_review' ? 'سحب للمسودة' : 'إرسال للمراجعة'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteLesson(ls)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
                        title="حذف اللقاء"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: QUIZZES */}
        {activeTab === 'quizzes' && (
          <div className="mt-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-xl font-black text-slate-900">اختباراتي وتقييماتي التدريبية</h2>
                <p className="text-xs text-slate-500 mt-0.5">إنشاء الاختبارات وإرسالها للاعتماد ومتابعة حالتها الحقيقية.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateQuizModal(true)}
                className="flex items-center gap-1.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs font-black text-white shadow-sm"
              >
                <Plus size={16} /> إنشاء اختبار / تدريب
              </button>
            </div>

            {quizzesLoading ? (
              <div className="flex items-center justify-center p-10 text-slate-500 text-xs font-bold gap-2">
                <Loader2 size={16} className="animate-spin" /> جارٍ تحميل الاختبارات...
              </div>
            ) : quizzes.length === 0 ? (
              <div className="rounded-3xl border border-slate-100 bg-white p-8 text-center text-xs font-bold text-slate-500">
                لا توجد اختبارات مسجلة لك حتى الآن.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {quizzes.map((quiz) => (
                  <div key={quiz.id} className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-black text-indigo-700">
                            {quiz.kind === 'mock' ? 'محاكي' : quiz.normalMode === 'practice' ? 'تدريب' : 'اختبار'}
                          </span>
                          {quiz.workflowStatus === 'approved' ? (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black text-emerald-700 border border-emerald-100">
                              معتمد
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleQuizStatus(quiz)}
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-black border transition-colors ${
                                quiz.workflowStatus === 'rejected'
                                  ? 'bg-rose-50 text-rose-700 border-rose-100 hover:bg-rose-100'
                                  : quiz.workflowStatus === 'pending_review'
                                    ? 'bg-amber-50 text-amber-700 border-amber-100 hover:bg-amber-100'
                                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                              }`}
                            >
                              {quiz.workflowStatus === 'rejected'
                                ? 'مرفوض (إعادة للمراجعة)'
                                : quiz.workflowStatus === 'pending_review'
                                  ? 'قيد المراجعة (سحب)'
                                  : 'مسودة (إرسال للمراجعة)'}
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              const value = quiz.code || quiz.title;
                              if (!navigator.clipboard?.writeText) {
                                showError(null, 'الحافظة غير متاحة في هذا المتصفح.');
                                return;
                              }
                              void navigator.clipboard
                                .writeText(value)
                                .then(() => showToast(`✅ تم نسخ رمز الاختبار "${value}"`))
                                .catch(() => showError(null, 'تعذر نسخ رمز الاختبار إلى الحافظة.'));
                            }}
                            className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                            title="نسخ رمز الاختبار"
                          >
                            <Copy size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenQuizPreview(quiz.id)}
                            className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
                            title="معاينة الاختبار"
                          >
                            <Eye size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuiz(quiz)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                            title="حذف"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      <h3 className="mt-3 font-black text-slate-900 text-sm leading-snug">{quiz.title}</h3>
                      <p className="text-xs text-slate-500 font-bold mt-1" dir="ltr">
                        {quiz.code} · الإصدار {quiz.currentVersion}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] font-bold text-slate-500">
                      <span>{quiz.isPublished ? 'منشور للطلاب' : 'غير منشور'}</span>
                      <span>المراجعة #{quiz.revision}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 5: QUESTIONS BANK */}
        {activeTab === 'questions' && (
          <div className="mt-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h2 className="text-xl font-black text-slate-900">بنك الأسئلة والتمارين للمدرب</h2>
                <p className="text-xs text-slate-500 mt-0.5">أسئلتك التدريبية المسجلة مع المعاينة الحقيقية وإرسال المراجعة.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateQuestionModal(true)}
                className="flex items-center gap-1.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-xs font-black text-white shadow-sm"
              >
                <Plus size={16} /> إضافة سؤال جديد
              </button>
            </div>

            {questionsLoading ? (
              <div className="flex items-center justify-center p-10 text-slate-500 text-xs font-bold gap-2">
                <Loader2 size={16} className="animate-spin" /> جارٍ تحميل الأسئلة...
              </div>
            ) : questions.length === 0 ? (
              <div className="rounded-3xl border border-slate-100 bg-white p-8 text-center text-xs font-bold text-slate-500">
                لا توجد أسئلة مسندة لك حتى الآن.
              </div>
            ) : (
              <div className="space-y-3">
                {questions.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 leading-relaxed">{q.text || q.questionCode}</p>
                      <div className="flex flex-wrap items-center gap-2 mt-2 text-[10px] font-bold text-slate-500">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5" dir="ltr">{q.questionCode}</span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5">
                          صعوبة: {q.difficulty === 'hard' ? 'صعب' : q.difficulty === 'easy' ? 'سهل' : 'متوسط'}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5">الإصدار {q.currentVersion}</span>
                        {q.assignedTeacherId === user?.id ? (
                          <span className="rounded-md bg-sky-50 px-2 py-0.5 text-sky-800">مؤلف مكلف</span>
                        ) : null}
                        {q.assignedReviewerId === user?.id ? (
                          <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-indigo-800">مراجع علمي مكلف</span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
                      {q.workflowStatus === 'approved' ? (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-black text-emerald-700 border border-emerald-100">
                          معتمد
                        </span>
                      ) : q.assignedReviewerId === user?.id &&
                        q.assignedTeacherId !== user?.id &&
                        trainerScope?.permissions.canPublish ? (
                        q.workflowStatus === 'pending_review' ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              aria-label={`ملاحظة مراجعة ${q.questionCode}`}
                              placeholder="سبب الإرجاع أو ملاحظة المراجع..."
                              value={reviewNotesById[q.id] || ''}
                              onChange={(e) => setReviewNotesById((prev) => ({ ...prev, [q.id]: e.target.value }))}
                              className="w-44 rounded-lg border bg-white px-2 py-1 text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => void handleReviewerDecision(q, 'rejected')}
                              className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-black text-amber-800 border border-amber-200 hover:bg-amber-100"
                            >
                              إرجاع للتعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleReviewerDecision(q, 'approved')}
                              className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-black text-white hover:bg-emerald-700"
                            >
                              اعتماد أكاديمي
                            </button>
                          </div>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-black text-slate-700">
                            بانتظار إرسال المؤلف ({q.workflowStatus})
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleQuestionStatus(q)}
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-black border transition-colors ${
                            q.workflowStatus === 'rejected'
                              ? 'bg-rose-50 text-rose-700 border-rose-100 hover:bg-rose-100'
                              : q.workflowStatus === 'pending_review'
                                ? 'bg-amber-50 text-amber-700 border-amber-100 hover:bg-amber-100'
                                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                          }`}
                        >
                          {q.workflowStatus === 'rejected'
                            ? 'مرفوض (إعادة للمراجعة)'
                            : q.workflowStatus === 'pending_review'
                              ? 'قيد المراجعة (سحب)'
                              : 'مسودة (إرسال للمراجعة)'}
                        </button>
                      )}

                      <div className="flex items-center gap-1 border-r border-slate-200 pr-2 mr-1">
                        <button
                          type="button"
                          onClick={() => {
                            const value = q.text || q.questionCode;
                            if (!navigator.clipboard?.writeText) {
                              showError(null, 'الحافظة غير متاحة في هذا المتصفح.');
                              return;
                            }
                            void navigator.clipboard
                              .writeText(value)
                              .then(() => showToast('✅ تم نسخ نص السؤال إلى الحافظة'))
                              .catch(() => showError(null, 'تعذر نسخ نص السؤال إلى الحافظة.'));
                          }}
                          className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
                          title="نسخ"
                        >
                          <Copy size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenQuestionPreview(q)}
                          className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg transition-colors"
                          title="معاينة"
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteQuestion(q)}
                          className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                          title="حذف"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 6: SKILLS RADAR */}
        {activeTab === 'skills' && (
          <div className="mt-6 space-y-6">
            <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs">
              <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
                <Award className="text-indigo-600" size={22} /> رادار إتقان المهارات لطلاب الدورات
              </h2>
              <p className="text-xs text-slate-500 mt-1">تشخيص مباشر للمهارات ضمن نطاق مساراتك وموادك المسندة.</p>

              {(overview?.skills ?? []).length === 0 ? (
                <div className="mt-6 rounded-2xl border border-slate-100 bg-slate-50 p-6 text-center text-xs font-bold text-slate-500">
                  لا توجد بيانات إتقان مسجلة ضمن نطاق موادك حتى الآن.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
                  {overview!.skills.map((sk) => {
                    const pct = Math.round(sk.mastery);
                    const badge = pct >= 80 ? 'متقن 🟢' : pct >= 65 ? 'يحتاج دعم 🟡' : 'حرج 🔴';
                    return (
                      <div key={sk.skillId} className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
                        <div className="flex justify-between items-start gap-2">
                          <span className="text-xs font-black text-slate-900">{sk.skillName}</span>
                          <span className="text-[10px] font-bold">{badge}</span>
                        </div>
                        <div className="mt-3 flex items-center justify-between text-xs font-black">
                          <span className="text-slate-500">نسبة الإتقان ({sk.evidenceCount} شاهد)</span>
                          <span className={pct < 65 ? 'text-rose-600' : 'text-emerald-700'}>{pct}%</span>
                        </div>
                        <div className="mt-2 h-2 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${pct < 65 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 7: Q&A */}
        {activeTab === 'qa' && (
          <div className="mt-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-black text-slate-900">استفسارات المتدربين وأسئلة الدروس</h2>
              <button
                type="button"
                onClick={() => loadQa()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCcw size={13} /> تحديث
              </button>
            </div>
            {qaLoading ? (
              <div className="flex items-center justify-center p-10 text-slate-500 text-xs font-bold gap-2">
                <Loader2 size={16} className="animate-spin" /> جارٍ تحميل الاستفسارات...
              </div>
            ) : qaItems.length === 0 ? (
              <div className="rounded-3xl border border-slate-100 bg-white p-8 text-center text-xs font-bold text-slate-500">
                لا توجد استفسارات من الطلاب حالياً.
              </div>
            ) : (
              <div className="space-y-3">
                {qaItems.map((item) => {
                  const loadedReplies = qaRepliesById[item.id];
                  return (
                    <div key={item.id} className="rounded-3xl border border-slate-100 bg-white p-5 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-black text-xs">
                            {item.authorName.slice(0, 1)}
                          </div>
                          <div>
                            <b className="text-xs font-black text-slate-900 block">{item.authorName}</b>
                            <span className="text-[10px] text-slate-400 font-bold">
                              {item.courseTitle || item.subjectName} · {item.repliesCount} ردود
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                              item.isResolved
                                ? 'bg-emerald-50 text-emerald-700'
                                : item.hasAnswer
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {item.isResolved ? 'محلول ✓' : item.hasAnswer ? 'تم الرد' : 'بانتظار ردك'}
                          </span>
                          {!item.isResolved && (
                            <button
                              type="button"
                              onClick={() => handleResolveQa(item)}
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[10px] font-black text-emerald-700 hover:bg-emerald-100"
                            >
                              تحديد كمحلول
                            </button>
                          )}
                        </div>
                      </div>

                      <p className="mt-3 text-xs sm:text-sm font-bold text-slate-800 leading-relaxed bg-slate-50 p-3 rounded-2xl border border-slate-100">
                        {item.question}
                      </p>

                      {item.latestReply && !loadedReplies && (
                        <div className="mt-3 mr-4 p-3 rounded-2xl bg-indigo-50 border border-indigo-100 text-xs font-bold text-indigo-900">
                          <b className="block font-black text-indigo-950 mb-1">{item.latestReplyBy || 'أحدث رد'}:</b>
                          {item.latestReply}
                        </div>
                      )}

                      {loadedReplies && loadedReplies.length > 0 && (
                        <div className="mt-3 mr-4 space-y-2">
                          {loadedReplies.map((r) => (
                            <div key={r.id} className="p-3 rounded-2xl bg-indigo-50 border border-indigo-100 text-xs font-bold text-indigo-900">
                              <b className="block font-black text-indigo-950 mb-1">{r.authorName}:</b>
                              {r.body}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleLoadQaReplies(item.id)}
                          className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
                        >
                          عرض كل الردود ({item.repliesCount})
                        </button>
                        <input
                          type="text"
                          value={qaReplyDrafts[item.id] || ''}
                          onChange={(e) => setQaReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                          placeholder="اكتب ردك التوجيهي للطالب..."
                          className="flex-1 min-w-[200px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleSendQaReply(item)}
                          className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-black text-white hover:bg-indigo-700"
                        >
                          <Send size={13} /> إرسال الرد
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Create Course Modal */}
      {showCreateCourseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <FilePlus2 className="text-indigo-600" size={18} /> إنشاء دورة تدريبية جديدة
              </h3>
              <button type="button" onClick={() => setShowCreateCourseModal(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateCourse} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">عنوان الدورة التدريبية</label>
                <input
                  type="text"
                  required
                  value={newCourseTitle}
                  onChange={(e) => setNewCourseTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المسار</label>
                  <select
                    value={selectedPathId}
                    onChange={(e) => setSelectedPathId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    {scopedPaths.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المادة</label>
                  <select
                    value={selectedSubjectId}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    {scopedSubjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المهارة</label>
                <select
                  value={courseSkillId}
                  onChange={(e) => {
                    setCourseSkillId(e.target.value);
                    setCourseFormError('');
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                >
                  <option value="">اختر المهارة المرتبطة بالدورة</option>
                  {subjectSkills.map((skill) => (
                    <option key={skill.id} value={skill.id}>{skill.name}</option>
                  ))}
                </select>
              </div>
              {!taxonomy ? (
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500">جارٍ تحميل المسارات والمواد...</p>
              ) : null}
              {courseFormError ? (
                <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-black text-rose-700">{courseFormError}</p>
              ) : null}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المستوى</label>
                  <select
                    value={newCourseLevel}
                    onChange={(e) => setNewCourseLevel(e.target.value as typeof newCourseLevel)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    <option value="beginner">مبتدئ</option>
                    <option value="intermediate">متوسط</option>
                    <option value="advanced">متقدم</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المدة (دقائق)</label>
                  <input
                    type="number"
                    min="10"
                    value={newCourseDuration}
                    onChange={(e) => setNewCourseDuration(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">وصف مختصر</label>
                <textarea
                  rows={2}
                  value={newCourseDescription}
                  onChange={(e) => setNewCourseDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateCourseModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                  إلغاء
                </button>
                <button type="submit" disabled={submitting} className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50">
                  {submitting ? 'جارٍ الحفظ...' : 'حفظ في الخادم'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Schedule Live Session Modal */}
      {showScheduleLiveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Video className="text-amber-500" size={18} /> جدولة لقاء تدريبي حي
              </h3>
              <button type="button" onClick={() => setShowScheduleLiveModal(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleScheduleLiveSession} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">عنوان اللقاء</label>
                <input
                  type="text"
                  required
                  value={newSessionTitle}
                  onChange={(e) => setNewSessionTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المسار</label>
                  <select
                    value={sessionPathId}
                    onChange={(e) => {
                      setSessionPathId(e.target.value);
                      setSessionSubjectId('');
                      setSessionFormError('');
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    {scopedPaths.length === 0 ? <option value="">لا توجد مسارات متاحة</option> : null}
                    {scopedPaths.map((path) => (
                      <option key={path.id} value={path.id}>{path.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المادة</label>
                  <select
                    value={sessionSubjectId}
                    onChange={(e) => {
                      setSessionSubjectId(e.target.value);
                      setSessionSkillId('');
                      setSessionFormError('');
                    }}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    {sessionSubjects.length === 0 ? <option value="">لا توجد مواد متاحة</option> : null}
                    {sessionSubjects.map((subject) => (
                      <option key={subject.id} value={subject.id}>{subject.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">المهارة</label>
                <select
                  value={sessionSkillId}
                  onChange={(e) => {
                    setSessionSkillId(e.target.value);
                    setSessionFormError('');
                  }}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                >
                  <option value="">اختر المهارة المرتبطة باللقاء</option>
                  {sessionSkills.map((skill) => (
                    <option key={skill.id} value={skill.id}>{skill.name}</option>
                  ))}
                </select>
              </div>
              {!taxonomy ? (
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500">جارٍ تحميل المسارات والمواد...</p>
              ) : null}
              {sessionFormError ? (
                <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-black text-rose-700">{sessionFormError}</p>
              ) : null}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المنصة</label>
                  <select
                    value={newSessionType}
                    onChange={(e) => setNewSessionType(e.target.value as typeof newSessionType)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    <option value="zoom">Zoom</option>
                    <option value="google_meet">Google Meet</option>
                    <option value="teams">Microsoft Teams</option>
                    <option value="live_youtube">YouTube Live</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المدة (دقائق)</label>
                  <input
                    type="number"
                    min="15"
                    value={newSessionDuration}
                    onChange={(e) => setNewSessionDuration(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">الموعد</label>
                  <input
                    type="datetime-local"
                    value={newSessionMeetingAt}
                    onChange={(e) => setNewSessionMeetingAt(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">رابط البث (اختياري)</label>
                  <input
                    type="url"
                    value={newSessionMeetingUrl}
                    onChange={(e) => setNewSessionMeetingUrl(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    dir="ltr"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowScheduleLiveModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                  إلغاء
                </button>
                <button type="submit" disabled={submitting} className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-black text-white hover:bg-amber-600 disabled:opacity-50">
                  {submitting ? 'جارٍ الحفظ...' : 'تأكيد الجدولة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Quiz Modal */}
      {showCreateQuizModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">إنشاء اختبار تدريبي جديد</h3>
              <button type="button" onClick={() => setShowCreateQuizModal(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateQuiz} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">عنوان الاختبار</label>
                <input
                  type="text"
                  required
                  value={newQuizTitle}
                  onChange={(e) => setNewQuizTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">النوع</label>
                  <select
                    value={newQuizKind}
                    onChange={(e) => setNewQuizKind(e.target.value as typeof newQuizKind)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    <option value="exam">اختبار</option>
                    <option value="practice">تدريب</option>
                    <option value="mock">محاكي</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">نسبة النجاح %</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={newQuizPassingScore}
                    onChange={(e) => setNewQuizPassingScore(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المدة (دقائق)</label>
                  <input
                    type="number"
                    min="5"
                    value={newQuizTimeMinutes}
                    onChange={(e) => setNewQuizTimeMinutes(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  />
                </div>
              </div>
              {!taxonomy ? (
                <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500">جارٍ تحميل المسارات والمواد...</p>
              ) : null}
              {quizFormError ? (
                <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-black text-rose-700">{quizFormError}</p>
              ) : null}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateQuizModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                  إلغاء
                </button>
                <button type="submit" disabled={submitting} className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50">
                  {submitting ? 'جارٍ الحفظ...' : 'إنشاء الاختبار'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Question Modal */}
      {showCreateQuestionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto" dir="rtl">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-black text-slate-900">إضافة سؤال جديد</h3>
              <button type="button" onClick={() => setShowCreateQuestionModal(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateQuestion} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">نص السؤال</label>
                <textarea
                  rows={2}
                  required
                  value={newQuestionText}
                  onChange={(e) => setNewQuestionText(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">المهارة الرئيسية</label>
                  <select
                    value={newQuestionSkillId}
                    onChange={(e) => setNewQuestionSkillId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    {subjectSkills.map((sk) => (
                      <option key={sk.id} value={sk.id}>{sk.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">الصعوبة</label>
                  <select
                    value={newQuestionDifficulty}
                    onChange={(e) => setNewQuestionDifficulty(e.target.value as typeof newQuestionDifficulty)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    <option value="easy">سهل</option>
                    <option value="medium">متوسط</option>
                    <option value="hard">صعب</option>
                  </select>
                </div>
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-bold text-slate-700">الخيارات الأربعة (حدد الإجابة الصحيحة)</label>
                {newQuestionOptions.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="correctOpt"
                      checked={newQuestionCorrectIdx === idx}
                      onChange={() => setNewQuestionCorrectIdx(idx)}
                    />
                    <input
                      type="text"
                      required
                      value={opt}
                      onChange={(e) =>
                        setNewQuestionOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      placeholder={`الخيار ${idx + 1}`}
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-800"
                    />
                  </div>
                ))}
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">الشرح التوضيحي (اختياري)</label>
                <input
                  type="text"
                  value={newQuestionExplanation}
                  onChange={(e) => setNewQuestionExplanation(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCreateQuestionModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                  إلغاء
                </button>
                <button type="submit" disabled={submitting} className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50">
                  {submitting ? 'جارٍ الحفظ...' : 'حفظ السؤال'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quiz Preview Modal */}
      {previewQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">{previewQuiz.title}</h3>
                <span className="text-[11px] font-bold text-slate-500" dir="ltr">
                  {previewQuiz.code} · {statusLabel(previewQuiz.workflowStatus)}
                </span>
              </div>
              <button type="button" onClick={() => setPreviewQuiz(null)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs font-bold text-slate-700">
              <div className="rounded-xl bg-slate-50 p-3">عدد الأسئلة: {previewQuiz.questions.length}</div>
              <div className="rounded-xl bg-slate-50 p-3">درجة النجاح: {previewQuiz.version?.passingScore ?? 60}%</div>
            </div>
            <div className="flex justify-end pt-2">
              <button type="button" onClick={() => setPreviewQuiz(null)} className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-black text-white">
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Question Preview Modal (real options fetched from API) */}
      {(previewQuestion || previewLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
          <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
                  <Eye size={18} />
                </span>
                <div>
                  <h3 className="text-base font-black text-slate-900">معاينة السؤال التدريبي</h3>
                  {previewQuestion && (
                    <span className="text-[10px] text-slate-400 font-bold" dir="ltr">
                      {previewQuestion.questionCode} · v{previewQuestion.currentVersion}
                    </span>
                  )}
                </div>
              </div>
              <button type="button" onClick={() => setPreviewQuestion(null)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>

            {previewLoading ? (
              <div className="flex items-center justify-center py-8 text-xs font-bold text-slate-500 gap-2">
                <Loader2 size={16} className="animate-spin" /> جارٍ جلب خيارات السؤال...
              </div>
            ) : previewQuestion ? (
              <>
                <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4">
                  <p className="text-sm font-black text-slate-900 leading-relaxed">
                    {previewQuestion.version?.text || previewQuestion.text || previewQuestion.questionCode}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-black text-slate-700">خيارات الإجابة:</div>
                  {previewQuestion.options && previewQuestion.options.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-bold">
                      {previewQuestion.options.map((opt) => {
                        const isCorrect =
                          previewQuestion.version?.correctOptionIndex !== null &&
                          previewQuestion.version?.correctOptionIndex !== undefined &&
                          opt.index === previewQuestion.version.correctOptionIndex;
                        return (
                          <div
                            key={opt.index}
                            className={`rounded-xl border p-2.5 flex items-center justify-between ${
                              isCorrect
                                ? 'border-emerald-300 bg-emerald-50/70 text-emerald-800'
                                : 'border-slate-200 bg-white text-slate-700'
                            }`}
                          >
                            <span>{opt.text}</span>
                            {isCorrect && <Check size={14} className="text-emerald-600 shrink-0" />}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 font-bold">لا توجد خيارات نصية مسجلة لهذا السؤال.</p>
                  )}
                </div>

                {previewQuestion.version?.explanation && (
                  <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-3 text-xs text-indigo-900 font-bold">
                    الشرح: {previewQuestion.version.explanation}
                  </div>
                )}

                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-black text-slate-700">
                    {statusLabel(previewQuestion.workflowStatus)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewQuestion(null)}
                    className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-black text-white hover:bg-slate-800"
                  >
                    إغلاق المعاينة
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
