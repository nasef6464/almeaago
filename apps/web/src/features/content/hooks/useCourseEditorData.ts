import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { assessmentClient } from '../../assessment/api/assessment-client';
import type { AssessmentSummary } from '../../assessment/api/assessment-types';
import { commerceClient } from '../../commerce/api/commerce-client';
import { contentClient } from '../api/content-client';
import type {
  CourseDetail,
  CourseLevel,
  CourseModule,
  LessonSummary,
  TaxonomyCore,
  TaxonomyFull,
  UpdateCourseInput,
} from '../api/content-types';
import type { CourseFileEntry } from '../components/CourseFilesTab';
import {
  parseCoursePresentation,
  sortModules,
  validateCourseOfferInput,
  type CourseLegacyAssessmentCard,
} from '../utils/courseEditorHelpers';

interface UseCourseEditorDataArgs {
  courseId: string;
  coreTaxonomy: TaxonomyCore;
  isAdmin: boolean;
  getCsrfToken: () => Promise<string>;
  onChanged: () => void;
}

/**
 * Manages course loading, lesson search, settings/offer form state, and persistence.
 */
export function useCourseEditorData({
  courseId,
  coreTaxonomy,
  isAdmin,
  getCsrfToken,
  onChanged,
}: UseCourseEditorDataArgs) {
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [taxonomy, setTaxonomy] = useState<TaxonomyFull>({ ...coreTaxonomy, skills: [] });
  const [lessonOptions, setLessonOptions] = useState<LessonSummary[]>([]);
  const [lessonHasMore, setLessonHasMore] = useState(false);
  const [lessonSearch, setLessonSearch] = useState('');
  const [debouncedLessonSearch, setDebouncedLessonSearch] = useState('');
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

  const [price, setPrice] = useState('');
  const [offerMode, setOfferMode] = useState<'' | 'free' | 'paid'>('');
  const [originalPrice, setOriginalPrice] = useState(0);
  const [currency, setCurrency] = useState('ر.س');

  const [fakeStudentsCount, setFakeStudentsCount] = useState(0);
  const [fakeRating, setFakeRating] = useState(5.0);
  const [trailerVideoUrl, setTrailerVideoUrl] = useState('');
  const [category, setCategory] = useState('القدرات العامة');

  const [approvedAssessments, setApprovedAssessments] = useState<AssessmentSummary[]>([]);
  const [assessmentLoadError, setAssessmentLoadError] = useState('');
  const [moreAssessments, setMoreAssessments] = useState(false);

  const [courseFiles, setCourseFiles] = useState<CourseFileEntry[]>([]);
  const [thumbnailAssetId, setThumbnailAssetId] = useState('');
  const [courseAssessments, setCourseAssessments] = useState<CourseLegacyAssessmentCard[]>([]);

  const applyOffer = useCallback((offer: CourseDetail['commerceOffer']) => {
    setOfferMode(offer?.accessMode === 'free' || offer?.accessMode === 'paid' ? offer.accessMode : '');
    setPrice(offer ? String(offer.priceMinor / 100) : '');
    setCurrency(offer?.currency || 'SAR');
  }, []);

  const applyCourse = useCallback(
    (row: CourseDetail) => {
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

      const pres = parseCoursePresentation(row.presentation);
      applyOffer(row.commerceOffer);
      setOriginalPrice(pres.originalPrice);
      setFakeStudentsCount(pres.fakeStudentsCount);
      setFakeRating(pres.fakeRating);
      setTrailerVideoUrl(pres.trailerVideoUrl);
      setCategory(pres.category);
      setCourseFiles(pres.files);
      setCourseAssessments(pres.assessments);
    },
    [applyOffer],
  );

  const refreshModules = useCallback(
    async (signal?: AbortSignal) => {
      const result = await contentClient.courseModules(courseId, signal);
      setModules(sortModules(result.modules));
    },
    [courseId],
  );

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
        assessmentClient
          .list(
            {
              pathId: courseResult.course.pathId,
              subjectId: courseResult.course.subjectId,
              workflowStatus: 'approved',
              limit: 100,
            },
            controller.signal,
          )
          .then((res) => {
            setApprovedAssessments(res.items || []);
            setMoreAssessments(res.hasMore);
            setAssessmentLoadError('');
          })
          .catch((cause: unknown) => {
            if (!controller.signal.aborted) {
              setAssessmentLoadError(cause instanceof Error ? cause.message : 'تعذر تحميل الاختبارات.');
            }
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
  }, [courseId, applyCourse]);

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

    const existingPres =
      typeof course.presentation === 'object' && course.presentation !== null
        ? (course.presentation as Record<string, unknown>)
        : {};

    const updatedPresentation = {
      ...existingPres,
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
    const validated = validateCourseOfferInput(offerMode, price, currency);
    if (!validated.ok) {
      setNotice('');
      setError(validated.error);
      return;
    }

    const previous = course.commerceOffer;
    const status = previous
      ? previous.status === 'active' || previous.status === 'archived'
        ? previous.status
        : 'inactive'
      : 'active';

    setMutating(true);
    setError('');
    setNotice('');
    try {
      const { product } = await commerceClient.upsertCourseOffer(
        courseId,
        {
          accessMode: validated.accessMode,
          priceMinor: validated.priceMinor,
          currency: validated.currencyCode,
          status,
          isVisible: previous ? previous.isVisible : true,
          expectedOfferRevision: previous?.revision ?? 0,
          expectedCourseRevision: course.revision,
        },
        await getCsrfToken(),
      );
      const offer: NonNullable<CourseDetail['commerceOffer']> = {
        productId: product.id,
        code: product.code,
        status: product.status,
        accessMode: product.accessMode,
        priceMinor: product.priceMinor,
        currency: product.currency,
        isVisible: product.isVisible,
        revision: product.revision,
      };
      setCourse((current) => (current ? { ...current, commerceOffer: offer } : current));
      applyOffer(offer);
      setNotice('تم حفظ عرض التجارة.');
      onChanged();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ عرض التجارة.');
    } finally {
      setMutating(false);
    }
  }

  return {
    course,
    setCourse,
    modules,
    setModules,
    refreshModules,
    taxonomy,
    subjects,
    skills,
    lessonOptions,
    lessonHasMore,
    lessonSearch,
    setLessonSearch,
    loading,
    mutating,
    setMutating,
    error,
    setError,
    notice,
    setNotice,
    canMutate,
    pathId,
    setPathId,
    subjectId,
    setSubjectId,
    title,
    setTitle,
    description,
    setDescription,
    instructorName,
    setInstructorName,
    durationMinutes,
    setDurationMinutes,
    level,
    setLevel,
    skillIds,
    setSkillIds,
    isVisible,
    setIsVisible,
    dripContentEnabled,
    setDripContentEnabled,
    certificateEnabled,
    setCertificateEnabled,
    price,
    setPrice,
    offerMode,
    setOfferMode,
    originalPrice,
    setOriginalPrice,
    currency,
    setCurrency,
    fakeStudentsCount,
    setFakeStudentsCount,
    fakeRating,
    setFakeRating,
    trailerVideoUrl,
    setTrailerVideoUrl,
    category,
    setCategory,
    approvedAssessments,
    assessmentLoadError,
    moreAssessments,
    courseFiles,
    setCourseFiles,
    thumbnailAssetId,
    setThumbnailAssetId,
    courseAssessments,
    saveSettings,
    saveOffer,
  };
}
