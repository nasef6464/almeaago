import { pathCardVisible } from '../../../../../shared/pathCardVisibility';
import { useTaxonomyAdmin } from '../TaxonomyAdminContext';
import type { TaxonomyPathSettingKey } from '../taxonomyStatusActionExecutor';

export function PathSettingsTab() {
  const { selectedPath, togglePathSetting, busy, pending } = useTaxonomyAdmin();
  if (!selectedPath) return null;

  const controls: Array<{key:TaxonomyPathSettingKey;label:string;description:string;visible:boolean}> = [
    {key:'showInHome',label:'إظهار في الصفحة الرئيسية',description:'إظهار المسار في قوائم الصفحة الرئيسية.',visible:selectedPath.showInHome !== false},
    {key:'showInNavbar',label:'إظهار في القائمة العلوية',description:'يظهر المسار في شريط التنقل العلوي للزوار والطلاب.',visible:selectedPath.showInNavbar !== false},
    {key:'showSubjectCards',label:'إظهار بطاقات المواد',description:'عرض شبكة بطاقات المواد الملونة داخل صفحة المسار.',visible:pathCardVisible(selectedPath,'showSubjectCards')},
    {key:'showMockExamCard',label:'إظهار بطاقة الاختبارات المحاكية',description:'عرض بطاقة دخول المحاكيات في صفحة المسار.',visible:pathCardVisible(selectedPath,'showMockExamCard')},
    {key:'showPackageCard',label:'إظهار بطاقة العروض والباقات',description:'عرض بطاقة العروض المخصصة لفتح محتوى المسار.',visible:pathCardVisible(selectedPath,'showPackageCard')},
  ];
  const locked = busy || Boolean(pending);

  return (
    <div className="space-y-4">
      <div className="rounded-3xl border bg-white p-6 shadow-xs space-y-6">
        <div>
          <h3 className="text-lg font-black text-slate-900">إعدادات الظهور في المنصة وتجربة الطالب</h3>
          <p className="text-xs text-slate-500 font-bold mt-1">
            تتحكم هذه الخيارات في عرض المسار وبطاقاته، ولا تلغي حقوق الوصول أو الاشتراك والشراء.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {controls.map(control => (
            <div key={control.key} className="flex items-center justify-between gap-3 rounded-2xl border border-gray-100 bg-slate-50/50 p-4">
              <div className="min-w-0">
                <strong className="text-sm font-black text-slate-900 block">{control.label}</strong>
                <span className="text-xs text-slate-500">{control.description}</span>
              </div>
              <button type="button" role="switch" aria-label={control.label} aria-checked={control.visible}
                disabled={locked}
                onClick={() => void togglePathSetting(control.key, control.visible)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 ${control.visible?'bg-indigo-600':'bg-gray-300'}`}>
                <span aria-hidden="true" className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition ${control.visible?'-translate-x-5':'-translate-x-0'}`}/>
              </button>
            </div>
          ))}
        </div>
        {pending.startsWith('toggle-'+selectedPath.id+'-') ? <p role="status" className="text-xs font-bold text-slate-600">جارٍ حفظ إعداد العرض…</p> : null}
      </div>
    </div>
  );
}
