import { CourseAssessmentPlacementEditor } from './CourseAssessmentPlacementEditor';
import { courseFileURL } from '../../learning/courseFileURL';
import { CourseDiscussionEditor } from './CourseDiscussionEditor';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Award,
  BookOpen,
  CheckCircle2,
  DollarSign,
  ExternalLink,
  Eye,
  FileText,
  HelpCircle,
  Layers3,
  MessageSquare,
  Link2,
  Loader2,
  Play,
  Plus,
  Radio,
  Save,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Upload,
  Users,
  Video,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';

import { assessmentClient } from '../../assessment/api/assessment-client';
import type { AssessmentSummary } from '../../assessment/api/assessment-types';
import { commerceClient } from '../../commerce/api/commerce-client';
import { contentClient } from '../api/content-client';
import { courseOfferReadinessIssue } from '../courseOfferReadiness';
import { uploadMediaFile } from '../api/media-upload-client';
import type {
  CourseDetail,
  CourseLevel,
  CourseModule,
  LessonSummary,
  TaxonomyCore,
  TaxonomyFull,
  UpdateCourseInput,
} from '../api/content-types';

interface CourseEditorPanelProps {
  courseId: string;
  actorId: string;
  coreTaxonomy: TaxonomyCore;
  isAdmin: boolean;
  lockScope: boolean;
  getCsrfToken(): Promise<string>;
  onCancel(): void;
  onChanged(): void;
}

const levelOptions: Array<{ value: CourseLevel; label: string }> = [
  { value: 'beginner', label: 'مبتدئ' },
  { value: 'intermediate', label: 'متوسط' },
  { value: 'advanced', label: 'متقدم' },
];

function sortModules(modules: CourseModule[]) {
  return [...modules].sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
}

