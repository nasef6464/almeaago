import { PackagePlus } from 'lucide-react';
import { pathPackageFormFromProduct, packageContentLabels } from '../../../pathPackageScope';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';
import { useConfirmDialog } from '../../../../../shared/components/ConfirmDialog';

export function PathPackagesTab() {
  const {
    pending,
    setError,
    setIsPackageModalOpen,
    setPkgForm,
    packages,
    subjects,
    selectedPath,
    packageScopeGeneration,
    togglePackageVisibility,
  } = useTaxonomyAdmin();
  const { askConfirm, confirmDialog } = useConfirmDialog();
  if (!selectedPath) return null;

  return (
    <div className="space-y-4">
      {confirmDialog}
      <div className="flex items-center justify-between rounded-2xl bg-white p-4 border shadow-xs">
        <div>
          <h3 className="font-black text-slate-900 text-base">باقات وعروض مسار {selectedPath.name}</h3>
          <p className="text-xs text-slate-400 font-bold mt-0.5">
            الباقات تتيح للطلاب الاشتراك وفتح مساحات التعلم التابعة للمسار.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError('');
            setPkgForm({
              mode:'create',
              code: `${selectedPath.code}-PKG-1`,
              name: `باقة ${selectedPath.name} الشاملة`,
              priceMinor: 9900,
              description: '',
              validityDays: null,
              isVisible: true,
              scopes: [{id:'initial',subjectId:'',contentTypes:['all']}],
            });
            setIsPackageModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white shadow-xs hover:bg-emerald-700 transition"
        >
          <PackagePlus size={15} />
          <span>إنشاء باقة مسار</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
        {packages
          .filter(p => p.productType === 'package')
          .map((pkg) => {
            const editForm=pathPackageFormFromProduct(pkg,selectedPath.id,subjects,'edit');
            return (
            <div data-testid="path-package-admin-card" key={pkg.id} className="rounded-3xl border border-gray-100 bg-white p-5 shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-xs font-black text-emerald-800">
                    {pkg.package?.packageKind === 'membership' ? 'عضوية' : 'باقة تدريبية'}
                  </span>
                  <strong className="text-base font-black text-slate-900">
                    {(pkg.priceMinor / 100).toFixed(2)} {pkg.currency}
                  </strong>
                </div>
                <h4 className="text-base font-black text-slate-900">{pkg.name}</h4>
                <p className="text-xs text-slate-400 mt-1">{pkg.description || 'باقة معتمدة للمسار'}</p>
                <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-bold">
                  <span className="rounded-lg bg-slate-100 px-2 py-1">{pkg.status!=='active'?'عرض متوقف':pkg.isVisible?'ظاهرة للبيع':'مخفية من البيع'}</span>
                  <span className="rounded-lg bg-slate-100 px-2 py-1">{pkg.package?.validityDays?`${pkg.package.validityDays} يومًا`:'مدة غير محددة'}</span>
                  <span className="rounded-lg bg-slate-100 px-2 py-1">الإصدار {pkg.revision}</span>
                </div>
                <ul className="mt-2 space-y-1 text-xs font-bold text-slate-600">
                  {(pkg.package?.items||[]).map((item,i)=>{
                    const scope=item.scopeType==='subject'?subjects.find(s=>s.id===item.subjectId)?.name||'مادة أخرى':item.scopeType==='path'?item.pathId===selectedPath.id?'المسار الحالي':'مسار آخر':item.scopeType==='course'?'دورة محددة':'نطاق عام';
                    return <li key={i} className="rounded-lg bg-slate-50 px-2 py-1">{scope}: {packageContentLabels[item.contentType||'all']||'محتوى محدد'}</li>;
                  })}
                </ul>
              </div>
              <div className="mt-4 pt-3 border-t border-gray-100 text-xs font-bold text-slate-500">
                كود الباقة: <span className="font-mono text-slate-800">{pkg.code}</span>
                {editForm && <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={!!pending} onClick={()=>{setError('');setPkgForm(editForm);setIsPackageModalOpen(true)}} className="rounded-xl border px-3 py-2 text-xs font-black text-indigo-700 disabled:opacity-50">تعديل الباقة</button>
                  <button type="button" disabled={!!pending} onClick={()=>{const copy=pathPackageFormFromProduct(pkg,selectedPath.id,subjects,'copy');if(copy){setError('');setPkgForm(copy);setIsPackageModalOpen(true)}}} className="rounded-xl border px-3 py-2 text-xs font-black text-emerald-700 disabled:opacity-50">إنشاء نسخة جديدة</button>
                </div>}
                <button type="button" disabled={!!pending} onClick={() => {
                  const items=pkg.package?.items||[];
                  const shared=items.length>1||items.some(item=>item.scopeType==='all'||item.scopeType==='content_type');
                  void (async () => {
                    const generationBeforeConfirm = packageScopeGeneration();
                    if (shared && !(await askConfirm({ title: 'تغيير ظهور الباقة', description: 'سيتم تغيير ظهور الباقة في جميع النطاقات المرتبطة بها، مع بقاء وصول المشتركين. هل تريد المتابعة؟', confirmLabel: 'متابعة', variant: 'primary' }))) return;
                    void togglePackageVisibility(pkg, generationBeforeConfirm);
                  })();
                }}
                  className="mt-3 block rounded-xl border px-3 py-2 text-xs font-black text-indigo-700 disabled:opacity-50">
                  {pkg.isVisible ? 'إخفاء الباقة' : 'إظهار الباقة'}
                </button>
              </div>
            </div>
          );})}
      </div>
    </div>
  );
}
