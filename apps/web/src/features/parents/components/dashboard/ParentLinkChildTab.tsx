import React from 'react';
import { UserPlus } from 'lucide-react';
import type { ParentChildSummary, RecentlyUnlinkedStudent } from '../../api/parents-types';
import { ParentUnlinkConfirmPanel } from '../ParentUnlinkConfirmPanel';
import { RecentlyUnlinkedChildren } from '../RecentlyUnlinkedChildren';

interface ParentLinkChildTabProps {
  children: ParentChildSummary[];
  totalChildren: number;
  linkError: string;
  unlinkBusyId: string;
  unlinkTarget: { studentId: string; name: string } | null;
  unlinkConfirmName: string;
  recentlyUnlinked: RecentlyUnlinkedStudent[];
  onStartUnlink: (target: { studentId: string; name: string }) => void;
  onConfirmNameChange: (value: string) => void;
  onConfirmUnlink: () => void;
  onCancelUnlink: () => void;
  onUndoUnlink: (studentId: string) => void;
}

export function ParentLinkChildTab({
  children,
  totalChildren,
  linkError,
  unlinkBusyId,
  unlinkTarget,
  unlinkConfirmName,
  recentlyUnlinked,
  onStartUnlink,
  onConfirmNameChange,
  onConfirmUnlink,
  onCancelUnlink,
  onUndoUnlink,
}: ParentLinkChildTabProps) {
  return (
    <section className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs max-w-2xl mx-auto animate-fade-in">
      <div className="text-center mb-6">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 mx-auto font-black mb-3">
          <UserPlus size={24} />
        </span>
        <h2 className="text-xl font-black text-slate-900">إجراءات توثيق وربط الأبناء</h2>
        <p className="mt-1 text-xs text-slate-500 font-bold max-w-md mx-auto leading-relaxed">
          يتم ربط حساب ولي الأمر بالطلاب مركزياً عبر إدارة المنصة لحماية خصوصية بيانات الطلاب وضمان صحة السجلات الأكاديمية.
        </p>
      </div>

      <div className="space-y-4">
        {linkError ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
            {linkError}
          </div>
        ) : null}

        <div className="rounded-2xl bg-slate-50 p-5 border border-slate-200/80 space-y-3">
          <h3 className="text-xs font-black text-slate-900">الأبناء المرتبطون حالياً ({totalChildren}):</h3>
          {totalChildren > children.length && <p className="text-[11px] font-bold text-slate-500">تُعرض أسماء الصفحة الحالية فقط.</p>}
          <div className="divide-y divide-slate-200/70 rounded-xl border border-slate-200 bg-white">
            {children.length === 0 ? (
              <div className="p-3 text-center text-xs font-bold text-slate-500">
                {totalChildren > 0 ? 'لا يوجد أبناء في الصفحة الحالية؛ الأبناء المرتبطون في صفحات أخرى.' : 'لا يوجد أبناء مرتبطون بحسابك حاليًا. اتبع الخطوات أدناه لتوثيق الربط عبر إدارة المنصة.'}
              </div>
            ) : (
              children.map((child) => (
                <div key={child.studentId} className="flex items-center justify-between gap-3 p-3">
                  <div>
                    <div className="text-xs font-black text-slate-900">{child.name}</div>
                    <div className="text-[11px] font-bold text-slate-500">علاقة موثقة</div>
                  </div>
                  <button
                    type="button"
                    disabled={unlinkBusyId === child.studentId}
                    onClick={() => onStartUnlink({ studentId: child.studentId, name: child.name })}
                    className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    {unlinkBusyId === child.studentId ? 'جاري الإلغاء...' : 'إلغاء الربط'}
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {unlinkTarget ? (
          <ParentUnlinkConfirmPanel
            target={unlinkTarget}
            confirmName={unlinkConfirmName}
            onConfirmNameChange={onConfirmNameChange}
            busy={unlinkBusyId === unlinkTarget.studentId}
            onConfirm={onConfirmUnlink}
            onCancel={onCancelUnlink}
          />
        ) : null}

        <RecentlyUnlinkedChildren items={recentlyUnlinked} busyId={unlinkBusyId} onUndo={onUndoUnlink} variant="link" />

        <div className="rounded-2xl bg-slate-50 p-5 border border-slate-200/80 space-y-3">
          <h3 className="text-xs font-black text-slate-900">خطوات إضافة ابن غير ظاهر في حسابك:</h3>
          <ol className="list-decimal list-inside space-y-2 text-xs font-medium text-slate-700 leading-relaxed">
            <li>تواصل مع إدارة المنصة واطلب ربط حسابك بابنك.</li>
            <li>تزويد المدرسة برقم السجل المدني لولي الأمر ورقم الهوية الوطنية للطالب لمطابقة بيانات نظام نور.</li>
            <li>بمجرد اعتماد إدارة المنصة للعلاقة، ستظهر بيانات الابن ونتائجه وتقاريره الأسبوعية تلقائياً في هذه اللوحة دون الحاجة لأي إدخال يدوي.</li>
          </ol>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 text-xs font-bold text-blue-900 leading-relaxed">
          ℹ️ <strong>حماية الخصوصية:</strong> منصة المئة لا تتيح الربط الذاتي المفتوح عبر المتصفح لمنع الوصول غير المصرح به إلى سجلات درجات وتقارير الطلاب.
        </div>
      </div>
    </section>
  );
}
