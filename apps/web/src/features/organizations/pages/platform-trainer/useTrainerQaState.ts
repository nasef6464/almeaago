import { useState } from 'react';
import { contentClient } from '../../../content/api/content-client';
import type { TrainerUiState } from './useTrainerUi';
import type { QaItem, QaReplyItem } from './trainerDashboardTypes';
import { useAuth } from '../../../auth/state/AuthProvider';
import { fetchAllPages } from '../../../../shared/fetchAllPages';

export type TrainerQaState = ReturnType<typeof useTrainerQaState>;

export function useTrainerQaState(ui: TrainerUiState) {
  const { getCsrfToken } = useAuth();
  const { showToast, showError } = ui;

  const [qaItems, setQaItems] = useState<QaItem[]>([]);

  const [qaLoading, setQaLoading] = useState(false);
  const [qaTotal, setQaTotal] = useState<number | null>(null);

  const [qaRepliesById, setQaRepliesById] = useState<Record<string, QaReplyItem[]>>({});

  const [qaReplyDrafts, setQaReplyDrafts] = useState<Record<string, string>>({});
  const [qaPage, setQaPage] = useState(1);
  const [qaHasMore, setQaHasMore] = useState(false);
  const [qaLoadingMore, setQaLoadingMore] = useState(false);
  const [qaRepliesTruncatedById, setQaRepliesTruncatedById] = useState<Record<string, boolean>>({});

  const loadQa = (signal?: AbortSignal) => {
      setQaLoading(true);
      contentClient
        .qaList({ page: 1, limit: 100 }, signal)
        .then((res) => {
          if (!signal?.aborted) { setQaItems(res.items || []); setQaTotal(typeof res.stats?.total === 'number' ? res.stats.total : null); setQaPage(1); setQaHasMore(Boolean(res.hasMore)); }
        })
        .catch((err) => {
          if (!signal?.aborted) showError(err, 'تعذر تحميل استفسارات الطلاب.');
        })
        .finally(() => {
          if (!signal?.aborted) setQaLoading(false);
        });
    };

  const loadMoreQa = async () => {
      if (qaLoadingMore || !qaHasMore) return;
      setQaLoadingMore(true);
      try {
        const next = qaPage + 1;
        const res = await contentClient.qaList({ page: next, limit: 100 });
        setQaItems((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...(res.items || []).filter((x) => !seen.has(x.id))];
        });
        setQaTotal(typeof res.stats?.total === 'number' ? res.stats.total : null);
        setQaPage(next);
        setQaHasMore(Boolean(res.hasMore));
      } catch (err) {
        showError(err, 'تعذر تحميل استفسارات أقدم.');
      } finally {
        setQaLoadingMore(false);
      }
    };

  const handleLoadQaReplies = async (qaId: string) => {
      try {
        const res = await fetchAllPages(
          (page) => contentClient.qaReplies(qaId, undefined, page, 100),
          { limit: 100 },
        );
        setQaRepliesById((prev) => ({ ...prev, [qaId]: res.items || [] }));
        setQaRepliesTruncatedById((prev) => ({ ...prev, [qaId]: res.truncated }));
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

  return {
    qaItems,
    setQaItems,
    qaLoading,
    qaTotal,
    setQaLoading,
    qaRepliesById,
    setQaRepliesById,
    qaReplyDrafts,
    setQaReplyDrafts,
    loadQa,
    qaHasMore,
    qaLoadingMore,
    loadMoreQa,
    qaRepliesTruncatedById,
    handleLoadQaReplies,
    handleSendQaReply,
    handleResolveQa,
  };
}
