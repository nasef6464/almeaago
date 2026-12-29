import DOMPurify from 'dompurify';
import { ArrowRight, Clock, FileText, Loader2, Lock, PlayCircle, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { userFacingError } from '../../../shared/api/http';
import { AutomaticChoiceGrid } from '../../../shared/components/AutomaticChoiceGrid';
import { QuestionImageZoomModal } from '../../assessment/components/QuestionImageZoomModal';
import { ChoiceArtwork } from '../components/ChoiceArtwork';
import { QuestionStemLayout } from '../../../shared/components/QuestionStemLayout';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { QuestionAssetImage } from '../components/QuestionAssetImage';
import { assessmentOptionLabel, showOptionLabels, showOptionText, stripDuplicateOptionLabel, type LearnerQuestionPresentation } from '../../../shared/questionPresentation';
import { contentClient } from '../../content/api/content-client';
import type { CourseDetail, CourseModule, LessonDetail } from '../../content/api/content-types';
import { parseCoursePresentation } from '../../content/utils/courseEditorHelpers';

interface ModulePreview { module: CourseModule; lessons: LessonDetail[] }

function embedVideoUrl(raw: string, source: string): string {
  try {
    const url = new URL(raw);
    if (source === 'youtube') {
      const id = url.hostname === 'youtu.be' ? url.pathname.slice(1) : url.searchParams.get('v');
      return id ? `https://www.youtube.com/embed/${encodeURIComponent(id)}` : raw;
    }
    if (source === 'vimeo' && url.hostname.includes('vimeo.com')) {
      const id = url.pathname.split('/').filter(Boolean)[0];
      return id ? `https://player.vimeo.com/video/${encodeURIComponent(id)}` : raw;
    }
  } catch { /* keep the original URL for link */ }
  return raw;
}

function parseVideoBody(contentText: string): {
  text?: string;
  questions: Array<{ id: string; timestamp: number; text: string; options: string[]; passage?: string; imageAssetId?: string; imageAlt?: string; optionsEmbeddedInImage?: boolean; optionAssetIds?: string[]; learnerPresentation?: LearnerQuestionPresentation }>;
} {
  try {
    const parsed = JSON.parse(contentText) as { text?: unknown; interactiveQuestions?: unknown };
    const questions = Array.isArray(parsed.interactiveQuestions)
      ? parsed.interactiveQuestions.flatMap((raw) => {
          const item = raw as {
            id?: unknown; timestamp?: unknown;
            inlineQuestion?: { text?: unknown; options?: unknown; passage?: unknown; imageAssetId?: unknown; imageAlt?: unknown; optionsEmbeddedInImage?: unknown; optionAssetIds?: unknown; learnerPresentation?: unknown };
          };
          if (typeof item.inlineQuestion?.text !== 'string' || !Array.isArray(item.inlineQuestion.options)) return [];
          return [{
            id: String(item.id || 'question'), timestamp: Number(item.timestamp || 0), text: item.inlineQuestion.text,
            options: item.inlineQuestion.options.filter((o): o is string => typeof o === 'string'),
            passage: typeof item.inlineQuestion.passage === 'string' ? item.inlineQuestion.passage : undefined,
            imageAssetId: typeof item.inlineQuestion.imageAssetId === 'string' ? item.inlineQuestion.imageAssetId : undefined,
            imageAlt: typeof item.inlineQuestion.imageAlt === 'string' ? item.inlineQuestion.imageAlt : undefined,
            optionsEmbeddedInImage: item.inlineQuestion.optionsEmbeddedInImage === true,
            optionAssetIds: Array.isArray(item.inlineQuestion.optionAssetIds) ? item.inlineQuestion.optionAssetIds.map(id => typeof id === 'string' ? id : '') : undefined,
            learnerPresentation: item.inlineQuestion.learnerPresentation && typeof item.inlineQuestion.learnerPresentation === 'object'
              ? item.inlineQuestion.learnerPresentation as LearnerQuestionPresentation
              : undefined,
          }];
        })
      : [];
    return { text: typeof parsed.text === 'string' ? parsed.text : '', questions };
  } catch {
    return { text: contentText, questions: [] };
  }
}

function InteractiveQuestionPreview({ question, index }: { question: ReturnType<typeof parseVideoBody>['questions'][number]; index: number }) {
  const [zoom, setZoom] = useState<string | null>(null);
  const embedded = Boolean(question.optionsEmbeddedInImage);
  const presentation = question.learnerPresentation;
  const hasImages = !embedded && Boolean(question.optionAssetIds?.some(Boolean));
  const options = question.options.map((text, optionIndex) => ({ index: optionIndex, text }));
  return (
    <fieldset className="min-w-0 rounded-xl border border-indigo-100 bg-white p-3">
      <legend className="px-1 text-xs font-black text-indigo-700">سؤال {index + 1} — عند {question.timestamp} ثانية (معاينة قراءة فقط)</legend>
      {!embedded && question.passage ? <QuestionRichContent as="div" value={question.passage} mathDirection={presentation?.mathDirection} className="mb-2 rounded-lg bg-slate-50 p-2 text-xs font-bold leading-7 text-slate-600" /> : null}
      <QuestionStemLayout
        text={!embedded ? <QuestionRichContent as="div" value={question.text} mathDirection={presentation?.mathDirection} presentation={presentation} className="mb-2 text-sm font-bold text-slate-900" /> : null}
        figure={question.imageAssetId ? <QuestionAssetImage assetId={question.imageAssetId} alt={question.imageAlt || 'صورة السؤال'} onZoom={setZoom} /> : null}
      />
      <AutomaticChoiceGrid stemText={!embedded ? question.text : null} presentation={presentation} className="gap-1.5" count={options.length} hasImages={hasImages}
        separatesStemArtwork={hasImages && Boolean(question.imageAssetId)}
        changeKey={JSON.stringify([question.id, options, question.optionAssetIds, presentation])}>
        {options.map(option => {
          const label = assessmentOptionLabel(undefined, { learnerPresentation: presentation, optionsEmbeddedInImage: embedded, options }, option, option.index);
          const labelsVisible = showOptionLabels(presentation, embedded);
          const hasArtwork = !embedded && Boolean(question.optionAssetIds?.[option.index]);
          const visibleText = stripDuplicateOptionLabel(option.text, label, hasArtwork, labelsVisible);
          return (
            <div key={option.index} className={`min-w-0 rounded-lg border border-slate-100 px-2 py-1.5 text-sm text-slate-700 ${hasImages ? 'choice-artwork-tile' : ''}`}>
              <label className="flex min-w-0 items-center gap-2">
                <input type="radio" name={`preview-${question.id}`} aria-label={label} disabled />
                {labelsVisible ? <span className="shrink-0">{label}</span> : null}
                {!embedded && showOptionText(presentation, false) && visibleText ? <QuestionRichContent className="choice-fit-text" value={visibleText} mathDirection={presentation?.mathDirection} /> : null}
              </label>
              {hasImages ? <ChoiceArtwork asset={question.optionAssetIds?.[option.index]} alt={`صورة الخيار ${label}`} onZoom={setZoom} /> : null}
            </div>
          );
        })}
      </AutomaticChoiceGrid>
      <QuestionImageZoomModal imageUrl={zoom} onClose={() => setZoom(null)} />
    </fieldset>
  );
}

function LessonContent({ lesson }: { lesson: LessonDetail }) {
  const video = lesson.type === 'video' ? parseVideoBody(lesson.contentText) : null;
  const textHtml = useMemo(() => DOMPurify.sanitize(video ? video.text || '' : lesson.contentText || ''), [lesson, video]);
  if (lesson.type === 'video') {
    const embed = lesson.videoUrl ? embedVideoUrl(lesson.videoUrl, lesson.videoSource) : '';
    return (
      <div className="space-y-4">
        {lesson.videoSource === 'upload' && embed ? <video controls preload="metadata" src={embed} className="aspect-video w-full rounded-2xl bg-black" /> : embed ? <iframe src={embed} title={lesson.title} className="aspect-video w-full rounded-2xl" allowFullScreen /> : <div className="rounded-2xl bg-amber-50 p-4 text-sm font-bold text-amber-800">لا يوجد فيديو مضاف لهذا الدرس بعد.</div>}
        {textHtml ? <div className="prose prose-sm max-w-none font-medium leading-8 text-slate-700" dangerouslySetInnerHTML={{ __html: textHtml }} /> : null}
        {video?.questions.length ? (
          <div className="space-y-3 rounded-2xl border border-indigo-100 bg-indigo-50/40 p-4">
            <h4 className="font-black text-indigo-900">الأسئلة التفاعلية داخل الفيديو ({video.questions.length})</h4>
            {video.questions.map((question, index) => <InteractiveQuestionPreview key={question.id} question={question} index={index} />)}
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
