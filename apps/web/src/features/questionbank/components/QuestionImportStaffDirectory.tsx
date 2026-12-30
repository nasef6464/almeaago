import type { ImportStaffOption, useImportStaffDirectory } from '../hooks/useImportStaffDirectory';

export function ImportStaffOptions({staff,currentId,includeEmail=false}:{staff:ImportStaffOption[];currentId:string;includeEmail?:boolean}) {
  return (
    <>
      {currentId && !staff.some(item=>item.id===currentId) ? (
        <option value={currentId}>إسناد محفوظ خارج نتائج البحث</option>
      ) : null}
      {staff.map(item => <option key={item.id} value={item.id}>{item.name}{includeEmail ? ' ('+item.email+')' : ''}</option>)}
    </>
  );
}

export function QuestionImportStaffDirectory({directory,busy}:{directory:ReturnType<typeof useImportStaffDirectory>;busy:boolean}) {
  const disabled = busy || directory.loading;
  const searchDisabled = disabled || directory.invalidSearch;
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-2">
      <div className="font-bold text-slate-800">دليل المؤلفين والمراجعين</div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 space-y-1 font-bold">
          <span>بحث المؤلف والمراجع</span>
          <input className="block w-full rounded-lg border p-2 font-normal" value={directory.searchInput}
            onChange={e=>directory.setSearchInput(e.target.value)} disabled={busy} maxLength={120} aria-invalid={directory.invalidSearch}
            placeholder="اسم المعلم أو بريده"
            onKeyDown={e=>{if(e.key==='Enter'&&!searchDisabled){e.preventDefault();directory.search();}}}/>
        </label>
        <button type="button" className="min-h-10 rounded-lg border bg-slate-50 px-3 font-bold disabled:opacity-50" disabled={searchDisabled} onClick={directory.search}>بحث الموظفين</button>
      </div>
      {directory.invalidSearch ? <p role="alert">نص البحث أطول من الحد المسموح.</p> : null}
      {directory.loading ? <p role="status">جارٍ تحميل نتائج الموظفين…</p> : null}
      {directory.failed ? <p role="alert">تعذر تحميل نتائج الموظفين. <button type="button" className="font-bold underline" disabled={busy} onClick={directory.retry}>إعادة محاولة الموظفين</button></p> : null}
      {directory.pagination ? (
        <div className="flex flex-wrap items-center gap-2">
          {directory.appliedSearch ? <bdi className="text-slate-600">نتائج: {directory.appliedSearch}</bdi> : null}
          <span role="status">{directory.pagination.total===0 ? 'لا توجد نتائج مطابقة.' : <span>صفحة {directory.pagination.page} من {directory.pagination.totalPages}</span>}</span>
          <button type="button" className="rounded border px-2 py-1 disabled:opacity-40" disabled={disabled||directory.pagination.page<=1} onClick={directory.previous}>السابق في الموظفين</button>
          <button type="button" className="rounded border px-2 py-1 disabled:opacity-40" disabled={disabled||directory.pagination.page>=directory.pagination.totalPages} onClick={directory.next}>التالي في الموظفين</button>
        </div>
      ) : null}
      <p className="text-slate-600">تُعرض 20 نتيجة في الصفحة. تبقى الاختيارات المحفوظة عند تغيير نتائج البحث؛ يتحقق الخادم من صلاحية الإسناد للمادة.</p>
    </div>
  );
}
