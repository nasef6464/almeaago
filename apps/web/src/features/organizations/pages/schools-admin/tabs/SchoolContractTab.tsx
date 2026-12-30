import { useEffect,useState } from 'react';
import { contentClient } from '../../../../content/api/content-client';
import type { TaxonomyPath } from '../../../../content/api/content-types';
import { isLicensedSchoolPath } from '../../../utils/schoolLicensePaths';
import { AlertCircle, Building2, Check, CheckCircle2, Sparkles } from 'lucide-react';
import { ALL_CONTRACT_MODULES, PACKAGE_TIERS } from '../../../utils/schoolContractModules';
import { useSchoolsAdmin } from '../SchoolsAdminContext';
import { ALL_CONTRACT_PATHS } from '../schoolsAdminUtils';

export function SchoolContractTab() {
  const { contractData, contractModules, contractStatus, setContractStatus, contractValidFrom, setContractValidFrom, contractValidUntil, setContractValidUntil, contractAllowedPaths, contractLogoUrl, setContractLogoUrl, contractMaxSeats, setContractMaxSeats, contractMaxClasses, setContractMaxClasses, contractTier, setContractTier, contractSaving, contractNotice, contractError, contractLoadFailed, contractKnown, workspaceLoading, selectedSchool, loadSchoolWorkspace, handleSelectPackageTier, handleToggleModule, handleTogglePath, handleSaveContract } = useSchoolsAdmin();

  const [actualPaths,setActualPaths]=useState<TaxonomyPath[]>([]);
  const [pathsUnavailable,setPathsUnavailable]=useState(false);
  useEffect(()=>{
    const abort=new AbortController();
    void contentClient.taxonomyCore(abort.signal).then(result=>{if(!abort.signal.aborted)setActualPaths(result.paths);}).catch(()=>{if(!abort.signal.aborted)setPathsUnavailable(true);});
    return()=>abort.abort();
  },[]);
  const pathChoices=[...ALL_CONTRACT_PATHS,...actualPaths.filter(path=>!ALL_CONTRACT_PATHS.some(legacy=>isLicensedSchoolPath(path,[legacy.id]))||contractAllowedPaths.includes(path.id)).map(path=>({id:path.id,name:path.name,badge:'مسار من المنصة'}))];
  for(const id of contractAllowedPaths)if(!pathChoices.some(path=>path.id===id))pathChoices.push({id,name:'مسار محفوظ غير متاح حالياً',badge:'راجع المسار'});
  const disabled=contractSaving||contractLoadFailed||workspaceLoading||!contractKnown;
  const statusLabels={active:'نشط',inactive:'معلق',expired:'منتهي'} as const;
  const savedMetadata=contractData?.metadata;
  const sameMembers=(a:string[],b:string[])=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
  const dirty=Boolean(contractData&&(
    contractStatus!==contractData.status||
    !sameMembers(contractModules,contractData.modules)||
    !sameMembers(contractAllowedPaths,savedMetadata?.allowedPaths||['qudurat_general','tahsili_science'])||
    contractMaxSeats!==(savedMetadata?.maxSeats??500)||contractMaxClasses!==(savedMetadata?.maxClasses??15)||
    contractTier!==(savedMetadata?.packageTier||'tier_excellence')||contractLogoUrl.trim()!==(savedMetadata?.logoUrl||'')||
    contractValidFrom!==(contractData.validFrom?.split('T')[0]||'')||
    contractValidUntil!==(contractData.validUntil?.split('T')[0]||'')
  ));
  return (
    <div className="space-y-6">
      {/* Header & Save Action Bar */}
      <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-gray-100 pb-5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-black text-gray-900">إدارة العقود والباقات المرنة والشعار المميز</h2>
              <span className="rounded-full bg-indigo-50 px-3 py-0.5 text-xs font-black text-indigo-700 border border-indigo-100">
                {contractData ? `النسخة التعاقدية #${contractData.revision}` : 'لا توجد نسخة مؤكدة'}
              </span>
              <span
                className={`rounded-full px-3 py-0.5 text-xs font-black border ${contractData?.status === 'active'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                  }`}
              >
                {contractLoadFailed ? 'حالة العقد غير متاحة' : contractData ? `حالة العقد المحفوظة: ${statusLabels[contractData.status]}` : 'عقد جديد غير محفوظ'}
              </span>
            </div>
            <p className="text-xs font-bold text-gray-500 mt-1">
              إعدادات العقد والوحدات المفعلة: تحديد قوالب الباقات المعتمدة، ترخيص المسارات التعليمية، تفعيل موديولات المنصة الـ 11، وضبط الشعار والهوية المدرسية.
            </p>
          </div>

          <button
            type="button"
            onClick={handleSaveContract}
            disabled={disabled}
            className="flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-black text-white shadow-lg shadow-indigo-600/20 hover:bg-indigo-700 disabled:opacity-50 transition-all cursor-pointer"
          >
            <Sparkles size={18} />
            <span>{contractSaving ? 'جاري الحفظ والاعتماد...' : 'حفظ واعتماد بنود العقد'}</span>
          </button>
        </div>

        {dirty && <p role="status" className="mt-3 text-xs font-bold text-amber-700">تغييرات غير محفوظة</p>}
        {!contractLoadFailed&&<p className="mt-2 text-xs text-gray-600">القيم والوحدات أدناه مسودة؛ لا يبدأ العمل بالتغيير قبل تأكيد الحفظ.</p>}
        {contractNotice && !dirty && (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-black text-emerald-800 flex items-center gap-2">
            <CheckCircle2 size={16} />
            <span>{contractNotice}</span>
          </div>
        )}
        {contractError && (
          <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-black text-rose-800 flex items-center gap-2">
            <AlertCircle size={16} />
            <span>{contractError}</span>{contractLoadFailed&&selectedSchool&&<button type="button" className="underline" onClick={()=>void loadSchoolWorkspace(selectedSchool)}>إعادة تحميل العقد</button>}
          </div>
        )}
      </div>

      <fieldset disabled={disabled} className="min-w-0 space-y-6">
      <legend className="sr-only">بنود مسودة العقد</legend>
      {/* 1. Package Tier Selection Cards */}
      <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
        <div>
          <h3 className="text-base font-black text-gray-900">1. قوالب الباقات التعاقدية المسبقة (Package Tiers)</h3>
          <p className="text-xs text-gray-500 font-bold">اختر قالباً تعاقدياً لملء الوحدات والمسارات والمقاعد الموصى بها، أو اختر التخصيص الحر.</p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {PACKAGE_TIERS.map((tier) => {
            const isSelected = contractTier === tier.id;
            return (
              <button type="button" aria-pressed={isSelected}
                key={tier.id}
                onClick={() => handleSelectPackageTier(tier.id)}
                className={`cursor-pointer rounded-2xl border-2 p-4 transition-all relative ${isSelected
                    ? 'border-indigo-600 bg-indigo-50/40 shadow-md ring-2 ring-indigo-600/10'
                    : 'border-gray-200 bg-white hover:border-gray-300 hover:shadow-xs'
                  }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-gray-500">{tier.badge}</span>
                  {isSelected && (
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white">
                      <Check size={12} />
                    </span>
                  )}
                </div>
                <h4 className="mt-2 text-sm font-black text-gray-900">{tier.name}</h4>
                <p className="mt-1 text-[11px] leading-5 text-gray-500 font-bold">{tier.description}</p>
                {tier.id !== 'custom' && (
                  <div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-between text-[10px] font-black text-gray-600">
                    <span>{tier.modules.length} موديولات</span>
                    <span>{tier.maxSeats} مقعد</span>
                    <span>{tier.maxClasses} فصل</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Licensed Paths & School Capacity */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Allowed Learning Paths */}
        <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
          <h3 className="text-base font-black text-gray-900">2. المسارات التعليمية المرخصة للمدرسة (`allowedPaths`)</h3>
          <p className="text-xs text-gray-500 font-bold">حدد المسارات ضمن العقد. المسارات الجديدة تظهر من تصنيف المنصة، وتظل الرموز القديمة للاتفاقات السابقة محفوظة.</p>

          <div className="space-y-2.5">
            {pathsUnavailable&&<p role="alert" className="text-xs text-rose-700">تعذّر تحميل المسارات الجديدة. أعد فتح التبويب للتحميل.</p>}
            {pathChoices.map((path) => {
              const isAllowed = contractAllowedPaths.includes(path.id);
              return (
                <label
                  key={path.id}
                  className={`flex cursor-pointer items-center justify-between rounded-2xl border p-3.5 transition-all ${isAllowed
                      ? 'border-indigo-300 bg-indigo-50/50 text-indigo-950 font-black'
                      : 'border-gray-200 bg-gray-50/50 text-gray-600 hover:bg-gray-100/50'
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={isAllowed}
                      onChange={() => handleTogglePath(path.id)}
                      className="h-4 w-4 rounded-sm border-gray-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <span className="text-xs font-black">{path.name}</span>
                    </div>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-black border border-gray-200 shadow-2xs">
                    {path.badge}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Capacity & Dates */}
        <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
          <h3 className="text-base font-black text-gray-900">3. سعة التراخيص وفترة السريان</h3>
          <p className="text-xs text-gray-500 font-bold">ضبط الحد الأقصى للمقاعد والفصول وتواريخ سريان العقد.</p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-black text-gray-700">سعة مقاعد الطلاب (Max Seats)</label>
              <input
                type="number"
                min="1"
                value={contractMaxSeats}
                onChange={(e) => {
                  setContractTier('custom');
                  setContractMaxSeats(Number(e.target.value) || 0);
                }}
                className="mt-1 w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-gray-700">الحد الأقصى للفصول (Max Classes)</label>
              <input
                type="number"
                min="1"
                value={contractMaxClasses}
                onChange={(e) => {
                  setContractTier('custom');
                  setContractMaxClasses(Number(e.target.value) || 0);
                }}
                className="mt-1 w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-gray-700">تاريخ بدء السريان</label>
              <input
                type="date"
                value={contractValidFrom}
                onChange={(e) => setContractValidFrom(e.target.value)}
                className="mt-1 w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-gray-700">تاريخ انتهاء السريان</label>
              <input
                type="date"
                value={contractValidUntil}
                onChange={(e) => setContractValidUntil(e.target.value)}
                className="mt-1 w-full rounded-xl border border-gray-200 p-2.5 text-xs font-bold focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-2">
            <label className="block text-xs font-black text-gray-700 mb-1">حالة العقد التعاقدي</label>
            <div className="flex gap-2">
              {(['active', 'inactive', 'expired'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  aria-pressed={contractStatus===st}
                  onClick={() => setContractStatus(st)}
                  className={`rounded-xl px-4 py-2 text-xs font-black border transition-all ${contractStatus === st
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                    }`}
                >
                  {st === 'active' ? 'نشط (Active)' : st === 'inactive' ? 'معلق (Inactive)' : 'منتهي (Expired)'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 3. School Logo & Branding Customization */}
      <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
        <div>
          <h3 className="text-base font-black text-gray-900">4. هوية وشعار المدرسة (School Branding & White-Label Logo)</h3>
          <p className="text-xs text-gray-500 font-bold">
            شعار وهوية المدرسة التي تظهر في رأس شاشات الطلاب والمعلمين، وعلى الشهادات والتقارير المطبوعة.
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          <div className="md:col-span-2 space-y-3">
            <div>
              <label className="block text-xs font-black text-gray-700">رابط الشعار الرسمي للمدرسة (Logo URL)</label>
              <input
                type="text"
                value={contractLogoUrl}
                onChange={(e) => setContractLogoUrl(e.target.value)}
                placeholder="https://.../school-logo.png"
                className="mt-1 w-full rounded-xl border border-gray-200 p-2.5 font-mono text-xs text-gray-800 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <p className="text-xs text-gray-500">ضع رابط صورة الشعار الرسمي للمدرسة. اترك الحقل فارغاً لإزالة الشعار المخصص.</p>
          </div>

          {/* Logo Live Preview */}
          <div className="rounded-2xl border border-gray-200 bg-gray-50/70 p-4 flex flex-col items-center justify-center text-center">
            <span className="text-[11px] font-black text-gray-500 mb-2">معاينة الشعار الحية</span>
            {contractLogoUrl.trim() ? (
              <div className="flex flex-col items-center gap-2">
                <img
                  src={contractLogoUrl.trim()}
                  alt="School Logo Preview"
                  loading="lazy"
                  className="h-20 w-20 rounded-2xl border border-gray-200 bg-white p-2 object-contain shadow-sm"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 24 24" fill="none" stroke="%2394a3b8" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>';
                  }}
                />
                <span className="text-[10px] font-black text-emerald-700">معاينة المسودة قبل اعتمادها</span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1 text-gray-400 py-3">
                <Building2 size={36} />
                <span className="text-[11px] font-bold">لم يتم تحديد شعار بعد</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. The 11 Modular Entitlements Grid */}
      <div className="rounded-3xl border border-gray-100 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
          <div>
            <h3 className="text-base font-black text-gray-900">5. حزمة الميزات الـ 11 للتحكم بالوحدات المدرسية (11 Modules)</h3>
            <p className="text-xs text-gray-500 font-bold">
              يمكنك تشغيل أو إيقاف أي موديول حسب المتفق عليه في عقد المدرسة.
            </p>
          </div>
          <span className="text-xs font-black text-indigo-700">
            مفعل: {contractModules.length} من {ALL_CONTRACT_MODULES.length}
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {ALL_CONTRACT_MODULES.map((mod) => {
            const isEnabled = contractModules.includes(mod.id);
            return (
              <button type="button" aria-pressed={isEnabled}
                key={mod.id}
                onClick={() => handleToggleModule(mod.id)}
                className={`cursor-pointer rounded-2xl border p-4 transition-all flex flex-col justify-between ${isEnabled
                    ? 'border-emerald-300 bg-emerald-50/40 shadow-xs'
                    : 'border-gray-200 bg-gray-50/30 opacity-75 hover:opacity-100 hover:border-gray-300'
                  }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-gray-900">{mod.title}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-black border ${isEnabled
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-gray-100 text-gray-500 border-gray-200'
                        }`}
                    >
                      {isEnabled ? 'مفعل في المسودة ✓' : 'معطل في المسودة'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-5 text-gray-500 font-bold">{mod.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
      </fieldset>
    </div>
  );
}
