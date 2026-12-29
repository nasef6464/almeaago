import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/state/AuthProvider';
import { reminderPolicyClient, ReminderApiError } from '../api/learning-reminder-client';
import { reminderSettings, validateReminder, type ReminderPolicy, type ReminderSettings } from '../api/learningReminderPolicy';

export function useLearningReminderPolicy() {
  const { getCsrfToken } = useAuth();
  const [saved, setSaved] = useState<ReminderPolicy | null>(null);
  const [draft, setDraft] = useState<ReminderSettings | null>(null);
  const [busy, setBusy] = useState<'read' | 'save' | 'preview' | null>('read');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [occurrences, setOccurrences] = useState<string[] | null>(null);
  const request = useRef<AbortController | null>(null);

  const install = useCallback((policy: ReminderPolicy) => {
    setSaved(policy);
    setDraft(reminderSettings(policy));
    setOccurrences(null);
  }, []);

  const read = useCallback(async (conflict = false) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy('read');
    setError('');
    setMessage('');
    setOccurrences(null);
    try {
      const policy = await reminderPolicyClient.read(controller.signal);
      if (controller.signal.aborted) return;
      install(policy);
      if (conflict) setMessage('تغيّرت الإعدادات في جلسة أخرى. أعدنا تحميل الإعدادات الحالية، راجعها قبل الحفظ.');
    } catch {
      if (controller.signal.aborted) return;
      setSaved(null);
      setDraft(null);
      setError('تعذر تحميل إعدادات التذكيرات. أعد المحاولة قبل إجراء أي تعديل.');
    } finally {
      if (request.current === controller) { request.current = null; setBusy(null); }
    }
  }, [install]);

  useEffect(() => {
    // Defer synchronous state transitions until after the first render.
    const timer = setTimeout(() => void read(), 0);
    return () => {
      clearTimeout(timer);
      request.current?.abort();
    };
  }, [read]);

  function change(patch: Partial<ReminderSettings>) {
    setDraft(current => current ? { ...current, ...patch } : current);
    setOccurrences(null);
    setMessage('');
    setError('');
  }

  async function submit(mode: 'save' | 'disable' | 'preview') {
    if (!saved || !draft || busy || request.current) return;
    const settings = mode === 'disable' ? { ...reminderSettings(saved), enabled: false } :
      mode === 'preview' ? { ...draft, enabled: true } : draft;
    const validation = validateReminder(settings);
    if (validation) { setError(validation); return; }
    const controller = new AbortController();
    request.current = controller;
    setBusy(mode === 'preview' ? 'preview' : 'save');
    setMessage('');
    setError('');
    setOccurrences(null);
    try {
      const csrf = await getCsrfToken();
      if (controller.signal.aborted) return;
      if (mode === 'preview') {
        const dates = await reminderPolicyClient.preview(settings, csrf, controller.signal);
        if (!controller.signal.aborted) setOccurrences(dates);
      } else {
        const policy = await reminderPolicyClient.save(settings, saved.revision, csrf, controller.signal);
        if (controller.signal.aborted) return;
        if (policy.enabled !== settings.enabled || policy.revision <= saved.revision) {
          throw new Error('Unconfirmed reminder policy change');
        }
        install(policy);
        setMessage(policy.enabled ? 'تم حفظ موافقتك وإعدادات التذكيرات. الإرسال غير مفعل.' : 'تم حفظ الإعدادات والتذكيرات معطلة.');
      }
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof ReminderApiError && failure.status === 409) {
        await read(true);
        return;
      }
      setError(mode === 'preview' ? 'تعذرت معاينة المواعيد. حاول مرة أخرى.' :
        'لم نتمكن من تأكيد الحفظ. أعد تحميل الإعدادات قبل إعادة المحاولة.');
      if (mode !== 'preview') {
        setSaved(null);
        setDraft(null);
      }
    } finally {
      if (request.current === controller) { request.current = null; setBusy(null); }
    }
  }

  return { saved, draft, busy, message, error, occurrences, read, change, submit };
}
