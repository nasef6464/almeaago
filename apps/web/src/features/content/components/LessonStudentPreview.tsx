import { Clock } from 'lucide-react';
import type { CreateLessonInput, LessonType } from '../api/content-types';
import { lessonTypes } from './lessonEditorConstants';

interface LessonStudentPreviewProps {
  type: LessonType;
  isVisible: boolean;
  isLocked: boolean;
  durationSeconds: number;
  title: string;
  description: string;
  contentText: string;
  videoSource: CreateLessonInput['videoSource'];
  videoUrl: string;
  assetIds: string[];
  liveType: boolean;
  meetingUrl: string;
  meetingAt: string;
  joinInstructions: string;
  skillIds: string[];
  interactiveQuestionsCount: number;
}

export function LessonStudentPreview({
  type,
  isVisible,
  isLocked,
  durationSeconds,
  title,
  description,
  contentText,
  videoSource,
  videoUrl,
  assetIds,
  liveType,
  meetingUrl,
  meetingAt,
  joinInstructions,
  skillIds,
  interactiveQuestionsCount,
}: LessonStudentPreviewProps) {
  return (
    <section
      data-testid="lesson-student-preview"
      className="space-y-4 rounded-3xl border border-indigo-200 bg-indigo-50/40 p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-indigo-100 px-3 py-1 text-xs font-black text-indigo-800">
            {lessonTypes.find((item) => item.value === type)?.label || type}
          </span>
          <span className={`rounded-full px-3 py-1 text-xs font-black ${isVisible ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-200 text-gray-700'}`}>
            {isVisible ? 'ظاهر للطالب' : 'مخفي عن الطالب'}
          </span>
          <span className={`rounded-full px-3 py-1 text-xs font-black ${isLocked ? 'bg-amber-100 text-amber-800' : 'bg-sky-100 text-sky-800'}`}>
            {isLocked ? 'مقفل بالاشتراك' : 'متاح مجانًا'}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-bold text-gray-500">
          <Clock size={14} /> {durationSeconds > 0 ? `${Math.ceil(durationSeconds / 60)} دقيقة` : 'بدون مدة محددة'}
        </span>
      </div>

      <div>
        <h3 className="text-lg font-black text-gray-900">{title.trim() || 'عنوان الدرس'}</h3>
        {description.trim() ? <p className="mt-1 text-sm font-medium text-gray-600">{description.trim()}</p> : null}
      </div>

      {((type === 'text' || type === 'assignment') && !contentText.trim()) ||
       (type === 'video' && (videoSource === 'upload' ? assetIds.length !== 1 : !videoUrl.trim() && assetIds.length === 0)) ||
       (liveType && (!meetingUrl.trim() || !meetingAt)) ||
       skillIds.length === 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900">
          تنبيه الجاهزية: أكمل المحتوى الأساسي والمهارات المرتبطة قبل إرسال الدرس للاعتماد.
        </div>
      ) : null}

      {(type === 'text' || type === 'assignment') ? (
        <div className="whitespace-pre-wrap rounded-2xl border border-gray-200 bg-white p-4 text-sm leading-7 text-gray-800">
          {contentText.trim() || 'لا يوجد نص مضاف بعد.'}
        </div>
      ) : null}

      {type === 'video' ? (
        <div className="space-y-2 rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-700">
          <div className="font-bold">رابط الفيديو: {videoUrl.trim() || 'غير محدد'}</div>
          <div className="text-xs font-bold text-indigo-700">الأسئلة التفاعلية داخل الفيديو: {interactiveQuestionsCount}</div>
        </div>
      ) : null}

      {liveType ? (
        <div className="space-y-1 rounded-2xl border border-gray-200 bg-white p-4 text-sm text-gray-700">
          <div className="font-bold">رابط اللقاء: {meetingUrl.trim() || 'غير محدد'}</div>
          <div className="text-xs text-gray-500">الموعد: {meetingAt || 'غير محدد'}</div>
          {joinInstructions.trim() ? <p className="mt-2 whitespace-pre-wrap text-xs text-gray-600">{joinInstructions.trim()}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
