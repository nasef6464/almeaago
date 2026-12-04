import type { AnnouncementAd } from './announcement-types';
import type { HomepageSettings } from './homepage-types';
import type { PlatformFontSettings } from './types';

const API_BASE = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

async function request<T = PlatformFontSettings>(init: RequestInit = {}, path = 'platform-font-settings'): Promise<T> {
  const response = await fetch(`${API_BASE}/api/v1/content/${path}`, {
    ...init,
    credentials: 'include',
    headers: { Accept: 'application/json', ...init.headers },
  });
  if (!response.ok) {
    let message =
      path === 'homepage-settings'
        ? 'تعذر تحميل أو حفظ إعدادات الصفحة الرئيسية.'
        : path.includes('announcement-ads')
          ? 'تعذر تحميل أو حفظ الإعلانات الترويجية.'
          : 'تعذر تحميل أو حفظ إعدادات الخطوط.';
    try {
      const body = (await response.json()) as { message?: string };
      message = body.message || message;
    } catch {
      /* use readable fallback */
    }
    throw new Error(message);
  }
  return response.json() as Promise<T>;
}

export type AnnouncementAdCreatePayload = Omit<AnnouncementAd, 'id' | 'createdAt' | 'updatedAt'>;
export type AnnouncementAdUpdatePayload = Partial<Omit<AnnouncementAd, 'id' | 'createdAt' | 'updatedAt'>> & {
  startsAt?: number | null;
  endsAt?: number | null;
};

export const api = {
  getPlatformFontSettings: () => request(),
  getHomepageSettings: () => request<HomepageSettings>({}, 'homepage-settings'),
  updateHomepageSettings: (settings: HomepageSettings, csrf: string) =>
    request<HomepageSettings>(
      { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(settings) },
      'homepage-settings',
    ),
  updatePlatformFontSettings: (settings: PlatformFontSettings, csrf: string) =>
    request({ method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(settings) }),
  listPublicAnnouncementAds: (signal?: AbortSignal) =>
    request<{ announcementAds: AnnouncementAd[] }>({ signal }, 'public-announcement-ads'),
  listAnnouncementAds: (signal?: AbortSignal) =>
    request<{ announcementAds: AnnouncementAd[] }>({ signal }, 'announcement-ads'),
  createAnnouncementAd: (payload: AnnouncementAdCreatePayload, csrf: string) =>
    request<{ announcementAd: AnnouncementAd }>(
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(payload) },
      'announcement-ads',
    ),
  updateAnnouncementAd: (id: string, patch: AnnouncementAdUpdatePayload, csrf: string) =>
    request<{ announcementAd: AnnouncementAd }>(
      { method: 'PATCH', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify(patch) },
      `announcement-ads/${encodeURIComponent(id)}`,
    ),
  deleteAnnouncementAd: (id: string, csrf: string) =>
    request<{ success: boolean }>(
      { method: 'DELETE', headers: { 'X-CSRF-Token': csrf } },
      `announcement-ads/${encodeURIComponent(id)}`,
    ),
};
