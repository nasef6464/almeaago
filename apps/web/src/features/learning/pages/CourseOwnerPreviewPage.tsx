import DOMPurify from 'dompurify';
import { ArrowRight, Clock, FileText, Loader2, Lock, PlayCircle, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { userFacingError } from '../../../shared/api/http';
import { LazySharedVideoPlayer } from '../components/LazySharedVideoPlayer';
import { resolvePassiveVideoSource } from '../components/passiveVideoSource';
import {
  lessonPreviewGrader,
  lessonPreviewQuestionsFromContentText,
  lessonPreviewVideoUrl,
} from '../../content/components/lessonStudentPreviewModel';
import { QuestionImageZoomModal } from '../../assessment/components/QuestionImageZoomModal';
import { CheckpointQuestionContent } from '../components/CheckpointQuestionContent';
import { CHECKPOINT_DECODE_MESSAGE, checkpointPlayerQuestions, decodeCheckpointLessonBody, type CheckpointPlayerQuestion } from '../components/checkpointLessonBody';
import { contentClient } from '../../content/api/content-client';
import type { CourseDetail, CourseModule, LessonDetail } from '../../content/api/content-types';
import { parseCoursePresentation } from '../../content/utils/courseEditorHelpers';

interface ModulePreview { module: CourseModule; lessons: LessonDetail[] }

function InteractiveQuestionPreview({ question, index }: { question: CheckpointPlayerQuestion; index: number }) {
  const [zoom, setZoom] = useState<string | null>(null);
  return (
    <fieldset className="min-w-0 rounded-xl border border-indigo-100 bg-white p-3">
      <legend className="px-1 text-xs font-black text-indigo-700">سؤال {index + 1} — عند {question.timestamp} ثانية (معاينة قراءة فقط)</legend>
      <CheckpointQuestionContent question={question} onZoom={setZoom}/>
      <QuestionImageZoomModal imageUrl={zoom} onClose={() => setZoom(null)} />
    </fieldset>
  );
}

function LessonContent({ lesson }: { lesson: LessonDetail }) {
  const video = useMemo(() => lesson.type === 'video' ? decodeCheckpointLessonBody(lesson.contentText || '') : null, [lesson.type,lesson.contentText]);
  const questions = useMemo(() => video ? checkpointPlayerQuestions(video) : [], [video]);
  const gradeQuestion = useMemo(
    () => lessonPreviewGrader(lessonPreviewQuestionsFromContentText(lesson.contentText || '')),
    [lesson.contentText],
  );
  const candidateUrl = lessonPreviewVideoUrl({
    videoSource: lesson.videoSource || '',
    videoUrl: lesson.videoUrl || '',
    previewVideoUrl: lesson.previewVideoUrl || '',
  });
  // Owner preview must not play a URL whose kind contradicts the declared
  // source (e.g. a direct file saved as YouTube): surface it as invalid
  // instead of silently playing it through the shared player.
  const declaredMismatch = Boolean(candidateUrl) && !resolvePassiveVideoSource(candidateUrl, {
    mode: 'owner',
    declaredSource: lesson.videoSource || '',
  });
  const playableUrl = declaredMismatch ? '' : candidateUrl;
  const textHtml = useMemo(() => DOMPurify.sanitize(video ? video.text : lesson.contentText || ''), [lesson,video]);
  if (lesson.type === 'video') {
    return (
      <div className="space-y-4">
        {playableUrl ? (
          <div className="aspect-video w-full overflow-hidden rounded-2xl bg-black">
            <LazySharedVideoPlayer
              url={playableUrl}
              title={lesson.title}
              locale="ar"
              interactiveQuestions={questions}
              requireControllable={questions.some((question) => question.mustPass)}
              gradeQuestion={gradeQuestion}
            />
          </div>
        ) : (
          <p role={declaredMismatch ? 'alert' : 'status'} className="rounded-2xl bg-amber-50 p-4 text-sm font-bold text-amber-900">
            {declaredMismatch
              ? 'رابط الفيديو غير صالح أو مصدره لا يطابق المصدر المعلن لهذا الدرس.'
              : lesson.videoSource === 'upload' && lesson.assetIds?.length === 1
              ? 'ملف الفيديو مرتبط، لكن تعذّر إصدار رابط معاينة مؤقت الآن.'
              : 'لا يوجد فيديو مضاف لهذا الدرس بعد.'}
          </p>
        )}
        {textHtml ? <div className="prose prose-sm max-w-none font-medium leading-8 text-slate-700" dangerouslySetInnerHTML={{ __html: textHtml }} /> : null}
        {video?.error ? <p role="alert" className="rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">{CHECKPOINT_DECODE_MESSAGE}</p> : null}
        {questions.length ? (
          <div className="space-y-3 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4">
            <h4 className="font-black text-indigo-900">الأسئلة التفاعلية داخل الفيديو ({questions.length})</h4>
            {questions.map((question, index) => <InteractiveQuestionPreview key={question.id} question={question} index={index} />)}
          </div>
        ) : null}
      </div>
    );
  }
  return textHtml ? <div className="prose prose-sm max-w-none font-medium leading-8 text-slate-700" dangerouslySetInnerHTML={{ __html: textHtml }} /> : <p className="text-sm font-bold text-slate-500">لا يوجد محتوى نصي مضاف لهذا الدرس بعد.</p>;
}

export function CourseOwnerPreviewPage() {
  const { courseId = '' } = useParams();
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [modules, setModules] = useState<ModulePreview[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!courseId) return;
    const controller = new AbortController();
    setLoading(true); setError(''); setCourse(null); setModules([]); setSelectedId('');
    (async () => {
      try {
        const [courseResult, modulesResult] = await Promise.all([
          contentClient.course(courseId, controller.signal),
          contentClient.courseModules(courseId, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        const activeModules = [...(modulesResult.modules || [])].filter((m) => m.status !== 'archived').sort((a, b) => a.sortOrder - b.sortOrder);
        const preview: ModulePreview[] = [];
        for (const module of activeModules) {
          const ordered = [...(module.lessons || [])].sort((a, b) => a.sortOrder - b.sortOrder);
          const settled = await Promise.all(ordered.map((placement) => contentClient.lesson(placement.lessonId, controller.signal).then((r) => r.lesson).catch((reason) => { if (controller.signal.aborted) throw reason; return null; })));
          if (controller.signal.aborted) return;
          preview.push({ module, lessons: settled.filter((lesson): lesson is LessonDetail => Boolean(lesson)) });
        }
        setCourse(courseResult.course);
        setModules(preview);
        setSelectedId(preview.flatMap((item) => item.lessons)[0]?.id || '');
      } catch (reason) {
        if (!controller.signal.aborted) setError(userFacingError(reason, 'تعذر تحميل معاينة الدورة. تأكد من صلاحيتك كمالك أو معلم مسند.'));
      } finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [courseId, reload]);

  const lessons = useMemo(() => modules.flatMap((item) => item.lessons), [modules]);
  const selected = useMemo(() => lessons.find((lesson) => lesson.id === selectedId) || null, [lessons, selectedId]);

  if (loading) return <main dir="rtl" className="p-10 text-center font-bold text-slate-600"><Loader2 className="mx-auto mb-3 animate-spin" />جارٍ تحميل معاينة الدورة...</main>;
  if (error || !course) return <main dir="rtl" className="mx-auto max-w-2xl p-8"><div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-5 font-bold text-rose-800">{error || 'الدورة غير متاحة.'}</div><div className="mt-4 flex gap-2"><button type="button" onClick={() => setReload((n) => n + 1)} className="rounded-xl border px-4 py-2 text-sm font-bold">إعادة المحاولة</button><Link to="/admin-dashboard/content?tab=courses" className="rounded-xl border px-4 py-2 text-sm font-bold text-indigo-700">العودة إلى إدارة المحتوى</Link></div></main>;

  const demo = parseCoursePresentation(course.presentation);
  const demoAudience = Math.max(0, Math.floor(Number(demo.fakeStudentsCount) || 0));
  const demoRating = Math.min(5, Math.max(0, Number(demo.fakeRating) || 0));

  return (
    <main dir="rtl" data-testid="course-owner-preview" className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-sm font-black text-indigo-900" data-testid="course-owner-preview-banner">
        <ShieldCheck className="mb-1 inline-block" size={18} /> معاينة للقراءة فقط — تعرض المحتوى كما سيظهر للطالب دون تسجيل تقدّم أو إجابات.
      </div>
      {(demoAudience > 0 || demoRating > 0) && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="course-owner-demo-stats">
          بيانات تجريبية للمعاينة فقط: {demoAudience.toLocaleString()} طالب · {demoRating.toFixed(1)} / 5. لا تظهر للزوار أو الطلاب.
        </p>
      )}
      <header className="rounded-3xl border bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-xs font-black text-indigo-600">معاينة الدورة كطالب</p><h1 className="text-2xl font-black text-slate-900">{course.title}</h1><p className="mt-1 text-sm text-slate-500">{course.description}</p></div>
          <Link to="/admin-dashboard/content?tab=courses" className="inline-flex items-center gap-1 rounded-xl border px-4 py-2 text-sm font-bold text-slate-700"><ArrowRight size={16} /> العودة إلى إدارة المحتوى</Link>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-xs font-bold text-slate-600"><span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1"><Clock size={13} />{course.durationMinutes} دقيقة</span><span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1"><FileText size={13} />{modules.length} أقسام</span><span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1"><PlayCircle size={13} />{lessons.length} دروس</span></div>
      </header>
      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside aria-label="فهرس دروس المعاينة" className="space-y-3 rounded-3xl border bg-white p-4 shadow-sm">
          <h2 className="font-black text-slate-900">فهرس الدروس</h2>
          {modules.length === 0 ? <p className="text-sm text-slate-500">لا توجد أقسام بعد.</p> : modules.map((item) => (
            <section key={item.module.id} className="space-y-1.5"><h3 className="text-xs font-black text-slate-500">{item.module.title}</h3>{item.lessons.length === 0 ? <p className="text-xs text-slate-400">لا توجد دروس في هذا القسم.</p> : item.lessons.map((lesson) => (
              <button key={lesson.id} type="button" onClick={() => setSelectedId(lesson.id)} className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-right text-sm font-bold ${selectedId === lesson.id ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-100 text-slate-700 hover:bg-slate-50'}`}><span className="min-w-0 truncate">{lesson.title}</span>{lesson.isLocked ? <Lock size={13} className="shrink-0 text-amber-600" /> : null}</button>
            ))}</section>
          ))}
        </aside>
        <section className="min-w-0 rounded-3xl border bg-white p-5 shadow-sm">
          {selected ? (
            <><div className="mb-4 border-b pb-3"><div className="flex flex-wrap items-center gap-2"><h2 className="text-xl font-black text-slate-900">{selected.title}</h2>{selected.isLocked ? <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-bold text-amber-800">مقفل للطالب</span> : null}<span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600">{selected.type === 'video' ? 'فيديو' : selected.type === 'text' || selected.type === 'assignment' ? 'نص / مقال' : selected.type}</span></div>{selected.description ? <p className="mt-2 text-sm text-slate-600">{selected.description}</p> : null}</div><LessonContent key={selected.id} lesson={selected} /></>
          ) : <p className="p-8 text-center text-sm font-bold text-slate-500">اختر درسًا من الفهرس لعرض محتواه.</p>}
        </section>
      </div>
    </main>
  );
}
