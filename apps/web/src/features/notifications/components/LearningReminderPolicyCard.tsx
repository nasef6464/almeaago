import { CalendarClock } from 'lucide-react';
import { minutesToTime, timeToMinutes, validateReminder } from '../api/learningReminderPolicy';
import { useLearningReminderPolicy } from './useLearningReminderPolicy';

const DAYS = ['الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الأحد'];
const ZONES = [
  ['Asia/Riyadh', 'الرياض'], ['Asia/Dubai', 'دبي'], ['Africa/Cairo', 'القاهرة'],
  ['Asia/Amman', 'عمّان'], ['Asia/Kuwait', 'الكويت'], ['Europe/London', 'لندن'], ['UTC', 'التوقيت العالمي'],
];
const inputStyle = 'w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60';
const buttonStyle = 'rounded-xl border border-indigo-200 px-4 py-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-50';

function formatOccurrence(date: string, timezone: string): string {
  try {
    return new Date(date).toLocaleString('ar-SA', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return date;
  }
}

export function LearningReminderPolicyCard() {
  const { saved, draft, busy, message, error, occurrences, read, change, submit } = useLearningReminderPolicy();
  const invalid = draft ? validateReminder(draft) : '';
  const hasSaved = saved !== null && draft !== null;
  return (
    <section aria-labelledby="learning-reminder-heading" className="bg-white rounded-3xl border border-slate-200/80 p-5 sm:p-6 space-y-4 md:col-span-2">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 shrink-0 rounded-2xl bg-indigo-50 text-indigo-700 flex items-center justify-center"><CalendarClock size={20} aria-hidden="true" /></div>
        <div className="min-w-0">
          <h3 id="learning-reminder-heading" className="text-base font-black text-slate-900">تذكيرات التعلم</h3>
          <p className="text-sm text-slate-600">حدد الأيام والوقت المفضل، دون ربطها بتفضيلات ولي الأمر.</p>
        </div>
      </div>
      <p className="rounded-xl bg-amber-50 border border-amber-200 text-amber-900 p-3 text-sm">الإرسال غير مفعل حاليًا. يمكنك حفظ تفضيلاتك ومعاينة المواعيد فقط، ولن تُرسل أي رسالة أو يُنشأ جدول إرسال.</p>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
      {busy === 'read' && <p role="status" className="text-sm text-slate-600">جاري تحميل الإعدادات…</p>}
      {!hasSaved && busy !== 'read' && <button type="button" onClick={() => void read()} className={buttonStyle}>إعادة تحميل الإعدادات</button>}
      {hasSaved && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold">الموافقة المحفوظة: {saved.enabled ? 'مفعلة' : 'معطلة'}</p>
            {saved.enabled && <button type="button" onClick={() => void submit('disable')} disabled={!!busy} className="rounded-xl border border-rose-200 text-rose-800 px-4 py-3 text-sm font-bold focus-visible:outline-2 focus-visible:outline-rose-600 disabled:opacity-50">إلغاء الموافقة الآن</button>}
          </div>
          <fieldset disabled={!!busy} className="space-y-4 min-w-0">
            <legend className="sr-only">إعدادات التذكيرات</legend>
            <label className="flex items-start gap-3 text-sm font-bold text-slate-800">
              <input type="checkbox" checked={draft.enabled} onChange={event => change({ enabled: event.target.checked })} className="mt-1 h-5 w-5 shrink-0 accent-indigo-600" />
              أوافق على تذكيرات التعلم وفق هذه الإعدادات عند إتاحة الإرسال
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="text-sm font-bold space-y-1">المنطقة الزمنية
                <select className={inputStyle} value={draft.timezone} onChange={event => change({ timezone: event.target.value })}>
                  {!ZONES.some(([zone]) => zone === draft.timezone) && <option value={draft.timezone}>{draft.timezone}</option>}
                  {ZONES.map(([zone, name]) => <option key={zone} value={zone}>{name}</option>)}
                </select>
              </label>
              <label className="text-sm font-bold space-y-1">الحد الأسبوعي
                <select className={inputStyle} value={draft.maxPerWeek} onChange={event => change({ maxPerWeek: Number(event.target.value) })}>
                  {[1, 2, 3].map(value => <option key={value} value={value}>{value}</option>)}
                </select>
              </label>
            </div>
            <fieldset className="min-w-0">
              <legend className="text-sm font-bold mb-2">الأيام المفضلة (بحد أقصى ثلاثة)</legend>
              <div className="flex flex-wrap gap-2">
                {DAYS.map((name, index) => {
                  const day = index + 1;
                  return <label key={day} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm">
                    <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={draft.days.includes(day)}
                      disabled={!draft.days.includes(day) && draft.days.length >= 3}
                      onChange={event => change({ days: event.target.checked ? [...draft.days, day] : draft.days.filter(value => value !== day) })} />{name}
                  </label>;
                })}
              </div>
            </fieldset>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {([
                ['minuteOfDay', 'الوقت المفضل'],
                ['quietStartMinute', 'بداية ساعات الهدوء'],
                ['quietEndMinute', 'نهاية ساعات الهدوء'],
              ] as const).map(([field, label]) => <label key={field} className="text-sm font-bold space-y-1">{label}
                <input type="time" dir="ltr" className={inputStyle} value={minutesToTime(draft[field])}
                  onChange={event => change({ [field]: timeToMinutes(event.target.value) })} />
              </label>)}
            </div>
          </fieldset>
          {invalid && <p className="text-sm text-rose-800" role="status">{invalid}</p>}
          <div className="flex flex-col sm:flex-row gap-3">
            <button type="button" disabled={!!busy || !!invalid} onClick={() => void submit('save')} className={buttonStyle + ' bg-indigo-600 text-white'}>حفظ إعدادات التذكيرات</button>
            <button type="button" disabled={!!busy || !!invalid} onClick={() => void submit('preview')} className={buttonStyle + ' bg-indigo-50 text-indigo-800'}>معاينة المواعيد</button>
          </div>
          {busy === 'save' && <p role="status">جاري حفظ إعدادات التذكيرات…</p>}
          {busy === 'preview' && <p role="status">جاري حساب المواعيد…</p>}
          {occurrences && <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 space-y-1" role="status">
            <p className="font-bold text-sm">معاينة افتراضية للمواعيد في {draft.timezone}، دون إرسال أو حفظ.</p>
            {occurrences.length === 0 ? <p className="text-sm">لا توجد مواعيد متاحة خلال الفترة.</p> :
              <ul className="list-disc ps-5 text-sm">{occurrences.map(date => <li key={date}>{formatOccurrence(date, draft.timezone)}</li>)}</ul>}
          </div>}
        </>
      )}
    </section>
  );
}
