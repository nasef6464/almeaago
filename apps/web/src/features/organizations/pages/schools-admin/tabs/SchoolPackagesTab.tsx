import { SchoolEntitlementPanel } from './SchoolEntitlementPanel';
import { Download, Key } from 'lucide-react';
import { useSchoolsAdmin } from '../SchoolsAdminContext';
import { DataTable } from '../../../../../shared/components/DataTable';

export function SchoolPackagesTab() {
  const { packageProducts, selectedProductId, setSelectedProductId, newCodeMaxUses, setNewCodeMaxUses, newCodeDurationDays, setNewCodeDurationDays, codeActionBusy, accessCodes,accessCodesPage,accessCodesHasMore,accessCodesLoading,accessCodesError,previousAccessCodesPage,nextAccessCodesPage,retryAccessCodesPage,codeSummary,codeSummaryLoading,codeSummaryError,refreshCodeSummary,packageProductsLoading,packageProductsError,retryPackageProducts,paidPackageProducts, handleGenerateAccessCode, handleToggleAccessCodeStatus, handleExportAccessCodesCsv,createUncertain,canClearUncertain,clearUncertainCode } = useSchoolsAdmin();

  return (
    <div className="space-y-6">
      <SchoolEntitlementPanel/>
      <div className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-black text-gray-900">باقات الوصول ورموز التفعيل (B2B Access Codes)</h2>
            <p className="text-xs font-bold text-gray-500">
              أكواد التفعيل المخصصة للمدرسة وربط المقاعد بالباقات التعليمية المعتمدة.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleGenerateAccessCode()}
              disabled={codeActionBusy||packageProductsLoading||Boolean(packageProductsError)||accessCodesLoading||Boolean(accessCodesError)||(!createUncertain&&paidPackageProducts.length === 0)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              <Key size={15} />
              <span>{codeActionBusy ? 'جارٍ تنفيذ الطلب...' : createUncertain?'إعادة محاولة الكود نفسه':'توليد كود وصول جديد'}</span>
            </button>
            <button
              type="button"
              onClick={()=>void handleExportAccessCodesCsv()}
              disabled={codeActionBusy||!codeSummary||codeSummary.totalCodes===0||packageProductsLoading}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
            >
              <Download size={15} />
              <span>تصدير CSV (Excel)</span>
            </button>
          </div>
        </div>

        {packageProductsLoading&&<p role="status" className="text-xs">جارٍ تحميل دليل الباقات…</p>}
        {packageProductsError&&<p role="alert" className="text-xs text-rose-700">{packageProductsError} <button type="button" disabled={codeActionBusy} onClick={retryPackageProducts} className="underline">إعادة تحميل الباقات</button></p>}
        {codeSummaryLoading&&<p role="status" className="text-xs">جارٍ تحديث ملخص الأكواد…</p>}
        {codeSummaryError&&<p role="alert" className="text-xs text-rose-700">{codeSummaryError} <button type="button" disabled={codeActionBusy} onClick={refreshCodeSummary} className="underline">إعادة تحميل ملخص الأكواد</button></p>}
        {codeSummary&&<p className="text-xs font-bold">إجمالي الأكواد {codeSummary.totalCodes} · المتاحة {codeSummary.availableCodes} · الاستخدامات المسجلة {codeSummary.totalRegisteredUses}</p>}
        {createUncertain&&<div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">لم يتأكد إنشاء الكود <b dir="ltr">{createUncertain.code}</b>. أعد المحاولة بنفس البيانات أو راجع الكشف الكامل؛ غياب الكود عن الصفحة الأولى ليس دليلاً على عدم وجوده. <button type="button" disabled={!canClearUncertain} onClick={clearUncertainCode} className="underline">راجعت الكشف الكامل وأريد بدء كود جديد</button></div>}
        <div className="grid gap-3 sm:grid-cols-3 border-t border-gray-100 pt-4">
          <div>
            <label className="block text-[11px] font-black text-gray-600 mb-1">الباقة المدفوعة المرتبطة</label>
            <select
              aria-label="الباقة المدفوعة المرتبطة"
              disabled={codeActionBusy||Boolean(createUncertain)||packageProductsLoading||Boolean(packageProductsError)}
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white p-2 text-xs font-bold"
            >
              {paidPackageProducts.length === 0 ? (
                <option value="">{packageProductsLoading?'جارٍ تحميل الباقات…':packageProductsError?'تعذّر تحميل الباقات':'لا توجد باقات مدفوعة نشطة في التجارة'}</option>
              ) : (
                paidPackageProducts.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {pkg.name} ({pkg.code})
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-black text-gray-600 mb-1">عدد المقاعد لكل كود</label>
            <input
              aria-label="عدد المقاعد لكل كود"
              type="number"
              min={1}
              max={10000}
              disabled={codeActionBusy||Boolean(createUncertain)}
              value={newCodeMaxUses}
              onChange={(e) => setNewCodeMaxUses(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-xl border border-gray-200 p-2 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-black text-gray-600 mb-1">مدة الصلاحية (أيام)</label>
            <input
              aria-label="مدة الصلاحية بالأيام"
              type="number"
              min={1}
              max={3650}
              disabled={codeActionBusy||Boolean(createUncertain)}
              value={newCodeDurationDays}
              onChange={(e) => setNewCodeDurationDays(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-xl border border-gray-200 p-2 text-xs font-bold"
            />
          </div>
        </div>
      </div>

      {/* Access Codes List */}
      <div className="rounded-3xl border border-gray-100 bg-white overflow-hidden shadow-sm">
        <DataTable
          caption="أكواد الوصول"
          containerClassName=""
          scrollClassName="overflow-x-auto"
          tableClassName="w-full text-right text-xs"
          theadClassName="border-b border-gray-100 bg-gray-50 text-[11px] font-black text-gray-500"
          tbodyClassName="divide-y divide-gray-100 font-bold text-gray-700"
          rowClassName="hover:bg-gray-50/50"
          rows={accessCodesLoading || accessCodesError ? [] : accessCodes}
          rowKey={(code)=>code.id}
          emptyContent={accessCodesLoading ? <p role="status">جارٍ تحميل صفحة الأكواد…</p> :
            accessCodesError ? <p role="alert">{accessCodesError} <button type="button" disabled={codeActionBusy} onClick={retryAccessCodesPage} className="underline">إعادة تحميل الصفحة</button></p> :
            accessCodesPage===1?'لا توجد أكواد وصول مسجلة لهذه المدرسة بعد. اختر باقة مدفوعة ثم اضغط «توليد كود وصول جديد».':'لا توجد أكواد في هذه الصفحة.'}
          stateCellClassName={accessCodesLoading || accessCodesError ? 'p-8 text-center' : 'p-8 text-center text-gray-400'}
          columns={[
            {id:'code',header:'رمز التفعيل (Access Code)',headerClassName:'p-4',className:'p-4 font-mono font-black text-indigo-700',cell:(code)=>code.code},
            {id:'package',header:'الباقة المشمولة',headerClassName:'p-4',className:'p-4',cell:(code)=>packageProducts.find((p) => p.id === code.productId)?.name || code.productId},
            {id:'expiry',header:'تاريخ الصلاحية',headerClassName:'p-4',className:'p-4 text-gray-500',cell:(code)=>code.expiresAt ? code.expiresAt.slice(0, 10) : '—'},
            {id:'uses',header:'الاستخدام',headerClassName:'p-4',className:'p-4',cell:(code)=><>{code.currentUses} / {code.maxUses}</>},
            {id:'status',header:'الحالة',headerClassName:'p-4',className:'p-4',cell:(code)=>{
              const expired = new Date(code.expiresAt).getTime() <= Date.now();
              const future=Date.parse(code.startsAt)>Date.now();
              return <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                  code.status === 'active' && !expired && !future && code.currentUses < code.maxUses
                    ? 'bg-emerald-50 text-emerald-700'
                    : code.status === 'paused'
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-gray-100 text-gray-600'
                }`}
              >
                {expired
                  ? 'منتهي'
                  : code.currentUses >= code.maxUses
                    ? 'مكتمل الاستخدام'
                    : code.status === 'active'
                      ? future?'لم يبدأ بعد':'متاح للاستخدام'
                      : code.status === 'paused'
                        ? 'موقوف مؤقتًا'
                        : 'مؤرشف'}
              </span>;
            }},
            {id:'action',header:'الإجراء',headerClassName:'p-4',className:'p-4',cell:(code)=>{
              const expired = new Date(code.expiresAt).getTime() <= Date.now();
              return code.status !== 'archived' ? (
                <button
                  type="button"
                  disabled={codeActionBusy || (code.status==="paused" && (expired||code.currentUses>=code.maxUses))}
                  onClick={() => void handleToggleAccessCodeStatus(code)}
                  className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
                >
                  {code.status === 'active' ? 'إيقاف' : 'تفعيل'}
                </button>
              ) : (
                '—'
              );
            }},
          ]}
        />
        <div className="flex justify-between p-3 text-xs">
          <button type="button" disabled={accessCodesPage===1||codeActionBusy||accessCodesLoading} onClick={previousAccessCodesPage}>السابق</button>
          <span>صفحة الأكواد {accessCodesPage}</span>
          <button type="button" disabled={!accessCodesHasMore||codeActionBusy||accessCodesLoading} onClick={nextAccessCodesPage}>التالي</button>
        </div>
      </div>
    </div>
  );
}
