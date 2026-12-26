import { useEffect, useRef } from 'react';

export function GuestCheckpointSignIn({ loginUrl }: { loginUrl: string }) {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => { link.current?.focus(); }, []);
  return (
    <div role="dialog" aria-modal="true" aria-label="سؤال تفاعلي يحتاج تسجيل الدخول"
      className="fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto overscroll-contain bg-black/80 p-3 backdrop-blur-md sm:absolute sm:z-40" dir="rtl">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 text-center text-slate-900 shadow-2xl">
        <h3 className="text-base font-black">سجّل الدخول لمتابعة السؤال المصوّر</h3>
        <p className="mt-2 text-sm leading-relaxed">توقف الفيديو عند هذا السؤال. سجّل الدخول لعرض الصور والإجابة ثم تابع نفس الدرس.</p>
        <a ref={link} href={loginUrl} onKeyDown={event => {
          // Only the single action is available while the checkpoint blocks playback.
          if (event.key === 'Tab') event.preventDefault();
        }} className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-indigo-600 px-5 text-sm font-black text-white focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2">
          تسجيل الدخول لمتابعة الدرس
        </a>
      </div>
    </div>
  );
}
