import { Hash } from 'lucide-react';

export function QuestionCodeDisclosure({ code }: { code: string }) {
  return <details className="inline-flex max-w-full items-center text-xs text-slate-700">
    <summary className="inline-flex min-h-[28px] cursor-pointer items-center rounded-lg border border-slate-200 bg-white p-1.5 focus-visible:outline-2 focus-visible:outline-indigo-600" aria-label="عرض كود السؤال" title="عرض كود السؤال">
      <Hash size={14} aria-hidden="true" />
    </summary>
    <bdi dir="ltr" className="mx-1 rounded bg-slate-100 px-1.5 py-1 font-mono [overflow-wrap:anywhere]">{code}</bdi>
  </details>;
}