export function CourseEditorPanel({
  courseId,
  actorId,
  coreTaxonomy,
  isAdmin,
  lockScope,
  getCsrfToken,
  onCancel,
  onChanged,
}: CourseEditorPanelProps) {
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [taxonomy, setTaxonomy] = useState<TaxonomyFull>({ ...coreTaxonomy, skills: [] });
  const [lessonOptions, setLessonOptions] = useState<LessonSummary[]>([]);
  const [lessonHasMore, setLessonHasMore] = useState(false);
  const [lessonSearch, setLessonSearch] = useState('');
  const [debouncedLessonSearch, setDebouncedLessonSearch] = useState('');
  const [selectedLessonByModule, setSelectedLessonByModule] = useState<Record<string, string>>({});
  const [previewByModule, setPreviewByModule] = useState<Record<string, boolean>>({});
  const [activeTab, setActiveTab] = useState<'curriculum' | 'settings' | 'pricing' | 'files' | 'assessments' | 'discussions'>('curriculum');
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [pathId, setPathId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [instructorName, setInstructorName] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(0);
  const [level, setLevel] = useState<CourseLevel>('beginner');
  const [skillIds, setSkillIds] = useState<string[]>([]);
  const [isVisible, setIsVisible] = useState(false);
  const [dripContentEnabled, setDripContentEnabled] = useState(false);
  const [certificateEnabled, setCertificateEnabled] = useState(false);

  // Commercial & Pricing
  const [price, setPrice] = useState('');
  const [offerMode, setOfferMode] = useState<'' | 'free' | 'paid'>('');
  const [originalPrice, setOriginalPrice] = useState(0);
  const [currency, setCurrency] = useState('ر.س');

  // Marketing & Social Proof (Legacy Parity)
  const [fakeStudentsCount, setFakeStudentsCount] = useState(0);
  const [fakeRating, setFakeRating] = useState(5.0);
  const [trailerVideoUrl, setTrailerVideoUrl] = useState('');
  const [category, setCategory] = useState('القدرات العامة');

  // Central Assessments Integration
  const [approvedAssessments, setApprovedAssessments] = useState<AssessmentSummary[]>([]);
  const [assessmentLoadError, setAssessmentLoadError] = useState('');
  const [moreAssessments, setMoreAssessments] = useState(false);
  const [selectedQuizByModule, setSelectedQuizByModule] = useState<Record<string, string>>({});

  // Files & Attachments
  const [courseFiles, setCourseFiles] = useState<Array<{ id: string; title: string; size: string; url?: string; assetId?: string; access: 'free_preview' | 'enrolled_paid' }>>([]);
  const [newFileTitle, setNewFileTitle] = useState('');
  const [newFileSize, setNewFileSize] = useState('');
  const [newFileURL, setNewFileURL] = useState('');
  const [newFileAccess, setNewFileAccess] = useState<'free_preview' | 'enrolled_paid'>('free_preview');
  const [thumbnailAssetId, setThumbnailAssetId] = useState('');
  const [uploadingThumbnail, setUploadingThumbnail] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [fileUploadProgress, setFileUploadProgress] = useState(0);
  const [showStudentPreview, setShowStudentPreview] = useState(false);

  // Assessments
  const [courseAssessments, setCourseAssessments] = useState<Array<{ id: string; title: string; phase: 'pre_course' | 'during_course' | 'final_course'; durationMinutes: number; questionsCount: number; access: 'free_preview' | 'enrolled_paid'; quizId?: string }>>([]);

  function applyOffer(offer: CourseDetail['commerceOffer']) {
    setOfferMode(offer?.accessMode === 'free' || offer?.accessMode === 'paid' ? offer.accessMode : '');
    setPrice(offer ? String(offer.priceMinor / 100) : '');
    setCurrency(offer?.currency || 'SAR');
  }

  function applyCourse(row: CourseDetail) {
    setCourse(row);
    setPathId(row.pathId);
    setSubjectId(row.subjectId);
    setTitle(row.title);
    setDescription(row.description || '');
    setInstructorName(row.instructorName || '');
    setDurationMinutes(row.durationMinutes || 0);
    setLevel((row.level as CourseLevel) || 'beginner');
    setSkillIds(row.skillIds || []);
    setThumbnailAssetId(row.thumbnailAssetId || '');
    setIsVisible(row.isVisible);
    setDripContentEnabled(row.dripContentEnabled);
    setCertificateEnabled(row.certificateEnabled);

    let pres: any = {};
    try {
      if (row.presentation) {
        pres = typeof row.presentation === 'string' ? JSON.parse(row.presentation) : row.presentation;
      }
    } catch {
      // ignore
    }
    applyOffer(row.commerceOffer);
    setOriginalPrice(pres.originalPrice ?? 0);
    setFakeStudentsCount(pres.fakeStudentsCount ?? 0);
    setFakeRating(pres.fakeRating ?? 5.0);
    setTrailerVideoUrl(pres.trailerVideoUrl || '');
    setCategory(pres.category || 'القدرات العامة');
    setCourseFiles(Array.isArray(pres.files) ? pres.files : []);
    setCourseAssessments(Array.isArray(pres.assessments) ? pres.assessments : []);
  }

  async function refreshModules(signal?: AbortSignal) {
    const result = await contentClient.courseModules(courseId, signal);
    setModules(sortModules(result.modules));
  }

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    Promise.all([
      contentClient.course(courseId, controller.signal),
      contentClient.courseModules(courseId, controller.signal),
      contentClient.taxonomyFull(controller.signal),
    ])
      .then(([courseResult, moduleResult, taxonomyResult]) => {
        applyCourse(courseResult.course);
        setModules(sortModules(moduleResult.modules));
        setTaxonomy(taxonomyResult);
        // Load approved assessments from central assessment center for curriculum & assessments tabs
        assessmentClient.list({
          pathId: courseResult.course.pathId,
          subjectId: courseResult.course.subjectId,
          workflowStatus: 'approved',
          limit: 100,
        }, controller.signal).then((res) => {
          setApprovedAssessments(res.items || []);
          setMoreAssessments(res.hasMore);
          setAssessmentLoadError('');
        }).catch((cause: unknown) => {
          if (!controller.signal.aborted) setAssessmentLoadError(cause instanceof Error ? cause.message : 'تعذر تحميل الاختبارات.');
        });
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'تعذر تحميل تفاصيل الدورة.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [courseId]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedLessonSearch(lessonSearch.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [lessonSearch]);

  useEffect(() => {
    if (!course) return;
    const controller = new AbortController();
    contentClient
      .lessons(
        {
          page: 1,
          limit: 50,
          pathId: course.pathId,
          subjectId: course.subjectId,
          search: debouncedLessonSearch,
        },
        controller.signal,
      )
      .then((result) => {
        setLessonOptions(result.items);
        setLessonHasMore(result.hasMore);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'تعذر تحميل دروس المادة.');
      });
    return () => controller.abort();
  }, [course?.pathId, course?.subjectId, debouncedLessonSearch]);

  const subjects = useMemo(
    () => (taxonomy?.subjects || []).filter((subject) => !pathId || subject.pathId === pathId),
    [pathId, taxonomy?.subjects],
  );
  const skills = useMemo(
    () => (taxonomy?.skills || []).filter((skill) => skill.subjectId === subjectId),
    [subjectId, taxonomy?.skills],
  );
  const canMutate = Boolean(course && course.workflowStatus !== 'approved' && course.workflowStatus !== 'archived');

  useEffect(() => {
    if (subjectId && !subjects.some((subject) => subject.id === subjectId)) {
      setSubjectId('');
      setSkillIds([]);
    }
  }, [subjectId, subjects]);

  useEffect(() => {
    setSkillIds((current) => current.filter((id) => skills.some((skill) => skill.id === id)));
  }, [skills]);

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    if (!course || !canMutate) return;
    const normalizedTitle = title.trim();
    if (!pathId || !subjectId || !normalizedTitle || skillIds.length === 0) {
      setError('أكمل المسار والمادة والعنوان ومهارة واحدة على الأقل.');
      return;
    }

    const existingPres = typeof course.presentation === 'object' && course.presentation !== null
      ? (course.presentation as Record<string, any>)
      : {};

    const updatedPresentation = {
      ...existingPres,
      // Actual offer price and currency are owned by Commerce, never presentation.
      originalPrice: Math.max(0, Number(originalPrice) || 0),
      fakeStudentsCount: Math.max(0, Number(fakeStudentsCount) || 0),
      fakeRating: Math.min(5, Math.max(1, Number(fakeRating) || 5)),
      trailerVideoUrl: trailerVideoUrl.trim(),
      category: category.trim(),
      files: courseFiles,
      assessments: courseAssessments,
    };

    const input: UpdateCourseInput = {
      expectedRevision: course.revision,
      pathId,
      subjectId,
      title: normalizedTitle,
      description: description.trim(),
      instructorName: instructorName.trim() || 'فريق المنصة',
      durationMinutes: Math.max(0, Math.trunc(durationMinutes || 0)),
      level,
      ownerType: course.ownerType as UpdateCourseInput['ownerType'],
      ownerUserId: course.ownerUserId,
      ownerSchoolId: course.ownerSchoolId,
      assignedTeacherId: course.assignedTeacherId,
      revenueSharePercentage: course.revenueSharePercentage,
      isVisible,
      dripContentEnabled,
      certificateEnabled,
      thumbnailAssetId,
      presentation: updatedPresentation,
      skillIds,
    };

    setMutating(true);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.updateCourse(courseId, input, csrf);
      applyCourse(result.course);
      setNotice('تم حفظ إعدادات الدورة.');
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ الدورة.');
    } finally {
      setMutating(false);
    }
  }

  async function saveOffer(event: FormEvent) {
    event.preventDefault();
    if (!course || !canMutate || !isAdmin || mutating) return;
    const rawPrice = price.trim();
    const minor = offerMode === 'free' ? 0 : Math.round(Number(rawPrice) * 100);
    const currencyCode = currency === 'ر.س' ? 'SAR' : currency.trim().toUpperCase();
    if (!offerMode || (offerMode === 'paid' && (!/^\d+(?:\.\d{1,2})?$/.test(rawPrice) || !Number.isSafeInteger(minor) || minor <= 0)) || !/^[A-Z]{3}$/.test(currencyCode)) {
      setNotice('');
      setError('حدد نوع العرض صراحة، وأدخل سعرًا صالحًا للدورة المدفوعة.');
      return;
    }
    const previous = course.commerceOffer;
    const status = previous ? (previous.status === 'active' || previous.status === 'archived' ? previous.status : 'inactive') : 'active';
    setMutating(true);
    setError('');
    setNotice('');
    try {
      // Single authoritative CAS write. A stale price editor cannot first mutate the course.
      const { product } = await commerceClient.upsertCourseOffer(courseId, {
        accessMode: offerMode, priceMinor: minor, currency: currencyCode,
        status, isVisible: previous ? previous.isVisible : true,
        expectedOfferRevision: previous?.revision ?? 0,
        expectedCourseRevision: course.revision,
      }, await getCsrfToken());
      const offer: NonNullable<CourseDetail['commerceOffer']> = {
        productId: product.id, code: product.code, status: product.status,
        accessMode: product.accessMode, priceMinor: product.priceMinor,
        currency: product.currency, isVisible: product.isVisible, revision: product.revision,
      };
      setCourse(current => current ? { ...current, commerceOffer: offer } : current);
      applyOffer(offer);
      setNotice('تم حفظ عرض التجارة.');
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ عرض التجارة.');
    } finally {
      setMutating(false);
    }
  }

  async function addModule() {
    if (!course || !canMutate) return;
    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.createCourseModule(
        courseId,
        {
          expectedRevision: course.revision,
          title: 'قسم جديد',
          description: '',
          sortOrder: modules.length + 1,
          status: 'active',
        },
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      await refreshModules();
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إضافة القسم.');
    } finally {
      setMutating(false);
    }
  }

  function patchModule(moduleId: string, patch: Partial<CourseModule>) {
    setModules((current) =>
      current.map((module) => (module.id === moduleId ? { ...module, ...patch } : module)),
    );
  }

  async function saveModule(module: CourseModule, status: 'active' | 'archived' = module.status) {
    if (!course || !canMutate) return;
    const titleValue = module.title.trim();
    if (!titleValue) {
      setError('اكتب اسم القسم قبل الحفظ.');
      return;
    }
    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.updateCourseModule(
        courseId,
        module.id,
        {
          expectedRevision: course.revision,
          title: titleValue,
          description: module.description.trim(),
          sortOrder: Math.max(0, module.sortOrder),
          status,
        },
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      await refreshModules();
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ القسم.');
    } finally {
      setMutating(false);
    }
  }

  async function attachLesson(module: CourseModule) {
    if (!course || !canMutate) return;
    const lessonId = selectedLessonByModule[module.id] || '';
    if (!lessonId) {
      setError('اختر درسًا لربطه بالقسم.');
      return;
    }
    if (module.lessons.some((item) => item.lessonId === lessonId)) {
      setError('الدرس مرتبط بهذا القسم بالفعل.');
      return;
    }

    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.placeCourseLesson(
        courseId,
        module.id,
        lessonId,
        {
          expectedRevision: course.revision,
          sortOrder: module.lessons.length + 1,
          isPreview: Boolean(previewByModule[module.id]),
        },
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      setSelectedLessonByModule((current) => ({ ...current, [module.id]: '' }));
      setPreviewByModule((current) => ({ ...current, [module.id]: false }));
      await refreshModules();
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر ربط الدرس.');
    } finally {
      setMutating(false);
    }
  }

  async function removeLesson(module: CourseModule, lessonId: string) {
    if (!course || !canMutate) return;
    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const result = await contentClient.removeCourseLesson(
        courseId,
        module.id,
        lessonId,
        course.revision,
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      await refreshModules();
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إزالة الدرس من القسم.');
    } finally {
      setMutating(false);
    }
  }

  async function attachQuizToModule(module: CourseModule) {
    if (!course || !canMutate) return;
    const quizId = selectedQuizByModule[module.id];
    if (!quizId) return;
    const assessment = approvedAssessments.find((a) => a.id === quizId && a.isPublished);
    if (!assessment) return;

    setMutating(true);
    setError('');
    let createdLessonId = '';
    try {
      const csrf = await getCsrfToken();
      const lessonRes = await contentClient.createLesson({
        pathId: course.pathId,
        subjectId: course.subjectId,
        title: `اختبار: ${assessment.title}`,
        description: `اختبار تقييمي معتمد مستورد من مركز الاختبارات`,
        type: 'quiz',
        contentText: JSON.stringify({ quizId: assessment.id, kind: assessment.kind }),
        durationSeconds: 0,
        videoUrl: '',
        videoSource: '',
        meetingUrl: '',
        meetingAt: null,
        recordingUrl: '',
        joinInstructions: '',
        showRecording: false,
        isVisible: true,
        isLocked: false,
        skillIds: [],
        assetIds: [],
      }, csrf);

      createdLessonId = lessonRes.lesson.id;
      const isPreview = Boolean(previewByModule[module.id]);
      const result = await contentClient.placeCourseLesson(
        courseId,
        module.id,
        lessonRes.lesson.id,
        {
          expectedRevision: course.revision,
          sortOrder: module.lessons.length + 1,
          isPreview,
        },
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      await refreshModules();
      setSelectedQuizByModule((prev) => ({ ...prev, [module.id]: '' }));
      setNotice(`أُنشئ درس للاختبار "${assessment.title}". اعتمد الدرس، ثم انشر الدورة وفعّل موضع الاختبار لهذا الدرس من تبويب الاختبارات.`);
      onChanged();
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : 'تعذر ربط الاختبار بالقسم.';
      setError(createdLessonId ? `أُنشئ درس الاختبار لكن تعذر ربطه بالقسم: ${reason} الدرس محفوظ برقم ${createdLessonId}؛ أضفه من قائمة الدروس الموجودة بدل إنشائه مجددًا.` : reason);
    } finally {
      setMutating(false);
    }
  }

  async function toggleLessonPreview(module: CourseModule, lessonId: string, currentIsPreview: boolean) {
    if (!course || !canMutate) return;
    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const placement = module.lessons.find((l) => l.lessonId === lessonId);
      const result = await contentClient.placeCourseLesson(
        courseId,
        module.id,
        lessonId,
        {
          expectedRevision: course.revision,
          sortOrder: placement?.sortOrder || 1,
          isPreview: !currentIsPreview,
        },
        csrf,
      );
      setCourse({ ...course, revision: result.courseRevision });
      await refreshModules();
      setNotice('تم تحديث إعداد المعاينة المجانية للدرس.');
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تحديث إعداد المعاينة.');
    } finally {
      setMutating(false);
    }
  }

  async function moveModule(index: number, delta: -1 | 1) {
    if (!course || !canMutate) return;
    const sorted = modules.slice().sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const a = sorted[index];
    const b = sorted[targetIdx];
    const aOrder = a.sortOrder === b.sortOrder ? index + 1 : a.sortOrder;
    const bOrder = a.sortOrder === b.sortOrder ? targetIdx + 1 : b.sortOrder;

    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const res1 = await contentClient.updateCourseModule(
        courseId,
        a.id,
        { expectedRevision: course.revision, title: a.title, description: a.description, sortOrder: bOrder, status: a.status },
        csrf,
      );
      const res2 = await contentClient.updateCourseModule(
        courseId,
        b.id,
        { expectedRevision: res1.courseRevision, title: b.title, description: b.description, sortOrder: aOrder, status: b.status },
        csrf,
      );
      setCourse({ ...course, revision: res2.courseRevision });
      await refreshModules();
      setNotice('تم تحديث ترتيب الأقسام.');
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إعادة ترتيب الأقسام.');
    } finally {
      setMutating(false);
    }
  }

  async function moveLesson(module: CourseModule, index: number, delta: -1 | 1) {
    if (!course || !canMutate || module.status === 'archived') return;
    const sorted = module.lessons.slice().sort((a, b) => a.sortOrder - b.sortOrder || a.lessonId.localeCompare(b.lessonId));
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sorted.length) return;
    const a = sorted[index];
    const b = sorted[targetIdx];
    const aOrder = a.sortOrder === b.sortOrder ? index + 1 : a.sortOrder;
    const bOrder = a.sortOrder === b.sortOrder ? targetIdx + 1 : b.sortOrder;

    setMutating(true);
    setError('');
    try {
      const csrf = await getCsrfToken();
      const res1 = await contentClient.placeCourseLesson(
        courseId,
        module.id,
        a.lessonId,
        { expectedRevision: course.revision, sortOrder: bOrder, isPreview: a.isPreview },
        csrf,
      );
      const res2 = await contentClient.placeCourseLesson(
        courseId,
        module.id,
        b.lessonId,
        { expectedRevision: res1.courseRevision, sortOrder: aOrder, isPreview: b.isPreview },
        csrf,
      );
      setCourse({ ...course, revision: res2.courseRevision });
      await refreshModules();
      setNotice('تم تحديث ترتيب الدروس مع الحفاظ على تقدم الطلاب.');
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر إعادة ترتيب الدروس.');
    } finally {
      setMutating(false);
    }
  }

  const lessonName = (lessonId: string) =>
    lessonOptions.find((item) => item.id === lessonId)?.title || lessonId;

  if (loading) {
    return <main className="min-h-[calc(100vh-5rem)] bg-gray-50 p-10 text-center font-black text-gray-500">جاري تحميل الدورة...</main>;
  }
  if (!course) {
    return (
      <main className="min-h-[calc(100vh-5rem)] bg-gray-50 p-6">
        <div className="mx-auto max-w-4xl rounded-2xl border border-rose-100 bg-rose-50 p-5 text-sm font-bold text-rose-800">
          {error || 'تعذر فتح الدورة.'}
        </div>
      </main>
    );
  }

  return (
    <main className="bg-gray-50 p-1 sm:p-2">
      <div className="mx-auto max-w-6xl overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        <section className="flex items-center justify-between gap-3 border-b border-gray-200 bg-gray-50 p-4">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-400 transition hover:bg-gray-200 hover:text-gray-700"
              aria-label="إغلاق باني الدورة"
            >
              <X size={20} />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-black text-gray-800 sm:text-xl">تعديل الدورة (Master Builder)</h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold text-gray-500">
                <span className="truncate">{course.title}</span>
                <span>•</span>
                <span>Revision {course.revision}</span>
                <span>•</span>
                <span>{course.workflowStatus}</span>
                {course.isPublished ? <span className="text-emerald-700">• منشور</span> : null}
              </div>
            </div>
          </div>
          {activeTab !== 'curriculum' ? (
            <button
              type="submit"
              form="course-settings-form"
              disabled={!canMutate || mutating || (activeTab === 'pricing' && !isAdmin)}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-black text-white transition hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              {mutating ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}
              <span className="hidden sm:inline">{activeTab === 'pricing' ? 'حفظ عرض التجارة' : 'حفظ التغييرات'}</span>
            </button>
          ) : null}
        </section>

        {/* Top Course Readiness & Student Preview Strip */}
        {course && (() => {
          const issues: string[] = [];
          if (!course.title?.trim()) issues.push('اسم الدورة');
          if (!course.subjectId) issues.push('المادة');
          if (course.isVisible && !course.isPublished) issues.push('غير منشور');
          if (course.isVisible && course.workflowStatus !== 'approved') issues.push('ظاهر قبل الاعتماد');
          if (modules.length === 0) issues.push('لا توجد أقسام');
          const totalLessons = modules.reduce((acc, m) => acc + (m.lessons?.length || 0), 0);
          if (totalLessons === 0) issues.push('لا توجد دروس مضافة');
          const offerIssue = courseOfferReadinessIssue(course.commerceOffer);
          if (offerIssue) issues.push(offerIssue);

          const isReady = issues.length === 0;
          return (
            <div className={`mx-4 mt-4 p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
              isReady ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}>
              <div className="flex items-center gap-2">
                {isReady ? <CheckCircle2 size={18} className="text-emerald-600 shrink-0" /> : <AlertTriangle size={18} className="text-amber-600 shrink-0" />}
                <span className="text-xs font-black">
                  {isReady ? 'الدورة جاهزة للعرض على الطالب بالكامل' : `جاهزية العرض تحتاج ضبط: ${issues.join('، ')}`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="course-student-preview-btn"
                  onClick={() => setShowStudentPreview((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 text-xs font-black text-white hover:bg-indigo-700 shadow-xs cursor-pointer"
                >
                  <Eye size={14} />
                  {showStudentPreview ? 'إغلاق معاينة الطالب' : 'معاينة الطالب'}
                </button>
                <a
                  href={`/course-preview/${course.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white border border-gray-200 text-xs font-black text-gray-700 hover:bg-gray-50 shadow-xs"
                >
                  <ExternalLink size={14} />
                  معاينة صفحة الطالب ↗
                </a>
              </div>
            </div>
          );
        })()}

        {showStudentPreview ? (
          <section data-testid="course-student-preview" className="mx-4 mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-black text-indigo-700">معاينة منهج وتجربة الطالب</span>
                <h2 className="text-base font-black text-gray-900">{title || course.title}</h2>
                <p className="text-xs font-bold text-gray-600 mt-0.5">
                  {instructorName || course.instructorName} • {course.commerceOffer?.status === 'active' && course.commerceOffer.isVisible ? (course.commerceOffer.accessMode === 'free' ? 'مجانية' : `${course.commerceOffer.priceMinor / 100} ${course.commerceOffer.currency}`) : 'عرض غير متاح'} • {modules.length} أقسام
                </p>
              </div>
              <span className="rounded-lg bg-white px-3 py-1 text-xs font-black text-indigo-700 border border-indigo-100">
                {course.isPublished ? 'منشور' : 'مسودة قبل النشر'}
              </span>
            </div>
            <div className="space-y-2">
              {modules.slice().sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)).map((mod) => (
                <div key={mod.id} className="rounded-xl border border-indigo-100 bg-white p-3 space-y-2">
                  <div className="text-xs font-black text-gray-900">{mod.title}</div>
                  {mod.lessons.length === 0 ? (
                    <div className="text-xs text-gray-400">لا توجد دروس في هذا القسم.</div>
                  ) : (
                    <div className="space-y-1">
                      {mod.lessons.slice().sort((a, b) => a.sortOrder - b.sortOrder || a.lessonId.localeCompare(b.lessonId)).map((pl) => (
                        <div key={pl.lessonId} className="flex items-center justify-between text-xs font-bold text-gray-700 rounded-lg bg-slate-50 px-2.5 py-1.5">
                          <span>{lessonName(pl.lessonId)}</span>
                          <span className={pl.isPreview ? 'text-emerald-700' : 'text-amber-700'}>
                            {pl.isPreview ? 'معاينة مجانية' : 'ضمن الباقة / الاشتراك'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {lockScope ? (
          <div className="m-4 rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-800">
            نطاق المعلم مثبت على مسار ومادة هذه الدورة؛ تغيير التصنيف من هذه الشاشة غير متاح للمعلم.
          </div>
        ) : null}
        {!canMutate ? (
          <div className="m-4 rounded-xl border border-amber-100 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-800">
            الدورة {course.workflowStatus === 'approved' ? 'معتمدة' : 'مؤرشفة'}؛ لا يمكن تعديلها مباشرة. استخدم إجراءات إدارة الدورة أولًا.
          </div>
        ) : null}
        {notice ? <div className="mx-4 mb-4 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">{notice}</div> : null}
        {error ? <div className="mx-4 mb-4 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800">{error}</div> : null}

        <section className="flex border-b border-gray-200 bg-white px-4 sm:px-6 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('curriculum')}
            className={`flex items-center justify-center gap-2 border-b-2 px-4 py-4 text-xs sm:text-sm font-black transition shrink-0 cursor-pointer ${
              activeTab === 'curriculum' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <BookOpen size={17} />
            المنهج ({modules.reduce((acc, m) => acc + (m.lessons?.length || 0), 0)})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className={`flex items-center justify-center gap-2 border-b-2 px-4 py-4 text-xs sm:text-sm font-black transition shrink-0 cursor-pointer ${
              activeTab === 'settings' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <Layers3 size={17} />
            إعدادات الدورة
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pricing')}
            className={`flex items-center justify-center gap-2 border-b-2 px-4 py-4 text-xs sm:text-sm font-black transition shrink-0 cursor-pointer ${
              activeTab === 'pricing' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <Tag size={17} />
            الأسعار والتجارة
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('files')}
            className={`flex items-center justify-center gap-2 border-b-2 px-4 py-4 text-xs sm:text-sm font-black transition shrink-0 cursor-pointer ${
              activeTab === 'files' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <FileText size={17} />
            ملفات الدورة ({courseFiles.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('assessments')}
            className={`flex items-center justify-center gap-2 border-b-2 px-4 py-4 text-xs sm:text-sm font-black transition shrink-0 cursor-pointer ${
              activeTab === 'assessments' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            <Award size={17} />
            الاختبارات المرتبطة ({courseAssessments.length})
          </button>
          <button type="button" onClick={() => setActiveTab('discussions')} className={`flex items-center justify-center gap-2 border-b-2 px-4 py-4 text-xs sm:text-sm font-black transition shrink-0 ${activeTab === 'discussions' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            <MessageSquare size={17} /> مناقشات الدروس
          </button>
        </section>

        {activeTab === 'discussions' ? <div className="p-4 sm:p-6"><CourseDiscussionEditor key={`${actorId}:${course.id}`} course={course} modules={modules} getCsrfToken={getCsrfToken} /></div> : activeTab === 'settings' ? (
          <form id="course-settings-form" onSubmit={saveSettings} className="space-y-5 bg-gray-50 p-4 sm:p-6">
            <section className="grid gap-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 md:grid-cols-2">
              <label className="space-y-2 md:col-span-2">
                <span className="text-sm font-black text-gray-700">اسم الدورة *</span>
                <input disabled={!canMutate} value={title} maxLength={240} onChange={(event) => setTitle(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50" />
              </label>

              <label className="space-y-2">
                <span className="text-sm font-black text-gray-700">المسار *</span>
                <select disabled={!canMutate || lockScope} value={pathId} onChange={(event) => { setPathId(event.target.value); setSubjectId(''); setSkillIds([]); }} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50">
                  <option value="">اختر المسار</option>
                  {taxonomy.paths.map((path) => <option key={path.id} value={path.id}>{path.name}</option>)}
                </select>
              </label>

              <label className="space-y-2">
                <span className="text-sm font-black text-gray-700">المادة *</span>
                <select disabled={!canMutate || lockScope || !pathId} value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setSkillIds([]); }} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50">
                  <option value="">اختر المادة</option>
                  {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                </select>
              </label>

              <label className="space-y-2">
                <span className="text-sm font-black text-gray-700">اسم المدرب</span>
                <input disabled={!canMutate} value={instructorName} maxLength={160} onChange={(event) => setInstructorName(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50" />
              </label>

              <label className="space-y-2">
                <span className="text-sm font-black text-gray-700">المستوى</span>
                <select disabled={!canMutate} value={level} onChange={(event) => setLevel(event.target.value as CourseLevel)} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50">
                  {levelOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </label>

              <label className="space-y-2">
                <span className="text-sm font-black text-gray-700">المدة بالدقائق</span>
                <input disabled={!canMutate} type="number" min={0} value={durationMinutes} onChange={(event) => setDurationMinutes(Number(event.target.value))} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50" />
              </label>

              <label className="space-y-2 md:col-span-2">
                <span className="text-sm font-black text-gray-700">الوصف</span>
                <textarea disabled={!canMutate} rows={5} maxLength={12000} value={description} onChange={(event) => setDescription(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium leading-7 disabled:bg-gray-50" />
              </label>

              <div className="md:col-span-2 rounded-2xl border border-dashed border-gray-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-black text-gray-800">صورة غلاف الدورة (R2 Public Asset)</div>
                  <div className="text-[11px] font-medium text-gray-500">
                    {thumbnailAssetId ? `معرّف الغلاف المرتبط: ${thumbnailAssetId}` : 'لم يُرفع غلاف بعد (JPG / PNG / WebP).'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {thumbnailAssetId && canMutate && !uploadingThumbnail ? (
                    <button
                      type="button"
                      onClick={() => {
                        setThumbnailAssetId('');
                        setNotice('تم فك ربط غلاف الدورة. احفظ الإعدادات لتثبيت التغيير.');
                      }}
                      className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-black text-rose-700 hover:bg-rose-50"
                    >
                      فك ربط الغلاف
                    </button>
                  ) : null}
                  <label className={`inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-black text-white cursor-pointer hover:bg-slate-900 ${!canMutate || uploadingThumbnail ? 'opacity-50 pointer-events-none' : ''}`}>
                  {uploadingThumbnail ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  {uploadingThumbnail ? 'جاري رفع الغلاف...' : 'رفع صورة غلاف'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={!canMutate || uploadingThumbnail}
                    className="hidden"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      setError('');
                      setUploadingThumbnail(true);
                      try {
                        const uploaded = await uploadMediaFile({
                          file,
                          kind: 'course_thumbnail',
                          code: `CRS-${courseId}`,
                          getCsrfToken,
                        });
                        setThumbnailAssetId(uploaded.assetId);
                        setNotice(`تم رفع غلاف الدورة (${file.name}). احفظ الإعدادات لتثبيته.`);
                      } catch (cause: unknown) {
                        setError(cause instanceof Error ? cause.message : 'تعذر رفع غلاف الدورة.');
                      } finally {
                        setUploadingThumbnail(false);
                      }
                    }}
                  />
                  </label>
                </div>
              </div>
            </section>

            <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
              <h2 className="font-black text-gray-900">المهارات</h2>
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {skills.map((skill) => {
                  const checked = skillIds.includes(skill.id);
                  return (
                    <label key={skill.id} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${checked ? 'border-indigo-300 bg-indigo-50' : 'border-gray-200'}`}>
                      <input disabled={!canMutate} type="checkbox" checked={checked} onChange={() => setSkillIds((current) => checked ? current.filter((id) => id !== skill.id) : [...current, skill.id])} className="mt-1" />
                      <span className="font-bold text-gray-800">{skill.name}</span>
                    </label>
                  );
                })}
              </div>
            </section>

            <section className="grid gap-3 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:grid-cols-3 sm:p-6">
              {[
                { label: 'ظاهر على المنصة', value: isVisible, setValue: setIsVisible },
                { label: 'فتح تدريجي للمحتوى', value: dripContentEnabled, setValue: setDripContentEnabled },
                { label: 'الشهادة مفعلة', value: certificateEnabled, setValue: setCertificateEnabled },
              ].map((item) => (
                <label key={item.label} className="flex items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm font-black text-gray-700">
                  <input disabled={!canMutate} type="checkbox" checked={item.value} onChange={(event) => item.setValue(event.target.checked)} />
                  {item.label}
                </label>
              ))}
            </section>

            <div className="flex justify-end">
              <button type="submit" disabled={!canMutate || mutating} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50 cursor-pointer">
                {mutating ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                حفظ الإعدادات
              </button>
            </div>
          </form>
        ) : activeTab === 'pricing' ? (
          <div className="space-y-5 bg-gray-50 p-4 sm:p-6">
          <form id="course-settings-form" onSubmit={saveOffer} noValidate className="space-y-5">
            <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 space-y-4">
              <div>
                <h2 className="text-lg font-black text-gray-900">الأسعار والتجارة (Commerce & Pricing)</h2>
                <p className="mt-1 text-xs text-gray-500 font-medium">
                  حدد نوع العرض صراحةً. يحفظ سعر التجارة مستقلًا عن إعدادات العرض التسويقي.
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <label className="space-y-1.5">
                  <span className="text-xs font-black text-gray-700">نوع العرض *</span>
                  <select data-testid="course-offer-mode" required disabled={!canMutate || !isAdmin} value={offerMode}
                    onChange={e => { const mode = e.target.value as '' | 'free' | 'paid'; setOfferMode(mode); setPrice(mode === 'free' ? '0' : ''); }}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold">
                    <option value="">اختر نوع العرض</option><option value="free">مجاني</option><option value="paid">مدفوع</option>
                  </select>
                </label>
                <label className="space-y-1.5">
                  <span className="text-xs font-black text-gray-700">السعر الفعلي الحالي *</span>
                  <input data-testid="course-offer-price" disabled={!canMutate || !isAdmin || offerMode !== 'paid'} required={offerMode === 'paid'} type="text" inputMode="decimal"
                    value={offerMode === 'free' ? '0' : price} onChange={e => setPrice(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold" />
                </label>
                <label className="space-y-1.5">
                  <span className="text-xs font-black text-gray-700">العملة</span>
                  <select disabled={!canMutate || !isAdmin} value={currency} onChange={e => setCurrency(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold">
                    <option value="SAR">SAR (ريال سعودي)</option>
                    <option value="ر.س">ر.س (ريال سعودي)</option>
                    {currency !== 'SAR' && currency !== 'ر.س' ? <option value={currency}>{currency}</option> : null}
                  </select>
                </label>
              </div>
              <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 text-xs font-bold leading-6 text-indigo-900">
                {!offerMode ? 'لم يتم تحديد عرض التجارة.' : offerMode === 'free' ? 'عرض مجاني صريح.' : price.trim() && Number(price) > 0 ? 'سعر العرض المدفوع: ' + price + ' ' + currency : 'أدخل سعر العرض المدفوع.'}
                {course.commerceOffer && (course.commerceOffer.status !== 'active' || !course.commerceOffer.isVisible) ? ' حالة العرض الحالية غير متاحة للطالب، ولن تتغير عند حفظ السعر.' : ''}
              </div>

              {course.commerceOffer ? (
                <div data-testid="course-commerce-offer-status" className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs font-bold text-emerald-900">
                  عرض التجارة المعتمد: {course.commerceOffer.code} —{' '}
                  {course.commerceOffer.accessMode === 'paid'
                    ? `${course.commerceOffer.priceMinor / 100} ${course.commerceOffer.currency}`
                    : 'مجاني'}{' '}
                  ({course.commerceOffer.status === 'active' && course.commerceOffer.isVisible ? 'نشط وظاهر' : 'غير نشط'})
                </div>
              ) : (
                <div data-testid="course-commerce-offer-warning" className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-xs font-bold text-amber-900">
                  {isAdmin
                    ? 'لم يُنشأ منتج التجارة المعتمد لهذه الدورة بعد؛ اختر نوع العرض صراحةً ثم احفظه.'
                    : 'هذه الدورة دون منتج تجارة نشط؛ لن تُعتمد أو تُنشر حتى يفعّل المشرف عرض التجارة.'}
                </div>
              )}
              <div className="flex justify-end">
                <button type="submit" disabled={!canMutate || !isAdmin || mutating}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50">
                  {mutating ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />} حفظ الأسعار
                </button>
              </div>
            </section>
          </form>
          <form onSubmit={saveSettings} className="space-y-5">
            {/* Social Proof & Marketing */}
            <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 space-y-4">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles size={18} className="text-amber-500" />
                  <h2 className="text-lg font-black text-gray-900">أرقام الظهور والتسويق (Social Proof & Stats)</h2>
                </div>
                <p className="mt-1 text-xs text-gray-500 font-medium">
                  حدد أعداد الطلاب المعروضة والتقييمات الإضافية لتعزيز ثقة الطلاب وإبراز الإقبال، وفيديو الإعلان التشويقي.
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <label className="space-y-1.5">
                  <span className="text-xs font-black text-gray-700">السعر الأصلي (قبل الخصم)</span>
                  <input disabled={!canMutate} type="number" min={0} step="0.01" value={originalPrice}
                    onChange={e => setOriginalPrice(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold" />
                  <span className="text-[10px] text-gray-400">للظهور التسويقي فقط، ولا يغير سعر الشراء</span>
                </label>
                <label className="space-y-1.5">
                  <span className="text-xs font-black text-gray-700">الطلاب المسجلون المعروضون (Fake Students)</span>
                  <input
                    disabled={!canMutate}
                    type="number"
                    min={0}
                    value={fakeStudentsCount}
                    onChange={(e) => setFakeStudentsCount(Number(e.target.value) || 0)}
                    placeholder="مثال: 1250"
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
                  />
                  <span className="text-[10px] text-gray-400">يضاف إلى العدد الفعلي للظهور للزوار والطلاب</span>
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-black text-gray-700">التقييم المعروض (Fake Rating)</span>
                  <input
                    disabled={!canMutate}
                    type="number"
                    min={1}
                    max={5}
                    step={0.1}
                    value={fakeRating}
                    onChange={(e) => setFakeRating(Number(e.target.value) || 5.0)}
                    placeholder="5.0"
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
                  />
                  <span className="text-[10px] text-gray-400">التقييم بالنجوم المعروض على بطاقة الدورة (1 - 5)</span>
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-black text-gray-700">تصنيف الدورة (Category)</span>
                  <input
                    disabled={!canMutate}
                    type="text"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="القدرات العامة"
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
                  />
                  <span className="text-[10px] text-gray-400">يظهر كشارة تصنيفية على بطاقة الدورة</span>
                </label>

                <label className="space-y-1.5">
                  <span className="text-xs font-black text-gray-700">فيديو البرومو / المعاينة (Trailer URL)</span>
                  <input
                    disabled={!canMutate}
                    type="url"
                    value={trailerVideoUrl}
                    onChange={(e) => setTrailerVideoUrl(e.target.value)}
                    placeholder="https://youtube.com/watch?v=..."
                    className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
                  />
                  <span className="text-[10px] text-gray-400">فيديو تعريفي تشويقي يفتح مجاناً للزوار</span>
                </label>
              </div>
            </section>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!canMutate || mutating}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50 cursor-pointer"
              >
                {mutating ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                حفظ إعدادات العرض التسويقي
              </button>
            </div>
          </form>
          </div>
        ) : activeTab === 'files' ? (
          <form id="course-settings-form" onSubmit={saveSettings} className="space-y-5 bg-gray-50 p-4 sm:p-6">
            <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 space-y-4">
              <div>
                <h2 className="text-lg font-black text-gray-900">ملفات ومذكرات الدورة (Course Files)</h2>
                <p className="mt-1 text-xs text-gray-500 font-medium">
                  أضف مذكرات الشرح وحقائب التدريب القابلة للتحميل من قِبل الطلاب.
                </p>
              </div>

              {/* Add file form */}
              <div className="p-4 rounded-2xl border border-dashed border-gray-200 bg-slate-50/70 grid gap-3 sm:grid-cols-[1fr_120px_160px_auto] sm:items-end">
                <label className="space-y-1">
                  <span className="text-xs font-black text-gray-700">اسم الملف / المذكرة *</span>
                  <input
                    value={newFileTitle}
                    onChange={(e) => setNewFileTitle(e.target.value)}
                    placeholder="مثال: الحقيبة التدريبية الشاملة.pdf"
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-black text-gray-700">رابط الملف *</span>
                  <input type="url" value={newFileURL} onChange={(e) => setNewFileURL(e.target.value)} placeholder="https://..." className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold" />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-black text-gray-700">الحجم</span>
                  <input
                    value={newFileSize}
                    onChange={(e) => setNewFileSize(e.target.value)}
                    placeholder="4.5 ميجابايت"
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-black text-gray-700">صلاحية الوصول</span>
                  <select
                    value={newFileAccess}
                    onChange={(e) => setNewFileAccess(e.target.value as any)}
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold"
                  >
                    <option value="free_preview">مفتوح للجميع</option>
                    <option value="enrolled_paid">ضمن شراء الدورة</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const t = newFileTitle.trim();
                    if (!t || !courseFileURL(newFileURL)) { setError('اكتب اسم الملف ورابطًا صالحًا يبدأ بـ http أو https.'); return; }
                    setError('');
                    setCourseFiles((prev) => [
                      ...prev,
                      {
                        id: `file-${Date.now()}`,
                        title: t,
                        size: newFileSize.trim(),
                        url: courseFileURL(newFileURL),
                        access: newFileAccess,
                      },
                    ]);
                    setNewFileTitle('');
                    setNewFileSize('');
                    setNewFileURL('');
                  }}
                  className="rounded-xl bg-slate-800 text-white px-4 py-2 text-xs font-black hover:bg-slate-900 cursor-pointer h-9 flex items-center justify-center gap-1"
                >
                  <Plus size={15} />
                  إضافة ملف
                </button>
              </div>

              {/* Upload PDF directly to R2 */}
              <div className="p-4 rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-black text-indigo-900">رفع ملف PDF مباشر إلى R2 (محمي حسب الصلاحية)</div>
                  <div className="text-[11px] font-medium text-indigo-700">يستخدم صلاحية الوصول المختارة أدناه ويحفظ مرجع الملف دون تمرير البايتات عبر Go.</div>
                </div>
                <label className={`inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white cursor-pointer hover:bg-indigo-700 ${!canMutate || uploadingFile ? 'opacity-50 pointer-events-none' : ''}`}>
                  {uploadingFile ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                  {uploadingFile ? `جاري الرفع (${fileUploadProgress}%)...` : 'رفع ملف PDF للدورة'}
                  <input
                    type="file"
                    accept="application/pdf"
                    disabled={!canMutate || uploadingFile}
                    className="hidden"
                    onChange={async (event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      setError('');
                      setFileUploadProgress(0);
                      setUploadingFile(true);
                      try {
                        const uploaded = await uploadMediaFile({
                          file,
                          kind: 'course_document',
                          code: `CRS-${courseId}`,
                          getCsrfToken,
                          onProgress: setFileUploadProgress,
                        });
                        const mb = (file.size / (1024 * 1024)).toFixed(2);
                        setCourseFiles((prev) => [
                          ...prev,
                          {
                            id: `file-${Date.now()}`,
                            title: newFileTitle.trim() || file.name,
                            size: `${mb} ميجابايت`,
                            assetId: uploaded.assetId,
                            access: newFileAccess,
                          },
                        ]);
                        setNewFileTitle('');
                        setNotice(`تم رفع الملف (${file.name}) وإضافته لقائمة ملفات الدورة. احفظ التغييرات لتثبيته.`);
                      } catch (cause: unknown) {
                        setError(cause instanceof Error ? cause.message : 'تعذر رفع ملف الدورة.');
                      } finally {
                        setUploadingFile(false);
                      }
                    }}
                  />
                </label>
              </div>

              {/* Files List */}
              <div className="space-y-2 pt-2">
                {courseFiles.length === 0 ? (
                  <div className="p-8 text-center text-xs font-bold text-gray-400 border border-gray-100 rounded-2xl bg-white">
                    لم تتم إضافة ملفات بعد. يمكنك إضافة المذكرات والحقائب أعلاه.
                  </div>
                ) : (
                  courseFiles.map((file, idx) => (
                    <div
                      key={file.id}
                      className="flex items-center justify-between p-3.5 rounded-xl border border-gray-200 bg-white shadow-xs"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-bold text-gray-400 w-5 text-center">{idx + 1}</span>
                        <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                          <FileText size={18} />
                        </div>
                        <div>
                          <p className="text-sm font-black text-gray-900">{file.title}</p>
                          <p className="text-xs text-gray-500">
                            {file.size} • {file.access === 'free_preview' ? 'مفتوح للجميع' : 'ضمن شراء الدورة'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCourseFiles((prev) => prev.filter((f) => f.id !== file.id))}
                        className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="حذف الملف"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </section>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={!canMutate || mutating}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50 cursor-pointer"
              >
                {mutating ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                حفظ الملفات
              </button>
            </div>
          </form>
        ) : activeTab === 'assessments' ? (
          <div className="space-y-5 bg-gray-50 p-4 sm:p-6">
            {assessmentLoadError && <p role="alert" className="text-sm font-bold text-red-700">تعذر تحميل قائمة الاختبارات: {assessmentLoadError}. أعد تحميل الصفحة.</p>}
            {moreAssessments && <p className="text-sm text-amber-700">تُعرض أول 100 نتيجة؛ استخدم مركز الاختبارات للوصول لبقية الاختبارات.</p>}
            {course && <CourseAssessmentPlacementEditor courseId={course.id} pathId={course.pathId} subjectId={course.subjectId} courseReady={course.workflowStatus === 'approved' && course.isPublished && course.isVisible} assessments={approvedAssessments} lessons={Array.from(new Map(modules.filter(module => module.status === 'active').flatMap(module => module.lessons.map(lesson => [lesson.lessonId, { id: lesson.lessonId, title: lessonName(lesson.lessonId) }] as const))).values())} getCsrfToken={getCsrfToken} />}
            {courseAssessments.length > 0 && <section className="space-y-2 rounded-3xl border bg-white p-5">
              <h3 className="font-black">بطاقات قديمة محفوظة</h3>
              <p className="text-sm text-gray-600">هذه بيانات وصفية سابقة؛ استخدم التفعيل أعلاه للتحكم في ظهور الاختبار وصلاحيته.</p>
              {courseAssessments.map((item, index) => <div key={item.id || index} className="rounded-xl border p-3 text-sm"><span className="font-bold">{item.title || 'اختبار'}</span> {!item.quizId && <span className="text-amber-700">— بطاقة بلا اختبار مرتبط</span>}</div>)}
            </section>}
          </div>
        ) : (
          <section className="space-y-4 bg-gray-50 p-4 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-black text-gray-900">باني المناهج (Curriculum Builder)</h2>
                <p className="mt-1 text-sm font-medium text-gray-500">قم بإضافة الأقسام والدروس. الروابط تحفظ مراجع Content الحقيقية ولا تنسخ محتوى الدرس.</p>
              </div>
              <button type="button" disabled={!canMutate || mutating || modules.length >= 200} onClick={() => void addModule()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-black text-white disabled:opacity-50">
                <Plus size={18} />
                إضافة قسم
              </button>
            </div>

            <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              <label className="space-y-2">
                <span className="text-xs font-black text-gray-500">ابحث في دروس نفس المسار والمادة</span>
                <input value={lessonSearch} onChange={(event) => setLessonSearch(event.target.value)} placeholder="اسم درس..." className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold" />
              </label>
              {lessonHasMore ? <p className="mt-2 text-xs font-bold text-amber-700">هناك نتائج أخرى؛ استخدم البحث لتضييق القائمة بدل تحميل كل الدروس.</p> : null}
            </div>

            {modules.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm font-bold text-gray-500">
                لا توجد أقسام بعد.
              </div>
            ) : modules.slice().sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id)).map((module, moduleIndex, sortedModules) => (
              <article key={module.id} className={`overflow-hidden rounded-3xl border bg-white shadow-sm ${module.status === 'archived' ? 'border-gray-200 opacity-70' : 'border-gray-100'}`}>
                <div className="grid gap-3 border-b border-gray-100 bg-gray-50 p-4 md:grid-cols-[1fr_160px_auto] md:items-end">
                  <label className="space-y-1">
                    <span className="text-xs font-black text-gray-500">اسم القسم</span>
                    <input disabled={!canMutate || module.status === 'archived'} value={module.title} onChange={(event) => patchModule(module.id, { title: event.target.value })} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-black disabled:bg-gray-100" />
                  </label>
                  <label className="space-y-1">
                    <span className="text-xs font-black text-gray-500">الترتيب</span>
                    <input disabled={!canMutate || module.status === 'archived'} type="number" min={0} value={module.sortOrder} onChange={(event) => patchModule(module.id, { sortOrder: Number(event.target.value) || 0 })} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-bold disabled:bg-gray-100" />
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" disabled={!canMutate || mutating || moduleIndex === 0} onClick={() => void moveModule(moduleIndex, -1)} aria-label={`نقل القسم للأعلى: ${module.title}`} className="inline-flex items-center justify-center rounded-xl border border-gray-200 bg-white p-2 text-xs font-black text-gray-700 disabled:opacity-40"><ArrowUp size={15} /></button>
                    <button type="button" disabled={!canMutate || mutating || moduleIndex === sortedModules.length - 1} onClick={() => void moveModule(moduleIndex, 1)} aria-label={`نقل القسم للأسفل: ${module.title}`} className="inline-flex items-center justify-center rounded-xl border border-gray-200 bg-white p-2 text-xs font-black text-gray-700 disabled:opacity-40"><ArrowDown size={15} /></button>
                    <button type="button" disabled={!canMutate || mutating || module.status === 'archived'} onClick={() => void saveModule(module)} className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-800 disabled:opacity-50"><Save size={15} />حفظ</button>
                    {isAdmin && module.status === 'active' ? (
                      <button type="button" disabled={!canMutate || mutating} onClick={() => void saveModule(module, 'archived')} className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-black text-rose-800 disabled:opacity-50"><Trash2 size={15} />أرشفة</button>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-3 p-4">
                  {module.lessons.length === 0 ? (
                    <div className="rounded-xl bg-gray-50 p-4 text-sm font-bold text-gray-500">لا توجد دروس في هذا القسم.</div>
                  ) : module.lessons
                    .slice()
                    .sort((a, b) => a.sortOrder - b.sortOrder || a.lessonId.localeCompare(b.lessonId))
                    .map((placement, lessonIndex, sortedLessons) => (
                      <div key={placement.lessonId} className="flex flex-col gap-3 rounded-xl border border-gray-100 p-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="font-black text-gray-800">{lessonName(placement.lessonId)}</div>
                          <div className="mt-1 flex items-center gap-2 text-xs font-bold text-gray-500">
                            <span>ترتيب {placement.sortOrder}</span>
                            <button
                              type="button"
                              disabled={!canMutate || mutating || module.status === 'archived'}
                              onClick={() => void toggleLessonPreview(module, placement.lessonId, placement.isPreview)}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-black transition cursor-pointer ${
                                placement.isPreview
                                  ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                              }`}
                              title="اضغط للتبديل بين مجاني للمعاينة أو مدفوع"
                            >
                              <Eye size={12} />
                              {placement.isPreview ? 'معاينة مجانية (اضغط للتحويل لمدفوع)' : 'ضمن الاشتراك (اضغط للإتاحة كمعاينة)'}
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button type="button" disabled={!canMutate || mutating || module.status === 'archived' || lessonIndex === 0} onClick={() => void moveLesson(module, lessonIndex, -1)} aria-label={`نقل الدرس للأعلى: ${lessonName(placement.lessonId)}`} className="inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white p-2 text-xs font-black text-gray-700 disabled:opacity-40">
                            <ArrowUp size={14} />
                          </button>
                          <button type="button" disabled={!canMutate || mutating || module.status === 'archived' || lessonIndex === sortedLessons.length - 1} onClick={() => void moveLesson(module, lessonIndex, 1)} aria-label={`نقل الدرس للأسفل: ${lessonName(placement.lessonId)}`} className="inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white p-2 text-xs font-black text-gray-700 disabled:opacity-40">
                            <ArrowDown size={14} />
                          </button>
                          <button type="button" disabled={!canMutate || mutating || module.status === 'archived'} onClick={() => void removeLesson(module, placement.lessonId)} className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-black text-rose-800 disabled:opacity-50">
                            <Trash2 size={14} />
                            إزالة
                          </button>
                        </div>
                      </div>
                    ))}

                  {module.status === 'active' ? (
                    <div className="space-y-2 border-t border-gray-100 pt-3">
                      {/* Attach platform lesson */}
                      <div className="grid gap-2 md:grid-cols-[1fr_auto_auto] md:items-center">
                        <select disabled={!canMutate || mutating} value={selectedLessonByModule[module.id] || ''} onChange={(event) => setSelectedLessonByModule((current) => ({ ...current, [module.id]: event.target.value }))} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50">
                          <option value="">استدعاء درس مرئي / نصي موجود...</option>
                          {lessonOptions
                            .filter((lesson) => !module.lessons.some((placement) => placement.lessonId === lesson.id))
                            .map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}
                        </select>
                        <label className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-xs font-black text-gray-700">
                          <input disabled={!canMutate || mutating} type="checkbox" checked={Boolean(previewByModule[module.id])} onChange={(event) => setPreviewByModule((current) => ({ ...current, [module.id]: event.target.checked }))} />
                          معاينة مجانية
                        </label>
                        <button type="button" disabled={!canMutate || mutating || !selectedLessonByModule[module.id]} onClick={() => void attachLesson(module)} className="inline-flex items-center justify-center gap-1 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50 cursor-pointer">
                          <Link2 size={15} />
                          ربط الدرس
                        </button>
                      </div>

                      {/* Attach central assessment quiz */}
                      {approvedAssessments.some(quiz => quiz.isPublished) ? (
                        <div className="grid gap-2 md:grid-cols-[1fr_auto_auto] md:items-center bg-amber-50/50 p-2.5 rounded-xl border border-dashed border-amber-200">
                          <select
                            disabled={!canMutate || mutating}
                            value={selectedQuizByModule[module.id] || ''}
                            onChange={(event) => setSelectedQuizByModule((current) => ({ ...current, [module.id]: event.target.value }))}
                            className="rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-bold disabled:bg-gray-50 text-gray-800"
                          >
                            <option value="">إرفاق اختبار معتمد من مركز الاختبارات (Quiz / Assessment)...</option>
                            {approvedAssessments.filter(quiz => quiz.isPublished).map((quiz) => (
                              <option key={quiz.id} value={quiz.id}>
                                📝 {quiz.title} ({quiz.kind === 'mock' ? 'محاكي قياس' : 'تقييمي'} • {quiz.code})
                              </option>
                            ))}
                          </select>
                          <label className="flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-black text-amber-800">
                            <input
                              disabled={!canMutate || mutating}
                              type="checkbox"
                              checked={Boolean(previewByModule[module.id])}
                              onChange={(event) => setPreviewByModule((current) => ({ ...current, [module.id]: event.target.checked }))}
                            />
                            معاينة مجانية
                          </label>
                          <button
                            type="button"
                            disabled={!canMutate || mutating || !selectedQuizByModule[module.id]}
                            onClick={() => void attachQuizToModule(module)}
                            className="inline-flex items-center justify-center gap-1 rounded-xl bg-amber-600 hover:bg-amber-700 px-4 py-2 text-xs font-black text-white disabled:opacity-50 cursor-pointer"
                          >
                            <Award size={14} />
                            إرفاق الاختبار بالقسم
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
