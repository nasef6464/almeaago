// Keep this authoring check aligned with the server and the existing player:
// Vimeo and Drive are iframes that never emit interactive timeline events.
function iframeSource(link: string): boolean {
  try {
    const host = new URL(link.trim().replace(/^['"]|['"]$/g, '')).hostname.toLowerCase();
    return host.includes('vimeo.com') || host === 'drive.google.com';
  } catch {
    return false;
  }
}

export function interactiveVideoQuestionsChanged(before: string, after: readonly unknown[]): boolean {
  let previous: unknown = [];
  try {
    const document = JSON.parse(before);
    previous = document?.interactiveQuestions ?? [];
  } catch {
    // An ordinary video description isn't a checkpoint collection.
  }
  return JSON.stringify(previous) !== JSON.stringify(after);
}

export function interactiveVideoError(
  questions: readonly unknown[],
  videoUrl: string,
  durationSeconds: number,
): string {
  if (!questions.length) return '';
  if (questions.length > 100) return 'الحد الأقصى للأسئلة التفاعلية هو 100 سؤال في الدرس.';
  if (iframeSource(videoUrl)) return 'مصدر الفيديو الحالي لا يدعم الأسئلة التفاعلية. استخدم YouTube أو فيديو مباشر أو ملفًا مرفوعًا.';
  const ids = new Set<string>();
  for (const [index, raw] of questions.entries()) {
    const label = `السؤال التفاعلي ${index + 1}:`;
    if (!raw || typeof raw !== 'object') return `${label} البيانات غير صحيحة.`;
    const q = raw as Record<string, unknown>;
    if (typeof q.id !== 'string' || !q.id.trim() || q.id !== q.id.trim() || ids.has(q.id)) return `${label} المعرف مفقود أو مكرر.`;
    ids.add(q.id);
    if (typeof q.timestamp !== 'number' || !Number.isInteger(q.timestamp) || q.timestamp < 0 || q.timestamp > 86400 ||
      (durationSeconds > 0 && q.timestamp >= durationSeconds)) return `${label} حدد توقيتًا صحيحًا قبل نهاية الفيديو.`;
    if (typeof q.mustPass !== 'boolean' || (q.actionOnFail !== 'continue' && q.actionOnFail !== 'rewatch')) return `${label} حدد سلوك الإجابة.`;
    if ((q.actionOnFail === 'rewatch' || q.rewatchTimestamp != null) &&
      (typeof q.rewatchTimestamp !== 'number' || !Number.isInteger(q.rewatchTimestamp) ||
       q.rewatchTimestamp < 0 || q.rewatchTimestamp > q.timestamp)) return `${label} توقيت إعادة المشاهدة يجب ألا يتجاوز توقيت السؤال.`;
    if (typeof q.sourceQuestionId === 'string' && q.sourceQuestionId.trim()) continue; // Canonical content is resolved and checked by the server.
    if (!q.inlineQuestion || typeof q.inlineQuestion !== 'object') return `${label} بيانات السؤال ناقصة.`;
    const inline = q.inlineQuestion as Record<string, unknown>;
    const hasImage = typeof inline.imageUrl === 'string' && Boolean(inline.imageUrl.trim());
    if ((!hasImage && (typeof inline.text !== 'string' || !inline.text.trim())) ||
      !Array.isArray(inline.options) || inline.options.length < 2 ||
      inline.options.some(option => typeof option !== 'string' || (!hasImage && !option.trim())) ||
      typeof inline.correctOptionIndex !== 'number' || !Number.isInteger(inline.correctOptionIndex) ||
      inline.correctOptionIndex < 0 || inline.correctOptionIndex >= inline.options.length) return `${label} أكمل السؤال والخيارات وحدد الإجابة الصحيحة.`;
  }
  return '';
}
