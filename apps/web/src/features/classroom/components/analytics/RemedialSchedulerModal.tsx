import React, { useEffect, useState } from 'react';
import { X, Calendar, Sparkles, Users } from 'lucide-react';
import type { SkillMasteryStat } from '../../api/classroom-types';

export interface RemedialScheduleSubmission {
  title: string;
  skillId: string;
  skillName: string;
  scheduledAt: string;
  durationMinutes: number;
  provider: 'internal' | 'teams' | 'zoom' | 'google_meet';
  meetingUrl: string;
  targetStudentIds: string[];
}

interface RemedialSchedulerModalProps {
  isOpen: boolean;
  onClose: () => void;
  skill: SkillMasteryStat | null;
  onConfirmSchedule: (details: RemedialScheduleSubmission) => Promise<void> | void;
}

function defaultScheduledDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(17, 0, 0, 0);
  return d.toISOString().slice(0, 16);
}

export const RemedialSchedulerModal: React.FC<RemedialSchedulerModalProps> = ({
  isOpen,
  onClose,
  skill,
  onConfirmSchedule,
}) => {
  const [title, setTitle] = useState('حصة دعم وتقوية');
  const [scheduledDate, setScheduledDate] = useState(defaultScheduledDate);
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [provider, setProvider] = useState<'internal' | 'teams' | 'zoom' | 'google_meet'>('internal');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setTitle(skill ? `حصة دعم وتقوية: مهارة ${skill.skillName}` : 'حصة دعم وتقوية');
    setScheduledDate(defaultScheduledDate());
    setDurationMinutes(45);
    setProvider('internal');
    setMeetingUrl('');
    setSubmitting(false);
    setError('');
  }, [isOpen, skill]);

  if (!isOpen || !skill) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await onConfirmSchedule({
        title: title.trim(),
        skillId: skill.skillId,
        skillName: skill.skillName,
        scheduledAt: scheduledDate,
        durationMinutes,
        provider,
        meetingUrl: provider === 'internal' ? '' : meetingUrl.trim(),
        targetStudentIds: skill.targetStudentIds || [],
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر جدولة حصة الدعم');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="محرك جدولة حصص الدعم والتقوية"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      dir="rtl"
    >
      <div className="flex w-full max-w-lg flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
              <Sparkles size={20} />
            </span>
            <div>
              <h3 className="text-lg font-black text-slate-900 dark:text-white">
                محرك جدولة حصص الدعم والتقوية
              </h3>
              <p className="text-xs font-bold text-slate-500">
                ربط مباشر بين ضعف الطلاب في الحصة وجدولة حصة تقوية مستهدفة
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          {error ? (
            <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          ) : null}

          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/30">
            <div className="text-xs font-black text-amber-900 dark:text-amber-200">
              المهارة المستهدفة بالدعم:
            </div>
            <div className="mt-1 font-black text-slate-900 dark:text-white text-sm">
              {skill.skillName} (نسبة الإتقان في الحصة: {skill.accuracy}%)
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
              <Users size={13} />
              <span>
                يُحفظ الجدول في سجل الحصص العلاجية للمدرسة والفصل ويمكن متابعته بعد إعادة التحميل.
              </span>
            </div>
          </div>

          <div>
            <label htmlFor="remedial-title" className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">
              عنوان الحصة:
            </label>
            <input
              id="remedial-title"
              type="text"
              required
              minLength={2}
              maxLength={240}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-bold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="remedial-date" className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">
                تاريخ ووقت الحصة:
              </label>
              <input
                id="remedial-date"
                type="datetime-local"
                required
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-bold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label htmlFor="remedial-duration" className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">
                المدة بالدقائق:
              </label>
              <select
                id="remedial-duration"
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-bold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value={30}>30 دقيقة</option>
                <option value={45}>45 دقيقة</option>
                <option value={60}>60 دقيقة (ساعة كاملة)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">
              منصة البث المباشر:
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'internal', label: 'السبورة الذكية الداخلية' },
                { id: 'teams', label: 'Microsoft Teams' },
                { id: 'zoom', label: 'Zoom' },
                { id: 'google_meet', label: 'Google Meet' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setProvider(item.id as 'internal' | 'teams' | 'zoom' | 'google_meet')}
                  className={`rounded-xl border p-2 text-[11px] font-black transition ${
                    provider === item.id
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {provider !== 'internal' && (
            <div>
              <label htmlFor="remedial-url" className="text-xs font-bold text-slate-600 dark:text-slate-400 block mb-1">
                رابط الاجتماع:
              </label>
              <input
                id="remedial-url"
                type="url"
                dir="ltr"
                value={meetingUrl}
                onChange={(e) => setMeetingUrl(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-bold text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          )}

          <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 text-xs font-black text-white hover:bg-amber-700 shadow-md disabled:opacity-50"
            >
              <Calendar size={15} />
              {submitting ? 'جارٍ الحفظ…' : 'اعتماد وجدولة حصة الدعم فوراً'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
