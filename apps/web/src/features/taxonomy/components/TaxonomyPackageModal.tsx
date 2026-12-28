import { Plus, X } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';
import type { CommerceContentType } from '../../commerce/api/commerce-types';
import type { AdminTaxonomyPath, AdminTaxonomySubject } from '../api/taxonomy-admin-client';
import type { TaxonomyPackageForm, TaxonomyPackageScope } from '../taxonomyModalForms';
import { packageContentLabels } from '../pathPackageScope';

type TaxonomyPackageModalProps = {
  selectedPath: AdminTaxonomyPath | null;
  subjects: AdminTaxonomySubject[];
  pkgForm: TaxonomyPackageForm;
  setPkgForm: Dispatch<SetStateAction<TaxonomyPackageForm>>;
  pending: string;
  error?: string;
  onClose: () => void;
  onSave: () => void | Promise<void>;
};

export function TaxonomyPackageModal({
  selectedPath,
  subjects,
  pkgForm,
  setPkgForm,
  pending,
  error,
  onClose,
  onSave,
}: TaxonomyPackageModalProps) {
  const title=pkgForm.mode==='edit'?`تعديل باقة لمسار ${selectedPath?.name}`:pkgForm.mode==='copy'?`إنشاء نسخة جديدة لمسار ${selectedPath?.name}`:`إنشاء باقة جديدة لمسار ${selectedPath?.name}`;
  const localizedSubjects = subjects.filter(subject => subject.status === 'active' && subject.pathId === selectedPath?.id);
  const updateScope = (id:string, change:(scope:TaxonomyPackageScope)=>TaxonomyPackageScope) =>
    setPkgForm(current=>({...current,scopes:current.scopes.map(scope=>scope.id===id?change(scope):scope)}));
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-fade-in" dir="rtl">
      <div role="dialog" aria-modal="true" aria-labelledby="path-package-title" className="w-full max-w-2xl max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-white p-4 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 id="path-package-title" className="text-lg font-black text-slate-900">{title}</h3>
          <button type="button" aria-label="إغلاق النموذج" disabled={pending.includes('package')} onClick={() => onClose()} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
            <X size={20} />
          </button>
        </div>

        <div className="space-y-3">
          {pkgForm.mode==='edit' && <p className="rounded-xl bg-amber-50 p-2 text-xs font-bold text-amber-800">لا يُسمح بإلغاء حقوق المشتركين أو الطلبات القائمة. أنشئ نسخة جديدة إذا أردت تغيير نطاقها.</p>}
          {pkgForm.mode==='copy' && <p className="rounded-xl bg-indigo-50 p-2 text-xs font-bold text-indigo-800">هذه باقة مستقلة تبدأ مخفية من البيع. لا يتغير الإصدار القديم أو وصول المشتركين.</p>}
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">اسم الباقة</label>
            <input
              value={pkgForm.name}
              onChange={(e) => setPkgForm({ ...pkgForm, name: e.target.value })}
              placeholder="مثال: باقة القدرات الشاملة"
              className="w-full rounded-xl border p-2.5 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">كود الباقة</label>
            <input
              value={pkgForm.code}
              onChange={(e) => setPkgForm({ ...pkgForm, code: e.target.value.toUpperCase() })}
              placeholder="مثال: QUDRAT-ALL"
              className="w-full rounded-xl border p-2.5 text-xs font-mono font-bold uppercase"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1">السعر بالهللة (100 هللة = 1 ريال)</label>
            <input
              type="number"
              min={1}
              step={1}
              aria-label="السعر بالهللة"
              value={pkgForm.priceMinor}
              onChange={(e) => setPkgForm({ ...pkgForm, priceMinor: Number(e.target.value) || 0 })}
              className="w-full rounded-xl border p-2.5 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1" htmlFor="package-description">وصف الباقة للطالب</label>
            <textarea id="package-description" rows={2} value={pkgForm.description} onChange={e=>setPkgForm(current=>({...current,description:e.target.value}))} className="w-full rounded-xl border p-2.5 text-xs"/>
          </div>
          <div>
            <label className="block text-xs font-black text-slate-700 mb-1" htmlFor="package-days">مدة الوصول بالأيام (اتركها فارغة للوصول غير المحدد)</label>
            <input id="package-days" type="number" min={1} max={3650} value={pkgForm.validityDays??''} onChange={e=>setPkgForm(current=>({...current,validityDays:e.target.value===''?null:Number(e.target.value)}))} className="w-full rounded-xl border p-2.5 text-xs"/>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-black">نطاقات الباقة</h4>
              <button type="button" disabled={pending.includes('package')||pkgForm.scopes.length>=200} className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-bold text-indigo-700" onClick={()=>setPkgForm(current=>({...current,scopes:[...current.scopes,{id:crypto.randomUUID(),subjectId:'',contentTypes:[]}]}))}><Plus size={14}/>إضافة نطاق آخر</button>
            </div>
            <p className="text-xs text-slate-500">يمكنك الجمع بين المسار أو مواد متعددة وأنواع محتوى مختلفة دون نسخ المحتوى.</p>
            {pkgForm.scopes.map((scope,index)=>(
              <section key={scope.id} data-testid="package-scope-row" className="space-y-3 rounded-xl border p-3">
                <div className="flex justify-between items-center gap-2">
                  <strong className="text-xs">النطاق {index+1}</strong>
                  {pkgForm.scopes.length>1 && <button type="button" aria-label={`حذف النطاق ${index+1}`} disabled={pending.includes('package')} className="text-xs font-bold text-rose-700" onClick={()=>setPkgForm(current=>({...current,scopes:current.scopes.filter(item=>item.id!==scope.id)}))}>حذف النطاق</button>}
                </div>
                <label className="block text-xs font-bold">نطاق الباقة
                  <select value={scope.subjectId} onChange={e=>updateScope(scope.id,item=>({...item,subjectId:e.target.value}))} className="mt-1 w-full rounded-xl border p-2.5 text-xs font-bold bg-white">
                    <option value="">المسار الحالي كاملًا</option>
                    {localizedSubjects.map(subject=><option key={subject.id} value={subject.id}>{subject.name}</option>)}
                  </select>
                </label>
                <fieldset className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <legend className="px-1 text-xs font-black text-slate-700">ماذا تفتح الباقة داخل النطاق؟</legend>
                  {(Object.entries(packageContentLabels) as [CommerceContentType,string][]).map(([kind,label])=>(
                    <label key={kind} className="flex items-center gap-2 text-xs font-bold text-slate-700">
                      <input type="checkbox" checked={scope.contentTypes.includes(kind)} onChange={event=>updateScope(scope.id,item=>({...item,contentTypes:kind==='all'?(event.target.checked?['all']:[]):event.target.checked?[...item.contentTypes.filter(value=>value!=='all'),kind]:item.contentTypes.filter(value=>value!==kind)}))}/>
                      {label}
                    </label>
                  ))}
                </fieldset>
              </section>
            ))}
          </div>
          <label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={pkgForm.isVisible} onChange={e=>setPkgForm(current=>({...current,isVisible:e.target.checked}))}/>{pkgForm.mode==='edit'?'إظهار الباقة للبيع':'إظهار الباقة للبيع بعد الإنشاء'}</label>
        </div>

        {error&&<p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-bold text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2 border-t pt-4">
          <button
            type="button"
            disabled={pending.includes('package')}
            onClick={() => onClose()}
            className="rounded-xl border px-4 py-2 text-xs font-black text-slate-600 hover:bg-slate-50"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={pending.includes('package')}
            onClick={() => void onSave()}
            className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending.includes('package') ? 'جاري الحفظ...' : pkgForm.mode==='edit' ? 'حفظ تعديلات الباقة' : pkgForm.isVisible ? 'إنشاء وتفعيل الباقة' : 'إنشاء باقة مخفية'}
          </button>
        </div>
      </div>
    </div>
  );
}
