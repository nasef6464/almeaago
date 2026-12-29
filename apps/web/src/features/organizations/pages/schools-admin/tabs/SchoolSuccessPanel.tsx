import { CalendarClock, CheckCircle2, Users } from 'lucide-react';
import { useSchoolsAdmin } from '../SchoolsAdminContext';
import { capacityState, contractHealth, type CapacityState, type ContractHealth } from '../schoolSuccess';

const contractLabels: Record<ContractHealth, string> = {
  unknown: 'حالة العقد غير متاحة',
  missing: 'لا يوجد عقد محفوظ',
  inactive: 'العقد غير نشط',
  upcoming: 'العقد لم يبدأ بعد',
  expired: 'انتهت صلاحية العقد',
  renewal_due: 'ينتهي العقد خلال 30 يومًا',
  active: 'العقد سارٍ',
};

function CapacityCard({ title, capacity }: { title: string; capacity: CapacityState }) {
  return (
    <div className="rounded-xl border border-gray-200 p-3 text-sm">
      <h4 className="font-black text-gray-800">{title}</h4>
      {capacity.state === 'unknown' ? <p className="mt-1 text-gray-600">بيانات السعة غير متاحة</p>
        : capacity.state === 'unconfigured' ? <p className="mt-1 text-gray-600">المشغول: {capacity.occupied} · لا يوجد حد محفوظ</p>
        : <>
          <p className="mt-2 font-black text-gray-900">{capacity.occupied} من {capacity.limit}</p>
          <progress aria-label={title} className="mt-2 w-full accent-indigo-600" max={capacity.limit} value={Math.min(capacity.occupied, capacity.limit)} />
          <p className={capacity.state === 'available' ? 'text-gray-600' : 'font-bold text-amber-800'}>
            {capacity.state === 'full' ? capacity.occupied > capacity.limit ? 'تجاوز السعة المحفوظة' : 'السعة مكتملة' : capacity.state === 'near_limit' ? 'قريبة من الحد' : 'سعة متاحة'} · المتبقي: {capacity.remaining}
          </p>
        </>}
    </div>
  );
}

export function SchoolSuccessPanel() {
  const { selectedSchool, contractData, contractKnown, contractLoadFailed, studentActiveCount,
    classes, classesLoaded, directorsList, directorsLoaded, setActiveTab, openAssignDirectorModal,
    loadSchoolWorkspace, workspaceLoading } = useSchoolsAdmin();
  if (!selectedSchool) return null;
  const confirmedContract = contractKnown && !contractLoadFailed && !workspaceLoading ? contractData : null;
  const health = contractHealth(confirmedContract, contractKnown && !contractLoadFailed && !workspaceLoading, Date.now());
  const dates = new Intl.DateTimeFormat('ar-SA', { calendar: 'gregory', dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' });
  const expiry = confirmedContract?.validUntil ? Date.parse(confirmedContract.validUntil) : null;
  const seats = capacityState(confirmedContract ? studentActiveCount : null, confirmedContract?.metadata?.maxSeats, 100000);
  const classCapacity = capacityState(confirmedContract && classesLoaded ? classes.length : null, confirmedContract?.metadata?.maxClasses, 10000);
  const activeDirector = directorsList.some(d => d.membership.status === 'active');
  const buttonClass = 'min-h-10 rounded-lg border border-indigo-200 px-3 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-500';

  return (
    <section aria-labelledby="school-success-heading" className="rounded-3xl border border-indigo-100 bg-white p-5 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="school-success-heading" className="text-lg font-black text-gray-900">مركز نجاح المدرسة</h2>
          <p className="mt-1 text-xs font-bold text-gray-600">متابعة السريان والسعة والتجهيز من البيانات المحفوظة، وليست تقييمًا للنشاط التعليمي.</p>
        </div>
        <button type="button" className={buttonClass} disabled={workspaceLoading} onClick={() => void loadSchoolWorkspace(selectedSchool)}>تحديث بيانات المدرسة</button>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-gray-200 p-3">
          <h3 className="flex items-center gap-2 text-sm font-black text-gray-800"><CalendarClock size={18} aria-hidden="true" /> متابعة العقد</h3>
          <p className={health === 'active' ? 'mt-2 font-black text-emerald-800' : 'mt-2 font-black text-amber-800'}>{contractLabels[health]}</p>
          {expiry !== null && Number.isFinite(expiry) && <p className="mt-1 text-xs text-gray-600">تاريخ الانتهاء: {dates.format(expiry)} (الرياض)</p>}
          {confirmedContract && expiry === null && <p className="mt-1 text-xs text-gray-600">لا يوجد تاريخ انتهاء محفوظ.</p>}
          {selectedSchool.status !== 'active' && <p className="mt-1 text-xs font-bold text-amber-800">المدرسة غير نشطة؛ حالة العقد لا تعني إتاحة الخدمة.</p>}
          <button type="button" className={buttonClass + ' mt-3'} onClick={() => setActiveTab('contract')}>فتح العقد ومراجعة السريان</button>
        </div>
        <div className="rounded-xl border border-gray-200 p-3">
          <h3 className="flex items-center gap-2 text-sm font-black text-gray-800"><CheckCircle2 size={18} aria-hidden="true" /> خطوات التجهيز</h3>
          <ul className="mt-2 space-y-2 text-xs text-gray-700">
            <li>مدير المدرسة: {directorsLoaded ? activeDirector ? 'تم التفويض' : 'لم يتم تعيين مدير نشط' : 'غير متاح'}</li>
            <li>الفصول النشطة: {classesLoaded ? classes.length : 'غير متاح'}</li>
            <li>عضويات الطلاب النشطة: {studentActiveCount ?? 'غير متاح'}</li>
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            {directorsLoaded && !activeDirector && <button type="button" className={buttonClass} onClick={openAssignDirectorModal}>تفويض مدير المدرسة</button>}
            <button type="button" className={buttonClass} onClick={() => setActiveTab('classes')}>الفصول والطلاب</button>
            <button type="button" className={buttonClass} onClick={() => setActiveTab('relations')}>تسكين الكادر</button>
          </div>
        </div>
      </div>
      <div>
        <h3 className="mb-2 flex items-center gap-2 text-sm font-black text-gray-800"><Users size={18} aria-hidden="true" /> السعة التعاقدية</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <CapacityCard title="مقاعد الطلاب النشطة" capacity={seats} />
          <CapacityCard title="الفصول النشطة ضمن العقد" capacity={classCapacity} />
        </div>
        <p className="mt-2 text-xs text-gray-600">عدد العضويات النشطة لا يمثل عدد المستخدمين الذين سجلوا الدخول. الخادم يتحقق من السعة عند كل إضافة.</p>
      </div>
    </section>
  );
}
