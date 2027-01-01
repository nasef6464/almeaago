import { apiFetch } from '../../../shared/api/http';
import { useEffect, useState } from 'react';

type AssetResponse = {
  asset?: { id: string; publicUrl: string; status: string; mimeType: string };
};
type ImageState = {
  assetId: string;
  url: string;
  loading: boolean;
  error: boolean;
};

const DRAFT_FIGURE_PATH = /^\/api\/v1\/media\/question-figures\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// One lookup per asset per session: a stem figure plus four choice artworks
// otherwise fire five metadata requests per question, repeated on every
// revisit. Only successes stay cached; failures evict so retry refetches.
const assetUrlCache = new Map<string, Promise<string>>();

function resolveAssetUrl(assetId: string): Promise<string> {
  const cached = assetUrlCache.get(assetId);
  if (cached) return cached;
  const request = apiFetch(`/api/v1/media/assets/${encodeURIComponent(assetId)}`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })
    .then(async (response) => {
      if (!response.ok) throw new Error('Media lookup failed');
      const payload = (await response.json()) as AssetResponse;
      const asset = payload.asset;
      const url = safeImageURL(asset?.publicUrl ?? '');
      if (asset?.id !== assetId || asset.status !== 'active' || !asset.mimeType?.startsWith('image/') || !url) {
        throw new Error('Media is not an active image');
      }
      return url;
    })
    .catch((error) => {
      if (assetUrlCache.get(assetId) === request) assetUrlCache.delete(assetId);
      throw error;
    });
  assetUrlCache.set(assetId, request);
  return request;
}

function safeImageURL(value: string): string {
  // Always use the application origin so the preview request carries its
  // session cookie. Do not accept arbitrary relative media URLs.
  if (DRAFT_FIGURE_PATH.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : '';
  } catch {
    return '';
  }
}

/**
 * Resolve an existing QuestionBank media reference through the authenticated Go
 * media API. Only active image assets may be displayed. The question/option
 * identity stays in QuestionBank; no image bytes or duplicate URLs are stored.
 */
export function QuestionAssetImage({
  assetId,
  alt,
  className = '',
  onZoom,
}: {
  assetId: string;
  alt: string;
  className?: string;
  onZoom?: (url: string) => void;
}) {
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<ImageState | null>(null);

  useEffect(() => {
    if (!assetId) {
      setState(null);
      return;
    }
    if (DRAFT_FIGURE_PATH.test(assetId) || assetId.startsWith('data:') || assetId.startsWith('http://') || assetId.startsWith('https://')) {
      setState({ assetId, url: assetId, loading: false, error: false });
      return;
    }
    // Shared/cached lookup: do not abort it when one consumer unmounts.
    let cancelled = false;
    setState({ assetId, url: '', loading: true, error: false });
    resolveAssetUrl(assetId)
      .then((url) => {
        if (!cancelled) setState({ assetId, url, loading: false, error: false });
      })
      .catch(() => {
        if (!cancelled) setState({ assetId, url: '', loading: false, error: true });
      });
    return () => { cancelled = true; };
  }, [assetId, retry]);

  if (!assetId) return null;
  const current = state?.assetId === assetId ? state : null;

  if (!current || current.loading) {
    return <span role="status" className="block rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-500">جاري تحميل الصورة...</span>;
  }

  if (current.error) {
    return (
      <span className="block rounded-xl border border-amber-200 bg-amber-50 p-3 text-center text-xs font-bold text-amber-800">
        <span className="block">تعذر تحميل {alt}</span>
        <button type="button" className="mt-2 rounded-lg border border-amber-300 bg-white px-3 py-1" onClick={() => setRetry(value => value + 1)}>
          إعادة تحميل الصورة
        </button>
      </span>
    );
  }

  return (
    <img
      src={current.url}
      alt={alt}
      loading="lazy"
      decoding="async"
      onClick={onZoom ? () => onZoom(current.url) : undefined}
      tabIndex={onZoom ? 0 : undefined}
      onKeyDown={onZoom ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onZoom(current.url);
        }
      } : undefined}
      className={`${className || 'mx-auto max-h-[min(320px,36dvh)] max-w-full rounded-xl object-contain'} ${
        onZoom ? 'cursor-zoom-in hover:opacity-90 transition' : ''
      }`}
      onError={() => { assetUrlCache.delete(assetId); setState({ assetId, url: '', loading: false, error: true }); }}
    />
  );
}
