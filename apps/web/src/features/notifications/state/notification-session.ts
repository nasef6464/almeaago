import type { notificationClient } from '../api/notification-client';
import type { NotificationDelivery } from '../api/notification-types';

export interface InAppNotification {
  id: string;
  title: string;
  body: string;
  readAt?: number;
  createdAt: string;
}
export interface NotificationSnapshot {
  notifications: InAppNotification[];
  unreadCount: number | null;
  loading: boolean;
  isConnected: boolean;
  error: string;
  saving: boolean;
  savingId: string;
  loadedLimit: number;
  loadedPages: number;
  hasMore: boolean;
}
export const emptyNotificationSnapshot = (): NotificationSnapshot => ({
  notifications: [], unreadCount: null, loading: false, isConnected: false, error: '', saving: false, savingId: '', loadedLimit: 0, loadedPages: 0, hasMore: false,
});
const mapDelivery = (row: NotificationDelivery): InAppNotification => ({
  id: row.id, title: row.title, body: row.body, createdAt: row.createdAt,
  readAt: row.readAt ? Date.parse(row.readAt) : undefined,
});
const validCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** One authenticated lifetime. Go SSE sends invalidation metadata, not delivery bodies. */
export function createNotificationSession({ client, getCsrfToken, createEventSource, accountId, initialLimit = 20 }: {
  client: Pick<typeof notificationClient, 'inbox' | 'unread' | 'markRead' | 'markAllRead' | 'streamURL'>;
  getCsrfToken: () => Promise<string>;
  accountId: string;
  initialLimit?: 20 | 50;
  createEventSource?: (url: string, options: EventSourceInit) => EventSource;
}) {
  let state = emptyNotificationSnapshot();
  let disposed = false;
  let version = 0;
  let countVersion = 0;
  let request: AbortController | null = null;
  let countRequest: AbortController | null = null;
  let limit = initialLimit;
  let requestedLimit: number = 0;
  const listeners = new Set<() => void>();
  const update = (patch: Partial<NotificationSnapshot>) => {
    if (disposed) return;
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  };
  // Separate request and write errors: a recovery read must not conceal a
  // failed (or uncertain) mutation. Count failures never retain an old count
  // as though it were the current authoritative value.
  let listError = '', countError = '', mutationError = '';
  const message = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;
  const errors = () => [mutationError,listError,countError].filter(Boolean).join(' · ');
  const listFailure = (error: unknown) => {
    listError = message(error,'تعذر قراءة قائمة الإشعارات');
    update({error:errors()});
  };
  const countFailure = (error: unknown) => {
    countError = 'تعذر قراءة العدد الحالي' + (error instanceof Error && error.message ? ': '+error.message : '');
    update({unreadCount:null,error:errors()});
  };
  function acceptCount(value: unknown) {
    if (!validCount(value)) { countFailure(null); return; }
    countError = '';
    update({unreadCount:value,error:errors()});
  }
  async function refresh() {
    if (disposed) return;
    const current = ++version;
    const currentLimit = limit;
    requestedLimit = currentLimit;
    const currentCount = ++countVersion;
    request?.abort();
    countRequest?.abort();
    const controller = new AbortController();
    request = controller;
    listError = ''; countError = '';
    update({ loading: true, error: errors() });
    // Keep independent endpoint failures visible without discarding successful data.
    const [inbox, unread] = await Promise.allSettled([
      client.inbox(1, currentLimit, controller.signal), client.unread(controller.signal),
    ]);
    if (disposed || current !== version) return;
    if (inbox.status === 'fulfilled') {
      const items = inbox.value?.items;
      if (Array.isArray(items) && items.length <= currentLimit && items.every(row => row && row.recipientUserId === accountId)) {
        update({ notifications: items.map(mapDelivery), loadedLimit: currentLimit, loadedPages: 1, hasMore: inbox.value.hasMore === true });
      } else listFailure(new Error('تعذر التحقق من نطاق الإشعارات'));
    } else listFailure(inbox.reason);
    if (currentCount === countVersion) {
      if (unread.status === 'fulfilled') acceptCount(unread.value?.unreadCount);
      else countFailure(unread.reason);
    }
    requestedLimit = 0;
    update({ loading: false });
  }
  async function refreshCount() {
    const current = ++countVersion;
    countRequest?.abort();
    const controller = new AbortController();
    countRequest = controller;
    try {
      const response = await client.unread(controller.signal);
      if (current === countVersion) acceptCount(response?.unreadCount);
    } catch (error) { if (current === countVersion) countFailure(error); }
  }
  async function loadMore() {
    if (disposed || state.loading || state.saving || !state.hasMore || state.loadedPages < 1) return;
    const current = ++version;
    const page = state.loadedPages + 1;
    const currentLimit = limit;
    request?.abort();
    const controller = new AbortController();
    request = controller;
    listError = '';
    update({ loading: true, error: errors() });
    try {
      const inbox = await client.inbox(page, currentLimit, controller.signal);
      if (disposed || current !== version) return;
      const items = inbox?.items;
      if (!Array.isArray(items) || items.length > currentLimit || inbox.page !== page || !items.every(row => row && row.recipientUserId === accountId)) {
        listFailure(new Error('تعذر التحقق من نطاق الإشعارات'));
        return;
      }
      const seen = new Set(state.notifications.map(row => row.id));
      const appended = items.map(mapDelivery).filter(row => !seen.has(row.id));
      update({ notifications: [...state.notifications, ...appended], loadedPages: page, hasMore: inbox.hasMore === true });
    } catch (error) {
      if (!disposed && current === version) listFailure(error);
    } finally {
      if (!disposed && current === version) update({ loading: false });
    }
  }
  async function save(id?: string) {
    if (disposed || state.saving || (id && !state.notifications.some(row => row.id === id && !row.readAt))) return;
    const interruptedRead = requestedLimit > 0;
    mutationError = '';
    update({ saving: true, savingId: id || 'all', error: errors() });
    // A GET begun before this write must never overwrite the saved result.
    ++version;
    ++countVersion;
    request?.abort();
    countRequest?.abort();
    requestedLimit = 0;
    update({ loading: false });
    try {
      const csrf = await getCsrfToken();
      if (disposed) return;
      if (id) {
        const { notification } = await client.markRead(id, csrf);
        if (disposed) return;
        if (notification.id !== id || notification.recipientUserId !== accountId || !notification.readAt) throw new Error('تعذر التحقق من تحديث الإشعار');
        const needsRefresh = interruptedRead || requestedLimit > 0 || limit > state.loadedLimit;
        ++version;
        ++countVersion;
        request?.abort();
        countRequest?.abort();
        requestedLimit = 0;
        update({ notifications: state.notifications.map(row => row.id === id ? mapDelivery(notification) : row), unreadCount: null, loading: false });
        if (needsRefresh) await refresh();
        else await refreshCount();
      } else {
        await client.markAllRead(csrf);
        if (disposed) return;
        // Do not mark newly arrived deliveries read merely because read-all succeeded.
        update({unreadCount:null});
        await refresh();
      }
    } catch (error) {
      if (disposed) return;
      mutationError = message(error,'تعذر حفظ تحديث الإشعارات');
      update({unreadCount:null,error:errors()});
      // A write may have reached the server despite a failed reply. Resume
      // the exact desired 20/50 read and reconcile, keeping the write error.
      await refresh();
    }
    finally { update({ saving: false, savingId: '' }); }
  }
  const stream = createEventSource?.(client.streamURL(), { withCredentials: true });
  const connected = () => { update({ isConnected: true }); void refresh(); };
  const notification = () => { void refresh(); };
  const unreadCount = (event: Event) => {
    if (disposed) return;
    try {
      const data: unknown = JSON.parse((event as MessageEvent).data);
      if (data && typeof data === 'object' && 'count' in data && validCount(data.count)) {
        ++countVersion;
        acceptCount(data.count);
      }
    } catch { /* Malformed events cannot replace known server state. */ }
  };
  stream?.addEventListener('connected', connected);
  stream?.addEventListener('notification', notification);
  stream?.addEventListener('unread_count', unreadCount);
  if (stream) stream.onerror = () => update({ isConnected: false });
  return {
    snapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    refresh,
    loadMore,
    setLimit(next: 20 | 50) {
      limit = next;
      if (!disposed && next > state.loadedLimit && next > requestedLimit) void refresh();
    },
    markRead: (id: string) => save(id),
    markAllRead: () => save(),
    dispose() {
      disposed = true;
      ++version;
      ++countVersion;
      request?.abort();
      countRequest?.abort();
      stream?.removeEventListener('connected', connected);
      stream?.removeEventListener('notification', notification);
      stream?.removeEventListener('unread_count', unreadCount);
      if (stream) { stream.onerror = null; stream.close(); }
      listeners.clear();
    },
  };
}
