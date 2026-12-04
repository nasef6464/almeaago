import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth/state/AuthProvider';
import type { AnnouncementAd } from './announcement-types';
import { api, type AnnouncementAdCreatePayload, type AnnouncementAdUpdatePayload } from './api';

export type UseAnnouncementAdsOptions = {
  mode?: 'public' | 'admin';
};

export function useAnnouncementAds(options: UseAnnouncementAdsOptions = {}) {
  const mode = options.mode === 'admin' ? 'admin' : 'public';
  const { getCsrfToken } = useAuth();

  const [ads, setAds] = useState<AnnouncementAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const res =
          mode === 'admin'
            ? await api.listAnnouncementAds(signal)
            : await api.listPublicAnnouncementAds(signal);
        if (!signal?.aborted) {
          setAds(Array.isArray(res?.announcementAds) ? res.announcementAds : []);
        }
      } catch (err) {
        if (signal?.aborted) return;
        setAds([]);
        setError(err instanceof Error ? err.message : 'تعذر تحميل الإعلانات.');
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [mode],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);

    const handleChanged = () => {
      void load();
    };
    window.addEventListener('almeaa-announcement-ads-changed', handleChanged);
    return () => {
      controller.abort();
      window.removeEventListener('almeaa-announcement-ads-changed', handleChanged);
    };
  }, [load]);

  const createAd = useCallback(
    async (input: AnnouncementAdCreatePayload): Promise<AnnouncementAd> => {
      const csrf = await getCsrfToken();
      const res = await api.createAnnouncementAd(input, csrf);
      const created = res.announcementAd;
      setAds((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
      window.dispatchEvent(new CustomEvent('almeaa-announcement-ads-changed'));
      return created;
    },
    [getCsrfToken],
  );

  const updateAd = useCallback(
    async (id: string, patch: AnnouncementAdUpdatePayload): Promise<AnnouncementAd> => {
      const csrf = await getCsrfToken();
      const res = await api.updateAnnouncementAd(id, patch, csrf);
      const updated = res.announcementAd;
      setAds((prev) => prev.map((ad) => (ad.id === id ? updated : ad)));
      window.dispatchEvent(new CustomEvent('almeaa-announcement-ads-changed'));
      return updated;
    },
    [getCsrfToken],
  );

  const deleteAd = useCallback(
    async (id: string): Promise<void> => {
      const csrf = await getCsrfToken();
      await api.deleteAnnouncementAd(id, csrf);
      setAds((prev) => prev.filter((ad) => ad.id !== id));
      window.dispatchEvent(new CustomEvent('almeaa-announcement-ads-changed'));
    },
    [getCsrfToken],
  );

  return {
    ads,
    loading,
    error,
    refresh: () => load(),
    createAd,
    updateAd,
    deleteAd,
  };
}
