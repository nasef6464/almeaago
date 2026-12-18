import React from 'react';
import { Check, ShieldCheck, XCircle } from 'lucide-react';
import type { ParentPaymentApproval } from '../../api/parents-types';
import { formatParentDate } from '../../pages/parent-dashboard/parentDashboardHelpers';
import { ParentLoadingState } from './ParentLoadingState';

interface ParentApprovalsTabProps {
  approvals: ParentPaymentApproval[];
  approvalsLoading: boolean;
  approvalsError: string;
  approvalBusyId: string;
  onDecision: (item: ParentPaymentApproval, decision: 'approved' | 'rejected') => void;
}

export function ParentApprovalsTab({
  approvals,
  approvalsLoading,
  approvalsError,
  approvalBusyId,
  onDecision,
}: ParentApprovalsTabProps) {
  return (
    <section className="rounded-3xl border border-slate-100 bg-white p-5 sm:p-6 shadow-xs animate-fade-in">
      <div className="border-b border-slate-100 pb-4 mb-5">
        <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
          <ShieldCheck className="text-emerald-600" size={22} /> الموافقات وطلبات السداد الأبوية
        </h2>
        <p className="mt-1 text-xs text-slate-500 font-bold">
          مراجعة واعتماد أو رفض طلبات الشراء والاشتراكات المعلقة للأبناء المرتبطين.
        </p>
      </div>

      {approvalsError ? (
        <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700">
          {approvalsError}
        </div>
      ) : null}

      <div className="space-y-4">
        {approvalsLoading ? (
          <ParentLoadingState />
        ) : approvals.length > 0 ? (
          approvals.map((appr) => (
            <div
              key={appr.id}
              data-testid="parent-approval-card"
              className="rounded-2xl border border-slate-100 bg-slate-50/60 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-black text-emerald-800">
                    {appr.productType}
                  </span>
                  <span className="text-xs font-bold text-slate-500">الطالب: {appr.studentName}</span>
                  <span className="text-xs text-slate-400 font-bold">{formatParentDate(appr.createdAt)}</span>
                </div>
                <h3 className="mt-2 text-base font-black text-slate-900">{appr.productName}</h3>
                <p className="mt-1 text-xs font-bold text-slate-600">
                  المبلغ: {(appr.finalAmountMinor / 100).toFixed(2)} {appr.currency}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={approvalBusyId === appr.id}
                  onClick={() => onDecision(appr, 'approved')}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3.5 py-2 text-xs font-black text-white disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>موافقة</span>
                </button>
                <button
                  type="button"
                  disabled={approvalBusyId === appr.id}
                  onClick={() => onDecision(appr, 'rejected')}
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 px-3.5 py-2 text-xs font-black text-rose-700 disabled:opacity-50"
                >
                  <XCircle size={14} />
                  <span>رفض</span>
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 p-8 text-center">
            <ShieldCheck className="mx-auto mb-2 text-slate-300" size={32} />
            <div className="text-sm font-black text-slate-700">لا توجد طلبات موافقات أو تراخيص مسجلة حالياً</div>
            <p className="mt-1 text-xs font-bold text-slate-500">
              ستظهر هنا أي طلبات شراء أو موافقات معلقة للأبناء المرتبطين بحسابك.
            </p>
          </div>
        )}
      </div>
      <div className="mt-4 rounded-xl bg-slate-50 p-3 text-xs font-bold text-slate-500 text-center border border-slate-100">
        ملاحظة: نماذج التراخيص الموقعة يتم تسليمها مباشرة لإدارة المدرسة المعنية وفق الإجراءات النظامية.
      </div>
    </section>
  );
}
