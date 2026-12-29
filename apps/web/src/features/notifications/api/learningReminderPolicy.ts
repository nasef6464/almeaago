export interface ReminderSettings {
  enabled: boolean;
  timezone: string;
  days: number[];
  minuteOfDay: number;
  quietStartMinute: number;
  quietEndMinute: number;
  maxPerWeek: number;
}

export interface ReminderPolicy extends ReminderSettings {
  revision: number;
}

const validMinute = (minute: number) => Number.isInteger(minute) && minute >= 0 && minute < 1440;

export function minutesToTime(minute: number): string {
  if (!validMinute(minute)) return '';
  return String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
}

export function timeToMinutes(value: string): number {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return -1;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}

export function validateReminder(policy: ReminderSettings): string {
  if (!policy.timezone.trim()) return 'حدد المنطقة الزمنية.';
  if (!Number.isInteger(policy.maxPerWeek) || policy.maxPerWeek < 1 || policy.maxPerWeek > 3) return 'اختر حدًا من تذكير واحد إلى ثلاثة أسبوعيًا.';
  if (policy.days.length < 1 || policy.days.length > policy.maxPerWeek || new Set(policy.days).size !== policy.days.length ||
      policy.days.some(day => !Number.isInteger(day) || day < 1 || day > 7)) {
    return 'اختر أيامًا مختلفة، بما لا يتجاوز الحد الأسبوعي.';
  }
  const { minuteOfDay, quietStartMinute: start, quietEndMinute: end } = policy;
  if (![minuteOfDay, start, end].every(validMinute)) return 'أدخل جميع الأوقات بصيغة صحيحة.';
  if (start === end) return 'يجب أن يختلف وقت بداية الهدوء عن نهايته.';
  const inQuiet = start < end ? minuteOfDay >= start && minuteOfDay < end : minuteOfDay >= start || minuteOfDay < end;
  return inQuiet ? 'اختر موعدًا خارج ساعات الهدوء.' : '';
}

export function reminderSettings(policy: ReminderPolicy): ReminderSettings {
  return { enabled: policy.enabled, timezone: policy.timezone, days: [...policy.days].sort((a,b) => a-b),
    minuteOfDay: policy.minuteOfDay, quietStartMinute: policy.quietStartMinute,
    quietEndMinute: policy.quietEndMinute, maxPerWeek: policy.maxPerWeek };
}
