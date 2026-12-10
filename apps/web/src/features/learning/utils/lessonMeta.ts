// Lesson metadata labels for the course syllabus.
//
// Root cause of #426: formatDurationSeconds() returned the literal string
// "درس مرئي" whenever a lesson had no duration, so text lessons, files and
// live sessions were all labeled "درس مرئي" in front of the student. The
// label must come from the lesson type when no duration is recorded.

export const LESSON_TYPE_LABELS: Record<string, string> = {
  video: 'درس مرئي',
  text: 'درس نصي',
  file: 'ملف',
  quiz: 'اختبار',
  assignment: 'واجب',
  live_youtube: 'بث مباشر',
  zoom: 'حصة مباشرة (Zoom)',
  google_meet: 'حصة مباشرة (Google Meet)',
};

export interface LessonMetaInput {
  type: string;
  durationSeconds?: number;
  durationLabel?: string;
}

export function formatDurationSeconds(seconds: number): string {
  if (!seconds || seconds <= 0) return '';
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} دقيقة`;
  const hours = Math.floor(mins / 60);
  const remainingMins = mins % 60;
  return remainingMins > 0 ? `${hours} ساعة و ${remainingMins} د` : `${hours} ساعة`;
}

// Display label for a lesson row: an explicit label wins, then a real
// duration, then the lesson-type label. Never a wrong "درس مرئي" again.
export function lessonMetaLabel(lesson: LessonMetaInput): string {
  if (lesson.durationLabel && lesson.durationLabel.trim()) {
    return lesson.durationLabel;
  }
  const duration = formatDurationSeconds(lesson.durationSeconds || 0);
  if (duration) {
    return duration;
  }
  return LESSON_TYPE_LABELS[lesson.type] ?? 'درس';
}
