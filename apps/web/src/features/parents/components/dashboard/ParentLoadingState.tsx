import React from 'react';
import { Loader2 } from 'lucide-react';

export function ParentLoadingState() {
  return (
    <div className="flex items-center justify-center gap-2 p-10 font-bold text-slate-400">
      <Loader2 size={18} className="animate-spin text-emerald-600" />
      <span>جاري تحميل البيانات...</span>
    </div>
  );
}
