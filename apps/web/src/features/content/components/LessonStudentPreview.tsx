import { BookOpen, CheckCircle2, Clock, Download, ExternalLink, FileText, HelpCircle, PlayCircle, Radio } from 'lucide-react';
import { useMemo } from 'react';
import { LazySharedVideoPlayer } from '../../learning/components/LazySharedVideoPlayer';
import type { CreateLessonInput, LessonType } from '../api/content-types';
import { lessonTypes, type InteractiveVideoQuestion } from './lessonEditorConstants';
import {
  lessonPreviewGrader,
  lessonPreviewPlayerQuestions,
  lessonPreviewVideoUrl,
} from './lessonStudentPreviewModel';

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
  previewVideoUrl: string;
  assetIds: string[];
  liveType: boolean;
  meetingUrl: string;
  meetingAt: string;
  joinInstructions: string;
  skillIds: string[];
  interactiveQuestions: InteractiveVideoQuestion[];
}

// Real student preview: same lesson card and shared video player (with its
// interactive-question overlay) the student gets in CourseLessonViewport.
// Preview grading is local to the editor draft and records no progress; the
// player itself only receives keyless questions, as on the student contract.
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
  previewVideoUrl,
  assetIds,
  liveType,
  meetingUrl,
  meetingAt,
  joinInstructions,
  skillIds,
  interactiveQuestions,
}: LessonStudentPreviewProps) {
  const playableUrl = lessonPreviewVideoUrl({ videoSource, videoUrl, previewVideoUrl });
  const playerQuestions = useMemo(
    () => lessonPreviewPlayerQuestions(interactiveQuestions),
    [interactiveQuestions],
  );
  const gradeQuestion = useMemo(
    () => lessonPreviewGrader(interactiveQuestions),
    [interactiveQuestions],
  );
  const requiredCount = interactiveQuestions.filter((question) => question.mustPass).length;
  const lessonText = type === 'video' ? contentText.trim() : '';
  const incomplete =
    ((type === 'text' || type === 'assignment') && !contentText.trim()) ||
    (type === 'video' && (videoSource === 'upload' ? assetIds.length !== 1 : !videoUrl.trim() && assetIds.length === 0)) ||
    (liveType && (!meetingUrl.trim() || !meetingAt)) ||
    skillIds.length === 0;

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
          <span className="rounded-full bg-white px-3 py-1 text-xs font-black text-indigo-700">
            معاينة كطالب — لا يُسجَّل تقدم أو إجابات
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-bold text-gray-500">
          <Clock size={14} /> {durationSeconds > 0 ? `${Math.ceil(durationSeconds / 60)} دقيقة` : 'بدون مدة محددة'}
        </span>
      </div>

      {incomplete ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900">
          تنبيه الجاهزية: أكمل المحتوى الأساسي والمهارات المرتبطة قبل إرسال الدرس للاعتماد.
        </div>
      ) : null}

      <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className={`relative w-full ${type === 'video' && playableUrl ? 'mx-auto aspect-video bg-black' : 'flex min-h-56 items-center justify-center bg-slate-100 sm:min-h-72'}`}>
          {type === 'video' && playableUrl ? (
            <LazySharedVideoPlayer
              url={playableUrl}
              title={title.trim() || 'عنوان الدرس'}
              locale="ar"
              interactiveQuestions={playerQuestions}
              requireControllable={requiredCount > 0}
              gradeQuestion={gradeQuestion}
            />
          ) : type === 'video' ? (
            <div className="max-w-xl p-8 text-center">
              <PlayCircle className="mx-auto text-indigo-500" size={54} />
              <h3 className="mt-4 text-lg font-black text-gray-900">لم يتم إرفاق رابط فيديو</h3>
              <p className="mt-2 text-sm font-bold leading-7 text-gray-500">
                {videoSource === 'upload' && assetIds.length === 1
                  ? 'ملف الفيديو مرتبط، لكن تعذّر إصدار رابط معاينة مؤقت الآن. احفظ الدرس وأعد فتحه، أو راجع إعدادات التخزين.'
                  : 'يرجى التواصل مع إدارة المسار أو المدرب لإضافة محتوى الفيديو المعتمد لهذا الدرس.'}
              </p>
            </div>
          ) : liveType ? (
            <div className="mx-auto max-w-lg p-8 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-rose-500/20 bg-rose-500/10 text-rose-500">
                <Radio size={36} className="animate-pulse" />
              </div>
              <span className="mb-2 inline-block rounded-full bg-rose-500/10 px-3 py-1 text-xs font-black text-rose-500">
                بث تدريبي تفاعلي مباشر
              </span>
              <h3 className="mb-2 text-xl font-black text-gray-900">{title.trim() || 'عنوان الدرس'}</h3>
              <p className="mb-6 text-xs font-bold leading-6 text-gray-500">
                {description.trim() || 'جلسة تدريب وبث مباشر مع المدرب لمناقشة المسائل والشروحات التفاعلية.'}
              </p>
              {meetingUrl.trim() ? (
                <a
                  href={meetingUrl.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-600 px-6 py-3 text-sm font-black text-white shadow-md transition hover:bg-rose-700"
                >
                  الانضمام للبث المباشر
                  <ExternalLink size={17} />
                </a>
              ) : (
                <div className="text-xs font-bold text-slate-400">سيتم إتاحة رابط الاجتماع قبل موعد البث بدقائق.</div>
              )}
              {meetingAt ? <div className="mt-3 text-xs font-bold text-gray-500">الموعد: {meetingAt.replace('T', ' ')}</div> : null}
              {joinInstructions.trim() ? <p className="mt-2 whitespace-pre-wrap text-xs text-gray-600">{joinInstructions.trim()}</p> : null}
            </div>
          ) : type === 'file' ? (
            <div className="mx-auto max-w-lg p-8 text-center">
              <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-blue-500/20 bg-blue-500/10 text-blue-500">
                <FileText size={36} />
              </div>
              <span className="mb-2 inline-block rounded-full bg-blue-500/10 px-3 py-1 text-xs font-black text-blue-500">
                مستند / مذكرة تعليمية
              </span>
              <h3 className="mb-2 text-xl font-black text-gray-900">{title.trim() || 'عنوان الدرس'}</h3>
              <p className="mb-6 text-xs font-bold leading-6 text-gray-500">
                {description.trim() || 'مذكرة قابلة للتحميل تحتوي على ملخص شامل للقوانين والتمارين.'}
              </p>
              {videoUrl.trim() ? (
                <a
                  href={videoUrl.trim()}
                  download
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-6 py-3 text-sm font-black text-white shadow-md transition hover:bg-blue-700"
                >
                  تحميل الملف المرفق
                  <Download size={17} />
                </a>
              ) : null}
            </div>
          ) : (
            <div className="p-8 text-center">
              <BookOpen className="mx-auto text-indigo-500" size={48} />
              <div className="mt-3 text-sm font-black text-gray-600">{title.trim() || 'عنوان الدرس'}</div>
            </div>
          )}
        </div>

        <div className="p-3 sm:p-6">
          {type === 'video' && interactiveQuestions.length > 0 ? (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-100 bg-indigo-50/70 p-3.5 text-xs font-bold text-indigo-900">
              <div className="flex items-center gap-2">
                <HelpCircle size={16} className="shrink-0 text-indigo-600" />
                <span>
                  يحتوي هذا الدرس على {interactiveQuestions.length} سؤال تفاعلي ({requiredCount} إلزامي للمتابعة).
                </span>
              </div>
            </div>
          ) : null}

          {type === 'video' ? (
            <h3 className="text-lg font-black text-gray-900">{title.trim() || 'عنوان الدرس'}</h3>
          ) : null}
          {description.trim() && !liveType && type !== 'file' ? (
            <p className="mt-2 text-sm font-medium leading-7 text-gray-600">{description.trim()}</p>
          ) : null}

          {(type === 'text' || type === 'assignment') ? (
            <div className="mt-4 whitespace-pre-wrap rounded-2xl bg-gray-50 p-4 text-sm leading-8 text-gray-800">
              {contentText.trim() || 'لا يوجد نص مضاف بعد.'}
            </div>
          ) : lessonText ? (
            <div className="mt-4 whitespace-pre-wrap rounded-2xl bg-gray-50 p-4 text-sm leading-8 text-gray-800">
              {lessonText}
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <span className="text-xs font-bold text-gray-500">
              {durationSeconds > 0 ? `مدة مرجعية: ${durationSeconds} ثانية` : 'بدون مدة محددة'}
            </span>
            <button
              type="button"
              disabled
              title="زر الإكمال يعمل في حساب الطالب فقط"
              className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 font-black text-white opacity-45"
            >
              <CheckCircle2 size={17} />
              تحديد كمكتمل
            </button>
          </div>
        </div>
      </article>
    </section>
  );
}
