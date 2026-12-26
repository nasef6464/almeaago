import { useState } from 'react';

export function ReviewFigure({ url, alt, onZoom }: { url: string; alt: string; onZoom?: (url: string) => void }) {
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [retry, setRetry] = useState(0);
  if (state === 'failed') {
    return <div className="space-y-2 text-xs font-bold text-amber-900">
      <p role="status">تعذّر تحميل صورة السؤال.</p>
      <button type="button" className="rounded-lg border border-amber-300 bg-white px-3 py-2" onClick={() => { setState('loading'); setRetry((value) => value + 1); }}>إعادة تحميل الصورة</button>
    </div>;
  }
  const image = <img key={retry} src={url} alt={alt} decoding="async"
    onLoad={() => setState('ready')} onError={() => setState('failed')}
    className="mx-auto max-h-[min(320px,36dvh)] w-full rounded-xl object-contain" />;
  return <>
    {state === 'loading' && <p role="status" className="px-2 py-3 text-xs text-slate-600">جاري تحميل صورة السؤال...</p>}
    {onZoom ? <button type="button" className="block w-full cursor-zoom-in rounded-xl" onClick={() => onZoom(url)} disabled={state !== 'ready'}>{image}</button> : image}
  </>;
}
