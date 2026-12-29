import { SchoolEntitlementPanel } from './SchoolEntitlementPanel';
import { useState } from 'react';
import { Download, Key } from 'lucide-react';
import { useSchoolsAdmin } from '../SchoolsAdminContext';

export function SchoolPackagesTab() {
  const { packageProducts, selectedProductId, setSelectedProductId, newCodeMaxUses, setNewCodeMaxUses, newCodeDurationDays, setNewCodeDurationDays, codeActionBusy, accessCodes, paidPackageProducts, handleGenerateAccessCode, handleToggleAccessCodeStatus, handleExportAccessCodesCsv } = useSchoolsAdmin();
  const [page,setPage]=useState(1);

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
              disabled={codeActionBusy || paidPackageProducts.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50 cursor-pointer"
            >
              <Key size={15} />
              <span>{codeActionBusy ? 'جاري التوليد...' : 'توليد كود وصول جديد'}</span>
            </button>
            <button
              type="button"
              onClick={()=>void handleExportAccessCodesCsv()}
              disabled={accessCodes.length === 0 || codeActionBusy}
              className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3.5 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
            >
              <Download size={15} />
              <span>تصدير CSV (Excel)</span>
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3 border-t border-gray-100 pt-4">
          <div>
            <label className="block text-[11px] font-black text-gray-600 mb-1">الباقة المدفوعة المرتبطة</label>
            <select
              aria-label="الباقة المدفوعة المرتبطة"
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-white p-2 text-xs font-bold"
            >
              {paidPackageProducts.length === 0 ? (
                <option value="">لا توجد باقات مدفوعة نشطة في التجارة</option>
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
              value={newCodeDurationDays}
              onChange={(e) => setNewCodeDurationDays(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-xl border border-gray-200 p-2 text-xs font-bold"
            />
          </div>
        </div>
      </div>

      {/* Access Codes List */}
      <div className="rounded-3xl border border-gray-100 bg-white overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-gray-100 bg-gray-50 text-[11px] font-black text-gray-500">
              <tr>
                <th className="p-4">رمز التفعيل (Access Code)</th>
                <th className="p-4">الباقة المشمولة</th>
                <th className="p-4">تاريخ الصلاحية</th>
                <th className="p-4">الاستخدام</th>
                <th className="p-4">الحالة</th>
                <th className="p-4">الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 font-bold text-gray-700">
              {accessCodes.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-gray-400">
                    لا توجد أكواد وصول مسجلة لهذه المدرسة بعد. اختر باقة مدفوعة ثم اضغط «توليد كود وصول جديد».
                  </td>
                </tr>
              ) : (
                accessCodes.slice((page-1)*25,page*25).map((code) => {
                  const pkgName = packageProducts.find((p) => p.id === code.productId)?.name || code.productId;
                  const expired = new Date(code.expiresAt).getTime() <= Date.now();
                  return (
                    <tr key={code.id} className="hover:bg-gray-50/50">
                      <td className="p-4 font-mono font-black text-indigo-700">{code.code}</td>
                      <td className="p-4">{pkgName}</td>
                      <td className="p-4 text-gray-500">{code.expiresAt ? code.expiresAt.slice(0, 10) : '—'}</td>
                      <td className="p-4">
                        {code.currentUses} / {code.maxUses}
                      </td>
                      <td className="p-4">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                            code.status === 'active' && !expired && code.currentUses < code.maxUses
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
                                ? 'متاح للاستخدام'
                                : code.status === 'paused'
                                  ? 'موقوف مؤقتًا'
                                  : 'مؤرشف'}
                        </span>
                      </td>
                      <td className="p-4">
                        {code.status !== 'archived' ? (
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
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {accessCodes.length>25&&<div className="flex justify-between p-3 text-xs"><button type="button" disabled={page===1||codeActionBusy} onClick={()=>setPage(page-1)}>السابق</button><span>{page}/{Math.ceil(accessCodes.length/25)}</span><button type="button" disabled={page*25>=accessCodes.length||codeActionBusy} onClick={()=>setPage(page+1)}>التالي</button></div>}
      </div>
    </div>
  );
}
