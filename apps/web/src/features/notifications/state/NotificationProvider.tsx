import { createContext, useCallback, useContext, useMemo, useRef, useSyncExternalStore, type PropsWithChildren } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { notificationClient } from '../api/notification-client';
import { createNotificationSession, emptyNotificationSnapshot } from './notification-session';

type Limit = 20 | 50;
type Session = ReturnType<typeof createNotificationSession>;
const empty = emptyNotificationSnapshot();

function createConsumerStore(accountId: string, getCsrfToken: () => Promise<string>) {
  const consumers = new Map<() => void, Limit>();
  let session: Session | undefined;
  let unsubscribe: (() => void) | undefined;
  const wantedLimit = (): Limit => [...consumers.values()].includes(50) ? 50 : 20;
  const emit = () => consumers.forEach((_, listener) => listener());
  let scheduled = false;
  function attach() {
    if (session) {
      session.setLimit(wantedLimit());
      return;
    }
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (!consumers.size || session) return;
      session = createNotificationSession({
        accountId, client: notificationClient, getCsrfToken, initialLimit: wantedLimit(),
        createEventSource: typeof EventSource === 'undefined' ? undefined : (url, options) => new EventSource(url, options),
      });
      unsubscribe = session.subscribe(emit);
      void session.refresh();
    });
  }
  return {
    snapshot: () => session?.snapshot() ?? empty,
    subscribe(listener: () => void, limit: Limit) {
      consumers.set(listener, limit);
      attach();
      return () => {
        consumers.delete(listener);
        if (consumers.size) {
          session?.setLimit(wantedLimit());
          return;
        }
        unsubscribe?.(); unsubscribe = undefined;
        session?.dispose(); session = undefined;
      };
    },
    refresh: () => session?.refresh(),
    markRead: (id: string) => session?.markRead(id),
    markAllRead: () => session?.markAllRead(),
    loadMore: () => session?.loadMore(),
  };
}

const NotificationContext = createContext<ReturnType<typeof createConsumerStore> | null>(null);
const noop = () => undefined;

/** The authenticated account/role lifetime owns the connection, while
 * consumers determine the largest needed first-page read (bell 20/inbox 50).
 * Nothing runs on routes without an active notification surface. */
export function NotificationProvider({ children }: PropsWithChildren) {
  const { user, loading, getCsrfToken } = useAuth();
  const identity = !loading && user ? JSON.stringify([user.id,user.role,user.status,[...user.roles].sort()]) : '';
  const current = useRef({identity,getCsrfToken});
  current.current = {identity,getCsrfToken};
  const store = useMemo(() => identity && user?.id ? createConsumerStore(user.id, async () => {
    if (current.current.identity !== identity) throw new Error('تغير الحساب');
    const token = await current.current.getCsrfToken();
    if (current.current.identity !== identity) throw new Error('تغير الحساب');
    return token;
  }) : null, [identity,user?.id]);
  return <NotificationContext.Provider value={store}>{children}</NotificationContext.Provider>;
}
export function useNotificationSession(limit: Limit) {
  const store = useContext(NotificationContext);
  const subscribe = useCallback((listener: () => void) => store?.subscribe(listener,limit) ?? noop, [store,limit]);
  const snapshot = useSyncExternalStore(subscribe, store?.snapshot ?? (() => empty));
  return {
    snapshot, refresh: store?.refresh ?? noop, markRead: store?.markRead ?? noop, markAllRead: store?.markAllRead ?? noop, loadMore: store?.loadMore ?? noop,
  };
}
