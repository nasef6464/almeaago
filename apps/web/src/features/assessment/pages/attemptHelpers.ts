import { attemptClient, AttemptHttpError, type Attempt } from '../api/attempt-client';
import { localizedApiMessage } from '../../../shared/api/http';

export function displayAttemptError(message: string): string {
  const messages: Record<string, string> = {
    Forbidden: 'لا تملك صلاحية الوصول إلى هذا الاختبار.',
    'Authentication required': 'سجّل الدخول للمتابعة.',
    'Invalid CSRF token': 'انتهت جلسة الحماية؛ حدّث الصفحة وحاول مرة أخرى.',
    'Attempt expired': 'انتهى وقت الاختبار، وسيتم تسليم الإجابات المحفوظة.',
    'Attempt already submitted': 'تم تسليم هذا الاختبار من قبل.',
    'Attempt not found': 'الاختبار أو المحاولة غير متاحة حاليًا؛ قد يكون الاختبار مخفيًا أو أُزيل أو لم يعد منشورًا.',
    'Attempt conflicts with assessment state': 'تعذر تنفيذ العملية في حالة الاختبار الحالية.',
    'Failed to fetch': 'تعذر الاتصال بالخادم. تحقق من اتصالك وحاول مرة أخرى.',
  };
  return messages[message] || localizedApiMessage(undefined, message, 'تعذر تنفيذ العملية. يرجى المحاولة مرة أخرى.');
}

export const attemptStorageKey = (prefix: string, id: string): string => {
  const storageKey = `${prefix}:${id}`;
  let value = sessionStorage.getItem(storageKey);
  if (!value) {
    value = crypto.randomUUID();
    sessionStorage.setItem(storageKey, value);
  }
  return value;
};

export function resolveQuestionImageUrl(imageUrl?: string | null, text?: string | null): string | null {
  if (imageUrl) return imageUrl;
  const txt = text?.trim() || '';
  if (/^image:/i.test(txt)) return txt.replace(/^image:/i, '').trim();
  if (/^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg)(\?.*)?$/i.test(txt)) return txt;
  const imgMatch = txt.match(/<img\s+[^>]*src=["']([^"']+)["']/i);
  if (imgMatch) return imgMatch[1];
  const mdMatch = txt.match(/!\[.*?\]\((https?:\/\/[^\s)]+)\)/i);
  if (mdMatch) return mdMatch[1];
  return null;
}

export function isTahsiliAttemptQuestion(title?: string | null, questionId?: string | null): boolean {
  return Boolean(
    title?.includes('تحصيلي') ||
      title?.includes('فيزياء') ||
      title?.includes('كيمياء') ||
      title?.includes('أحياء') ||
      title?.includes('رياضيات') ||
      questionId?.toLowerCase().includes('tah') ||
      questionId?.toLowerCase().includes('phys') ||
      questionId?.toLowerCase().includes('chem') ||
      questionId?.toLowerCase().includes('bio'),
  );
}


// Reconcile a conflict from another tab using the authoritative locked answer.
export async function recoverLockedPracticeAttempt(attempt: Attempt, questionId: string, cause: unknown): Promise<Attempt | null> {
  if (attempt.practiceFeedbackMode !== 'after_answer' || !(cause instanceof AttemptHttpError) || cause.status !== 409) return null;
  const current = await attemptClient.get(attempt.id).catch(() => null);
  return current?.attempt.answers.some(answer => answer.questionId === questionId && answer.answerLocked)
    ? current.attempt
    : null;
}
