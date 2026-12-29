import { useClassroomProjector } from './useClassroomProjector';
import {
  Clock3,
  Maximize2,
  Minimize2,
  Radio,
  Users,
  PenTool,
  HelpCircle,
  QrCode,
} from 'lucide-react';
import { ClassroomJoinQR } from '../components/ClassroomJoinQR';
import { LazySmartWhiteboardCanvas } from '../components/whiteboard/LazySmartWhiteboardCanvas';
import { optionLabel } from '../../../shared/questionPresentation';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';


export function ClassroomProjectorPage() {
  const {
    sessionId,
    terminal,
    presentation,
    error,
    mode,
    setMode,
    isFullscreen,
    whiteboardElements,
    whiteboardTheme,
    activePoll,
    progress,
    pin,
    active,
    agg,
    remaining,
    toggleFullscreen,
  } = useClassroomProjector();

  if (terminal) return <main dir="rtl" className="min-h-screen bg-slate-950 p-8 text-white"><section role="status" className="mx-auto max-w-2xl rounded-3xl border border-white/10 bg-white/5 p-10 text-center"><h1 className="text-3xl font-black">انتهت الحصة الذكية</h1><p className="mt-4 text-slate-300">تم إغلاق العرض. يمكنك إغلاق هذه الشاشة الآن.</p></section></main>;

  return (
    <main dir="rtl" className="min-h-screen bg-slate-950 p-4 text-white sm:p-8">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Projector Top Header */}
        <header className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-white/5 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-cyan-300">
              <Radio size={18} className="animate-pulse" />
              <span className="text-xs font-black tracking-widest uppercase">
                شاشة عرض الفصل الذكي · PROJECTOR DISPLAY
              </span>
            </div>
            <h1 className="mt-2 text-3xl font-black">قاعة الفصل التفاعلي</h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* View Mode Pills for Projector */}
            <div className="flex items-center gap-1 rounded-2xl bg-white/10 p-1 border border-white/10">
              <button type="button" onClick={() => setMode('progress')} className={`rounded-xl px-3 py-1.5 text-xs font-black ${mode === 'progress' ? 'bg-indigo-600 text-white' : 'text-slate-300'}`}>متابعة الإنجاز</button>
              <button
                type="button"
                onClick={() => setMode('question')}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                  mode === 'question'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <HelpCircle size={14} />
                السؤال
              </button>

              <button
                type="button"
                onClick={() => setMode('whiteboard')}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                  mode === 'whiteboard'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <PenTool size={14} />
                السبورة
              </button>

              <button
                type="button"
                onClick={() => setMode('lobby')}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                  mode === 'lobby'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <QrCode size={14} />
                رمز الدخول
              </button>

            </div>

            {presentation?.challenge?.competitionEnabled ? (
              <div
                data-testid="projector-challenge-timer"
                className="rounded-2xl bg-violet-600 px-5 py-2.5 text-center shadow-lg"
              >
                <div className="flex items-center justify-center gap-1 text-[10px] font-black">
                  <Clock3 size={13} />
                  وقت التحدي
                </div>
                <div className="font-mono text-2xl font-black">{remaining}s</div>
              </div>
            ) : null}

            <div className="rounded-2xl bg-white/10 px-4 py-2.5 text-center border border-white/10">
              <div className="flex items-center justify-center gap-1.5 text-xs font-bold text-slate-300">
                <Users size={14} />
                المنضمون
              </div>
              <div className="mt-0.5 text-2xl font-black text-cyan-300">
                {mode === 'progress' ? progress.length : presentation?.aggregate.joinedCount || 0}
              </div>
            </div>

            {pin ? (
              <div className="rounded-2xl bg-cyan-400 px-5 py-2 text-center text-slate-950 font-bold shadow-md">
                <div className="text-[10px] font-black">PIN الدخول</div>
                <div dir="ltr" className="font-mono text-2xl font-black tracking-widest">
                  {pin}
                </div>
              </div>
            ) : null}

            <button
              type="button"
              aria-label="ملء الشاشة"
              onClick={toggleFullscreen}
              className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-white/5 hover:bg-white/10 transition"
            >
              {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
            </button>
          </div>
        </header>

        {error ? (
          <div role="alert" className="rounded-2xl bg-rose-500/20 p-4 font-bold text-rose-200">
            {error}
          </div>
        ) : null}

        {/* Active Live Poll Overlay Banner */}
        {mode === 'question' && activePoll && activePoll.status === 'active' && (
          <section
            data-testid="projector-live-poll"
            className="rounded-3xl border border-amber-400/40 bg-amber-500/15 p-6 shadow-xl"
          >
            <div className="flex items-center justify-between text-xs font-black text-amber-300">
              <span>تصويت سريع مباشر</span>
              <span>إجمالي الأصوات: {activePoll.totalVotes || 0}</span>
            </div>
            <h2 className="mt-2 text-2xl font-black text-white">{activePoll.prompt}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {activePoll.options.map((opt, idx) => {
                return (
                  <div
                    key={idx}
                    className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3 text-sm font-black"
                  >
                    <div className="flex items-center justify-between">
                      <span>{opt}</span>

                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Projector Mode 1: Whiteboard Mirror */}
        {mode === 'whiteboard' && (
          <section className="rounded-3xl border border-white/10 bg-white/5 p-4 shadow-2xl">
            <LazySmartWhiteboardCanvas
              sessionId={sessionId}
              isReadOnly={true} fallbackVariant="dark"
              initialElements={whiteboardElements}
              initialTheme={whiteboardTheme}
            />
          </section>
        )}

        {/* Projector Mode 2: Lobby PIN / QR */}
        {mode === 'lobby' && (
          <section className="rounded-[2.5rem] border border-white/10 bg-white/5 p-12 text-center shadow-2xl">
            <Radio className="mx-auto text-cyan-400 animate-pulse" size={60} />
            <h2 className="mt-6 text-4xl font-black text-white">انضم للحصة الآن</h2>
            <p className="mt-2 text-base text-slate-300 max-w-xl mx-auto">
              امسح الرمز بكاميرا الجوال، أو توجه إلى صفحة الدخول واكتب رمز الـ PIN الموضح
            </p>

            {pin ? (
              <div className="mt-8 flex flex-col items-center justify-center gap-8 sm:flex-row">
                <div className="rounded-3xl bg-white p-5 shadow-2xl">
                  <ClassroomJoinQR pin={pin} size={220} />
                </div>

                <div className="rounded-3xl bg-cyan-400 p-8 text-slate-950 shadow-2xl text-center">
                  <div className="text-sm font-black uppercase">رمز الدخول المباشر</div>
                  <div dir="ltr" className="mt-3 font-mono text-6xl font-black tracking-widest">
                    {pin}
                  </div>
                  <div className="mt-3 text-xs font-bold text-slate-800">
                    almeaa.com/classroom/join
                  </div>
                </div>
              </div>
            ) : null}
          </section>
        )}

        {mode === 'progress' && (
          <section className="rounded-3xl border border-white/10 bg-white/5 p-5">
            <h2 className="text-2xl font-black">متابعة إنجاز الطلاب</h2>
            <p className="mt-1 text-sm text-slate-300">تظهر حالة الإنجاز فقط، دون الإجابات أو الدرجات.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {progress.map(row=><div key={row.studentId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 p-4">
                <span className="font-bold">{row.studentName}</span>
                <span className={row.expected>0 && row.answered===row.expected?'text-emerald-300':'text-slate-300'}>{row.expected===0?'منضم':row.answered===row.expected?'أكمل':row.answered>0?`أجاب ${row.answered} من ${row.expected}`:'بانتظار الإجابة'}</span>
              </div>)}
            </div>
            {!progress.length && <p className="mt-4 text-slate-400">بانتظار انضمام الطلاب</p>}
          </section>
        )}

        {/* Projector Mode 4: Question Display (Default) */}
        {mode === 'question' && (
          <>
            {active ? (
              <section className="rounded-[2.5rem] bg-white p-8 text-slate-950 shadow-2xl sm:p-12">
                <div className="flex items-center justify-between">
                  <span className="text-base font-black text-indigo-600">
                    السؤال #{active.ordinal + 1}
                  </span>
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-500">
                    <span>
                      إجابات مسجلة: {agg?.responseCount || 0} من{' '}
                      {presentation?.aggregate.joinedCount || 0}
                    </span>
                  </div>
                </div>

                <h2 className="mt-6 text-3xl font-black leading-snug text-slate-950 sm:text-5xl">
                  <QuestionRichContent as="div" value={active.text || 'سؤال بصري'} mathDirection={active.learnerPresentation?.mathDirection} />
                </h2>

                <div className="mt-10 grid gap-5 sm:grid-cols-2">
                  {active.options.map((o) => {
                    const isCorrect = active.revealed && active.correctOptionIndex === o.index;

                    return (
                      <div
                        key={o.index}
                        className={`relative overflow-hidden rounded-3xl border-3 p-6 text-2xl font-black transition ${
                          isCorrect
                            ? 'border-emerald-500 bg-emerald-50 text-emerald-950 shadow-lg'
                            : 'border-slate-200 bg-slate-50/50 text-slate-900'
                        }`}
                      >
                        <div className="relative flex items-center justify-between gap-4">
                          <div className="flex items-center gap-4">
                            <span
                              className={`flex h-12 w-12 items-center justify-center rounded-2xl text-xl font-black ${
                                isCorrect
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-white text-slate-800 shadow-sm'
                              }`}
                            >
                              {optionLabel(o.index, active.learnerPresentation ?? undefined)}
                            </span>
                            <span className="min-w-0"><QuestionRichContent value={o.text || `خيار ${o.index + 1}`} mathDirection={active.learnerPresentation?.mathDirection} /></span>
                          </div>


                        </div>
                      </div>
                    );
                  })}
                </div>

                {active.revealed && active.explanation && (
                  <div className="mt-10 rounded-3xl border-2 border-emerald-300 bg-emerald-50 p-6 text-xl font-bold leading-relaxed text-emerald-900 shadow-sm">
                    <div className="font-black text-emerald-800 mb-2">طريقة الحل والتوضيح:</div>
                    <QuestionRichContent as="div" value={active.explanation} mathDirection={active.learnerPresentation?.mathDirection} />
                  </div>
                )}
              </section>
            ) : (
              <section className="rounded-[2.5rem] border border-white/10 bg-white/5 p-12 text-center shadow-2xl">
                <Radio className="mx-auto text-slate-500 animate-pulse" size={60} />
                <h2 className="mt-6 text-3xl font-black text-white">بانتظار طرح السؤال</h2>
                <p className="mt-2 text-slate-400">
                  يمكن للطلاب الانضمام بالقاعة الآن استعداداً لبدء الأسئلة التفاعلية.
                </p>

                {pin && (
                  <div className="mt-8 flex flex-col items-center justify-center gap-6 sm:flex-row">
                    <div className="rounded-2xl bg-white p-4">
                      <ClassroomJoinQR pin={pin} size={160} />
                    </div>
                    <div className="rounded-3xl bg-cyan-400 px-8 py-5 text-slate-950 text-center">
                      <div className="text-xs font-black">PIN الدخول السريع</div>
                      <div dir="ltr" className="mt-1 font-mono text-5xl font-black tracking-widest">
                        {pin}
                      </div>
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
