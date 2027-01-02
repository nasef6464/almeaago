import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { contentClient } from '../../../content/api/content-client';
import type { CourseOverviewData, TabType } from './courseOverviewTypes';
import { fetchAllPages } from '../../../../shared/fetchAllPages';

export type CourseQAItem = Awaited<ReturnType<typeof contentClient.qaList>>['items'][number];
export type CourseQAReply = Awaited<ReturnType<typeof contentClient.qaReplies>>['items'][number];

interface UseCourseOverviewQAOptions {
  course: CourseOverviewData;
  activeTab: TabType;
  user: { id: string } | null;
  getCsrfToken: () => Promise<string>;
}

export function useCourseOverviewQA({
  course,
  activeTab,
  user,
  getCsrfToken,
}: UseCourseOverviewQAOptions) {
  const [qaItems, setQaItems] = useState<CourseQAItem[]>([]);
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState('');
  const [newQuestionText, setNewQuestionText] = useState('');
  const [qaSubmitting, setQaSubmitting] = useState(false);
  const [openRepliesId, setOpenRepliesId] = useState<string>('');
  const [repliesByQuestion, setRepliesByQuestion] = useState<Record<string, CourseQAReply[]>>({});
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [qaPage, setQaPage] = useState(1);
  const [qaHasMore, setQaHasMore] = useState(false);
  const [qaLoadingMore, setQaLoadingMore] = useState(false);
  const [repliesTruncatedByQuestion, setRepliesTruncatedByQuestion] = useState<Record<string, boolean>>({});

  const loadCourseQA = useCallback(
    async (signal?: AbortSignal) => {
      if (!user) return;
      setQaLoading(true);
      setQaError('');
      try {
        const res = await contentClient.qaList({ courseId: course.id, page: 1, limit: 30 }, signal);
        setQaItems(res.items || []);
        setQaPage(1);
        setQaHasMore(Boolean(res.hasMore));
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setQaError(err instanceof Error ? err.message : 'تعذر تحميل أسئلة الدورة.');
        }
      } finally {
        setQaLoading(false);
      }
    },
    [course.id, user],
  );

  const loadMoreQA = useCallback(async () => {
    if (!user || qaLoadingMore || !qaHasMore) return;
    setQaLoadingMore(true);
    try {
      const next = qaPage + 1;
      const res = await contentClient.qaList({ courseId: course.id, page: next, limit: 30 });
      setQaItems((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        return [...prev, ...(res.items || []).filter((x) => !seen.has(x.id))];
      });
      setQaPage(next);
      setQaHasMore(Boolean(res.hasMore));
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'تعذر تحميل أسئلة أقدم.');
    } finally {
      setQaLoadingMore(false);
    }
  }, [course.id, qaHasMore, qaLoadingMore, qaPage, user]);

  useEffect(() => {
    if (activeTab !== 'qa' || !user) return;
    const controller = new AbortController();
    loadCourseQA(controller.signal);
    return () => controller.abort();
  }, [activeTab, loadCourseQA, user]);

  const submitQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (newQuestionText.trim().length < 5) {
      setQaError('يرجى كتابة سؤال واضح لا يقل عن 5 أحرف.');
      return;
    }
    setQaSubmitting(true);
    setQaError('');
    try {
      const csrf = await getCsrfToken();
      await contentClient.qaCreate(
        {
          courseId: course.id,
          pathId: course.pathId,
          subjectId: course.subjectId,
          subjectName: course.category || course.title,
          question: newQuestionText.trim(),
          requestId: `cqa-${Date.now()}`,
        },
        csrf,
      );
      setNewQuestionText('');
      await loadCourseQA();
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'تعذر إرسال السؤال.');
    } finally {
      setQaSubmitting(false);
    }
  };

  const resolveQuestion = async (questionId: string) => {
    try {
      const csrf = await getCsrfToken();
      await contentClient.qaResolve(questionId, csrf);
      await loadCourseQA();
    } catch {
      // keep existing UI state
    }
  };

  const toggleReplies = async (questionId: string) => {
    if (openRepliesId === questionId) {
      setOpenRepliesId('');
      return;
    }
    setOpenRepliesId(questionId);
    try {
      const r = await fetchAllPages(
        (page) => contentClient.qaReplies(questionId, undefined, page, 100),
        { limit: 100 },
      );
      setRepliesByQuestion((prev) => ({ ...prev, [questionId]: r.items || [] }));
      setRepliesTruncatedByQuestion((prev) => ({ ...prev, [questionId]: r.truncated }));
    } catch {
      // keep existing UI state
    }
  };

  const submitReply = async (questionId: string) => {
    const draft = (replyDrafts[questionId] || '').trim();
    if (draft.length < 2) return;
    try {
      const csrf = await getCsrfToken();
      const created = await contentClient.qaCreateReply(
        questionId,
        draft,
        `cqar-${Date.now()}`,
        csrf,
      );
      setReplyDrafts((prev) => ({ ...prev, [questionId]: '' }));
      setRepliesByQuestion((prev) => ({
        ...prev,
        [questionId]: [...(prev[questionId] || []), created.item],
      }));
      await loadCourseQA();
    } catch {
      // keep existing UI state
    }
  };

  return {
    qaItems,
    qaLoading,
    qaError,
    newQuestionText,
    setNewQuestionText,
    qaSubmitting,
    openRepliesId,
    repliesByQuestion,
    replyDrafts,
    setReplyDrafts,
    submitQuestion,
    resolveQuestion,
    toggleReplies,
    submitReply,
    qaHasMore,
    qaLoadingMore,
    loadMoreQA,
    repliesTruncatedByQuestion,
  };
}
