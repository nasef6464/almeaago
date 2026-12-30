import { ShieldCheck } from 'lucide-react';
import type { useAuthoringRequestMatch } from '../hooks/useAuthoringRequestMatch';

interface Props {
  busy: boolean;
  requestState: ReturnType<typeof useAuthoringRequestMatch>['state'];
  onImportJson: (file: File | null) => void;
  onAttachRequest: (file: File) => void;
  onRemoveRequest: () => void;
}

export function QuestionImportFileControls({ busy, requestState, onImportJson, onAttachRequest, onRemoveRequest }: Props) {
  return (
    <header>
        <h2 id="question-import-heading" className="flex items-center gap-2 font-black">
          <ShieldCheck size={18} className="text-sky-700" aria-hidden="true" /> استيراد الأسئلة
        </h2>
        <p className="mt-2 text-sm leading-7 text-gray-600">
          افحص دفعة من 100 سؤال كحد أقصى، ثم احفظها كقيد مراجعة (pending_review).
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-10 cursor-pointer items-center rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-900 hover:bg-indigo-100">
            <input type="file" accept=".json,application/json" className="sr-only" disabled={busy||requestState.kind==='loading'}
              onChange={(event) => { onImportJson(event.target.files?.[0] ?? null); event.currentTarget.value = ''; }} />
            استيراد ملف JSON
          </label>
          <span className="text-[11px] font-bold text-slate-500">
            استورد حزمة التصدير الخارجية أو manifest JSON بعد التحقق منها. رمز المستند الجديد يحدد المصدر فقط (مثل BOOK01)، دون بادئة المسار والمادة؛ لا تغيّر رموز المصادر السابقة.
          </span>
        </div>
        <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50 p-2 text-xs">
          <label className="font-bold">إرفاق طلب التأليف (اختياري)
            <input type="file" accept=".json,application/json" className="block w-full" disabled={busy||requestState.kind==='loading'} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)onAttachRequest(f);}}/>
          </label>
          <p>أرفق الطلب الأصلي للتحقق من العدد والمهارات ومعرفات المصادر والبنك المحدد قبل الفحص، ثم استورد ملف الأسئلة الناتج. بدون الطلب يبقى الاستيراد المعتاد.</p>
          {requestState.kind==='ready'?<p role="status">طلب مرفق: {requestState.expected.count} سؤال. ستُعاد المطابقة قبل الفحص والحفظ.</p>:null}
          {requestState.kind==='loading'?<p role="status">جارٍ التحقق من الطلب…</p>:null}
          {requestState.kind==='invalid'?<p role="alert">{requestState.message}</p>:null}
          {requestState.kind!=='none'?<button type="button" disabled={busy} onClick={onRemoveRequest} className="mt-1 rounded border bg-white px-2 py-1">إزالة الطلب والعودة للاستيراد المعتاد</button>:null}
        </div>
      </header>
  );
}
