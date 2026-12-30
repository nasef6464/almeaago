type Props={text:string;accepted:boolean;onAccept:(accepted:boolean)=>void};
export function LegacyAIContextReview({text,accepted,onAccept}:Props){
  return <div className="space-y-2 rounded-xl border border-amber-300 bg-white p-3 text-xs text-amber-900">
    <p role="status">وجدنا سياق نصي قديم غير مصنّف. لا يُرسل إلى المساعد. راجع النص بالكامل، ولا توافق إذا تضمن إجابات أو مفاتيح أو بيانات خاصة.</p>
    <pre data-testid="legacy-ai-context-preview" dir="auto" className="max-h-44 overflow-auto whitespace-pre-wrap break-words rounded bg-slate-50 p-2">{text}</pre>
    <label className="flex items-start gap-2 font-semibold">
      <input type="checkbox" checked={accepted} onChange={event=>onAccept(event.target.checked)}/>
      أوافق على تحويل النص بعد مراجعته إلى النص المقروء الذي يمكن للمساعد استخدامه في الإصدار الجديد.
    </label>
  </div>;
}
