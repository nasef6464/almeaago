import React from 'react';
import { Bot, Loader2, Moon, Pencil, Sparkles, Sun, Volume2, VolumeX, X } from 'lucide-react';
import { TeachingBoard } from './teaching/TeachingBoard';
import { PracticeCheckpoint } from './teaching/PracticeCheckpoint';
import type {
  AssistantContext,
  InteractiveSmartTeacherProps,
} from './teaching/instantStoryboardBuilder';
import { useInteractiveSmartTeacher } from './teaching/useInteractiveSmartTeacher';
import { SmartTeacherQuestionCard } from './teaching/SmartTeacherQuestionCard';
import { SmartTeacherControlsBar } from './teaching/SmartTeacherControlsBar';
import { SmartTeacherDialogueSidebar } from './teaching/SmartTeacherDialogueSidebar';

export type { AssistantContext, InteractiveSmartTeacherProps };

export const InteractiveSmartTeacher: React.FC<InteractiveSmartTeacherProps> = (props) => {
  const {
    isOpen,
    onClose,
    questionId,
    questionText = '',
    hideQuestionTextFromDisplay = false,
    imageUrl = '',
    imageAssetId = '',
    imageAlt = 'صورة السؤال',
    options = [],
    selectedOptionIndex,
    correctOptionIndex,
  } = props;

  const vm = useInteractiveSmartTeacher(props);

  if (!isOpen) return null;

  return (
    <div
      ref={vm.dialogRef}
      tabIndex={-1}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/80 p-2 sm:p-5 backdrop-blur-md"
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="المعلم الذكي والسبورة التفاعلية"
    >
      <div className="flex h-[96dvh] w-full max-w-7xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-950 text-white shadow-2xl sm:h-[92dvh]">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-900 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-violet-600/20 text-violet-400 border border-violet-500/30">
              <Bot size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-black text-base text-white">المعلم الذكي والسبورة التفاعلية</h2>
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-400 border border-emerald-500/30">
                  شرح فوري وصوت متزامن
                </span>
              </div>
              <p className="text-xs text-slate-400 font-medium">السبورة الذكية تحاكي الشرح الواقعي خطوة بخطوة</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              className={`min-h-10 min-w-10 rounded-xl p-2.5 transition border ${
                vm.autoVoice
                  ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
              onClick={() => vm.setAutoVoice((value) => !value)}
              aria-label={vm.autoVoice ? 'إيقاف الشرح الصوتي' : 'تشغيل الشرح الصوتي'}
              title={vm.autoVoice ? 'الصوت مفعّل' : 'الصوت متوقف'}
            >
              {vm.autoVoice ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>

            <button
              type="button"
              className="min-h-10 min-w-10 rounded-xl bg-slate-800 p-2.5 text-slate-300 hover:text-white hover:bg-slate-700 transition border border-slate-700"
              onClick={() => vm.setBoardTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label={vm.boardTheme === 'dark' ? 'التبديل للسبورة البيضاء' : 'التبديل للسبورة الليلية'}
              title={vm.boardTheme === 'dark' ? 'السبورة البيضاء' : 'السبورة الليلية'}
            >
              {vm.boardTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <button
              type="button"
              className={`min-h-10 rounded-xl px-3 text-xs font-black transition border inline-flex items-center gap-1.5 ${
                vm.scratchpadOpen
                  ? 'bg-sky-600 text-white border-sky-500'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
              }`}
              onClick={() => vm.setScratchpadOpen((v) => !v)}
              aria-pressed={vm.scratchpadOpen}
              title="مسودة للكتابة اليدوية"
            >
              <Pencil size={15} />
              <span className="hidden sm:inline">مسودة</span>
            </button>

            <button
              type="button"
              className="min-h-10 min-w-10 rounded-xl bg-slate-800 p-2.5 text-slate-400 hover:text-white hover:bg-slate-700 transition border border-slate-700"
              onClick={onClose}
              aria-label="إغلاق المعلم الذكي"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <div
          className={`grid min-h-0 flex-1 ${
            vm.chatOpen
              ? 'grid-rows-[minmax(0,1fr)_minmax(200px,.65fr)] lg:grid-rows-1 lg:grid-cols-[minmax(0,4fr)_minmax(280px,1.2fr)]'
              : 'grid-cols-1'
          }`}
        >
          <section className="flex min-h-0 flex-col gap-3 bg-slate-900/50 p-3 sm:p-5 overflow-auto">
            <SmartTeacherQuestionCard
              displayQuestion={props.displayQuestion}
              questionText={questionText}
              hideQuestionTextFromDisplay={hideQuestionTextFromDisplay}
              imageUrl={imageUrl}
              imageAssetId={imageAssetId}
              imageAlt={imageAlt}
              options={options}
              selectedOptionIndex={selectedOptionIndex}
              correctOptionIndex={correctOptionIndex}
            />

            <div className="min-h-0 flex-1 overflow-auto rounded-2xl border border-slate-800 bg-slate-950 shadow-inner">
              {vm.activeLesson?.plan ? (
                <TeachingBoard
                  elements={vm.active.elements}
                  narration={vm.active.narration}
                  language={vm.activeLesson.plan.language}
                  boardTheme={vm.boardTheme}
                  scratchpadOpen={vm.scratchpadOpen}
                />
              ) : (
                <div className="flex min-h-64 flex-col items-center justify-center gap-4 p-8 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-violet-600/20 text-violet-400 border border-violet-500/30">
                    <Sparkles size={32} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white">السبورة التفاعلية جاهزة</h3>
                    <p className="mt-1 text-xs text-slate-400 font-medium">
                      {vm.pending ? 'المعلم يجهز الشرح التفصيلي...' : 'اضغط للبدء وسيقوم المعلم بالشرح المباشر.'}
                    </p>
                  </div>
                  {!vm.pending ? (
                    <button
                      type="button"
                      className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-black text-white hover:bg-emerald-700 transition"
                      onClick={() => void vm.ask('اشرح السؤال خطوة بخطوة بالتفصيل.', 'steps', true)}
                    >
                      ابدأ الشرح الآن
                    </button>
                  ) : null}
                </div>
              )}
            </div>

            {vm.pending ? (
              <p role="status" className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                <Loader2 size={14} className="animate-spin" />
                <span>المعلم يجهز الشرح التفاعلي...</span>
              </p>
            ) : null}

            {vm.main.checkpoint && !vm.reply ? (
              <PracticeCheckpoint
                key={`${questionId}-${vm.main.sceneIndex}`}
                checkpoint={vm.main.checkpoint}
                pending={vm.pending}
                onAttempt={vm.attemptStep}
                onSkip={() => vm.main.completeCheckpoint(true)}
              />
            ) : null}

            {vm.reply ? (
              <div className="flex items-center justify-between rounded-xl bg-violet-950/60 p-3 border border-violet-500/30">
                <span className="text-xs font-bold text-violet-200">أنت الآن في فرع إجابة سؤالك الخاص.</span>
                <button
                  type="button"
                  disabled={vm.pending}
                  className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-black text-white hover:bg-emerald-700 disabled:opacity-50 transition"
                  onClick={vm.returnToMainLesson}
                >
                  العودة للشرح الرئيسي
                </button>
              </div>
            ) : null}

            <SmartTeacherControlsBar
              hasPlan={Boolean(vm.activeLesson?.plan)}
              sceneCount={vm.activeLesson?.plan?.scenes.length || 0}
              sceneIndex={vm.active.sceneIndex}
              playing={vm.active.playing}
              hasCheckpoint={Boolean(vm.active.checkpoint)}
              pending={vm.pending}
              listening={vm.listening}
              chatOpen={vm.chatOpen}
              onSeek={vm.active.seek}
              onTogglePlay={vm.active.toggle}
              onToggleChat={() => {
                vm.interrupt();
                vm.setChatOpen((value) => !value);
              }}
              onQuickAction={vm.handleQuickLocalAction}
            />

            {vm.error ? (
              <p role="alert" className="rounded-xl bg-rose-950/60 border border-rose-800/40 p-3 text-xs font-bold text-rose-300">
                {vm.error}
              </p>
            ) : null}
          </section>

          {vm.chatOpen ? (
            <SmartTeacherDialogueSidebar
              turns={vm.turns}
              message={vm.message}
              pending={vm.pending}
              listening={vm.listening}
              onMessageChange={vm.setMessage}
              onClose={() => vm.setChatOpen(false)}
              onFocusInput={vm.interrupt}
              onToggleListening={vm.toggleListening}
              onQuickAction={vm.handleQuickLocalAction}
              onSubmit={(msg) => void vm.ask(msg)}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
};
