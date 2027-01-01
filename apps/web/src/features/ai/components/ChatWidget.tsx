import { UnifiedFileInput } from '../../../shared/components/UnifiedFileInput';
import { UPLOAD_POLICIES } from '../../../shared/upload/unifiedUpload';
import React, { useState, useRef, useEffect } from 'react';
import {
  MessageCircle,
  X,
  Send,
  Loader2,
  Sparkles,
  ImagePlus,
  Mic,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { aiClient, type AiChatResult } from '../api/ai-client';
import {
  browserSpeechInputSupported,
  compressImageForAi,
  recognizeArabicOnce,
  speakArabic,
} from '../services/aiMediaClient';
import { looksLikeBankDraftCommand, parseBankDraftCommand } from '../../assessment/bankDraftCommand';
// questionHtml pulls KaTeX + DOMPurify (~100KB gzip). The widget mounts on
// nearly every page, so load the renderer only when the panel first opens;
// until then messages render as plain text (the greeting has no markup).
import { useAuth } from '../../auth/state/AuthProvider';

interface Message {
  id: string;
  text: string;
  sender: 'user' | 'bot';
  personalized?: boolean;
  weaknessesCount?: number;
  provider?: string;
  model?: string;
  usedFallback?: boolean;
  recommendedLinks?: Array<{ label: string; href: string; skillId: string }>;
  imagePreview?: string;
  bankDraftCommand?: string;
  localDraftTurn?: boolean;
}

const quickPrompts = [
  'أنا ضعيف في إيه وابدأ أذاكر منين؟',
  'اعمل لي خطة مذاكرة اليوم',
  'اشرح لي فكرة الكسور ببساطة',
  'إزاي أراجع أخطائي بعد الاختبار؟',
];

const providerLabels: Record<string, string> = {
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
  openai: 'OpenAI',
  ollama: 'Ollama',
  lmstudio: 'LM Studio',
  none: 'احتياطي ذكي',
};

export const ChatWidget: React.FC<{ publicHomepage?: boolean; canPrepareBankDraft?: boolean; belowDialogs?: boolean }> = ({ publicHomepage = false, canPrepareBankDraft = false, belowDialogs = false }) => {
  const { user, getCsrfToken } = useAuth();
  const tutorSessionIdRef = useRef(
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `student:${crypto.randomUUID()}`
      : `student:${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      text: 'مرحبًا! أنا معلّمك الذكي في منصة المئة. يمكنك سؤالي صوتياً أو كتابياً، أو تصوير مسألة رياضية لشرحها خطوة بخطوة.',
      sender: 'bot',
    },
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageFile, setImageFile] = useState<{ data: string; mimeType: string } | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const sendingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isOpen]);

  const [renderMessageHtml, setRenderMessageHtml] = useState<((text: string) => string) | null>(null);
  useEffect(() => {
    if (!isOpen || renderMessageHtml) return;
    let cancelled = false;
    import('../../../lib/questionHtml')
      .then((m) => { if (!cancelled) setRenderMessageHtml(() => m.normalizeQuestionHtml); })
      .catch(() => { /* plain-text fallback stays */ });
    return () => { cancelled = true; };
  }, [isOpen, renderMessageHtml]);

  const handleImagePick = async (file: File) => {
    setMediaError('');
    try {
      const compressed = await compressImageForAi(file);
      setImageFile({ data: compressed.data, mimeType: compressed.mimeType });
      setImagePreview(compressed.previewUrl);
    } catch (error) {
      setMediaError(error instanceof Error ? error.message : 'تعذر تجهيز الصورة.');
    }
  };

  const handleVoiceInput = async () => {
    if (!browserSpeechInputSupported() || isListening || isLoading) return;
    setMediaError('');
    setIsListening(true);
    try {
      const transcript = await recognizeArabicOnce();
      if (transcript) {
        setInputValue((current) => (current ? `${current} ${transcript}` : transcript));
      }
    } catch (error) {
      setMediaError(error instanceof Error ? error.message : 'تعذر التقاط الصوت.');
    } finally {
      setIsListening(false);
    }
  };

  const clearImage = () => {
    setImagePreview(null);
    setImageFile(null);
  };

  const handleSend = async (override?: string) => {
    const text = (override || inputValue).trim();
    if (sendingRef.current || (!text && !imageFile)) return;
    sendingRef.current = true;

    const currentImage = imageFile;
    const currentPreview = imagePreview;
    const bankDraftIntent = canPrepareBankDraft && !currentImage && looksLikeBankDraftCommand(text);

    const userMsg: Message = {
      id: Date.now().toString(),
      text: text || (currentImage ? '[صورة مسألة]' : ''),
      sender: 'user',
      imagePreview: currentPreview || undefined,
      localDraftTurn: bankDraftIntent,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInputValue('');
    clearImage();
    if (bankDraftIntent) {
      const request = parseBankDraftCommand(text);
      setMessages(prev=>[...prev,{id:(Date.now()+1).toString(),sender:'bot',
        text:request?'اختَر المسار والمادة، ثم راجع مسودة من الأسئلة الموجودة. لن يُحفَظ أو يُنشَر شيء تلقائيًا.':'حدّد عدد النماذج واسم البنك، مثل: اعمل اختبارين من البنك الأزرق، كل اختبار ١٠ أسئلة.',
        bankDraftCommand:request ? text : undefined, localDraftTurn:true,
      }]);
      sendingRef.current=false;
      return;
    }
    setIsLoading(true);

    try {
      // Cookie-authenticated chat requires CSRF on the server; guests send none.
      const csrf = user ? await getCsrfToken() : undefined;
      const resp: AiChatResult = await aiClient.chat({
        message: userMsg.text,
        image: currentImage || undefined,
        tutorSessionId: tutorSessionIdRef.current,
        history: messages.filter(m => !m.localDraftTurn).slice(-4).map((m) => ({ sender: m.sender, text: m.text })),
      }, csrf);

      const replyText = resp.text || resp.reply || 'عذراً، لم أتمكن من استيعاب السؤال.';
      const botMsg: Message = {
        id: (Date.now() + 1).toString(),
        text: replyText,
        sender: 'bot',
        personalized: resp.personalized,
        weaknessesCount: resp.weaknessesCount,
        provider: resp.provider,
        model: resp.model,
        usedFallback: resp.usedFallback,
        recommendedLinks: resp.recommendedLinks,
      };
      setMessages((prev) => [...prev, botMsg]);

      if (autoSpeak) {
        speakArabic(replyText);
      }
    } catch (err) {
      const errorMsg: Message = {
        id: (Date.now() + 1).toString(),
        text: 'حدث خطأ مؤقت أثناء الاتصال بالمساعد الذكي. يرجى إعادة المحاولة.',
        sender: 'bot',
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      sendingRef.current = false;
      setIsLoading(false);
    }
  };

  const autoSpeechButton = (
    <button
      type="button"
      onClick={() => setAutoSpeak(!autoSpeak)}
      aria-label="قراءة الردود صوتيًا"
      aria-pressed={autoSpeak}
      className={`rounded-xl p-2 transition-colors ${publicHomepage
        ? (autoSpeak ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600 hover:text-emerald-700')
        : (autoSpeak ? 'bg-indigo-500/30 text-emerald-300' : 'text-slate-400 hover:text-white')}`}
      title={autoSpeak ? 'النطق الآلي مفعّل' : 'تفعيل النطق الصوتي الآلي'}
    >
      {autoSpeak ? <Volume2 size={18} /> : <VolumeX size={18} />}
    </button>
  );
  const uploadButton = (
    <button
      type="button"
      aria-label="رفع صورة"
      onClick={() => fileInputRef.current?.click()}
      className={`rounded-2xl text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 ${publicHomepage ? 'bg-slate-100 p-2 dark:bg-slate-800' : 'p-2.5'}`}
      title="إرفاق صورة مسألة هندسية"
    >
      <ImagePlus size={18} />
    </button>
  );
  const voiceButton = (
    <button
      type="button"
      aria-label="إملاء صوتي"
      onClick={handleVoiceInput}
      className={`rounded-2xl transition-colors ${publicHomepage ? 'p-2' : 'p-2.5'} ${isListening
        ? 'bg-rose-500 text-white animate-pulse'
        : `text-slate-500 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 ${publicHomepage ? 'bg-slate-100 dark:bg-slate-800' : ''}`}`}
      title="تحدث بالميكروفون"
    >
      <Mic size={18} />
    </button>
  );

  return (
    <div dir="rtl" data-tutor-shell className={`fixed ${belowDialogs ? 'z-[45]' : 'z-50'} select-none ${publicHomepage ? 'bottom-20 left-4 md:bottom-8 md:left-8' : 'bottom-6 left-6'}`}>
      {(publicHomepage || !isOpen) && (
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className={publicHomepage
            ? 'flex h-14 w-14 items-center justify-center rounded-full bg-[#059669] text-white shadow-lg transition-all hover:bg-[#047857]'
            : 'group flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-tr from-indigo-600 via-indigo-700 to-violet-600 text-white shadow-xl shadow-indigo-500/25 transition-all duration-300 hover:scale-105 active:scale-95'}
          aria-label={publicHomepage ? 'فتح المساعد الذكي' : 'المساعد الذكي الصوتي'}
          aria-expanded={isOpen}
        >
          {publicHomepage
            ? (isOpen ? <X size={24} /> : <MessageCircle size={24} />)
            : <Sparkles className="h-6 w-6 transition-transform group-hover:rotate-12" />}
        </button>
      )}

      {isOpen && (
        <div role="dialog" aria-labelledby="almeaa-chat-heading" className={`flex flex-col overflow-hidden border bg-white shadow-2xl shadow-slate-900/15 dark:border-slate-800 dark:bg-slate-900 ${publicHomepage
          ? 'absolute bottom-16 left-0 min-h-0 max-h-[min(60dvh,calc(100dvh-10rem))] w-[90vw] rounded-2xl border-gray-100 md:max-h-[min(500px,calc(100dvh-7rem))] md:w-96'
          : 'h-[580px] max-h-[calc(100dvh-3rem)] w-[min(370px,calc(100vw-3rem))] rounded-3xl border-indigo-100 sm:w-[410px]'}`}>
          {/* Header */}
          <div className={`flex shrink-0 items-center justify-between gap-2 p-4 text-white ${publicHomepage ? 'bg-[#059669]' : 'border-b border-indigo-50 bg-gradient-to-r from-indigo-900 via-slate-900 to-slate-950 dark:border-slate-800'}`}>
            <div className="flex items-center gap-3">
              <div className={publicHomepage ? 'flex items-center' : 'flex h-10 w-10 items-center justify-center rounded-2xl border border-indigo-400/30 bg-indigo-500/20 text-indigo-300'}>
                {publicHomepage ? <MessageCircle size={20} aria-hidden="true" /> : <Sparkles size={20} aria-hidden="true" />}
              </div>
              <div>
                <h3 id="almeaa-chat-heading" className="text-sm font-black text-white">{publicHomepage ? 'المساعد الذكي' : 'معلم المئة الذكي'}</h3>
                {!publicHomepage && <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  مستعد صوتياً وبصرياً
                </div>}
              </div>
            </div>

            <div className="flex items-center gap-1">
              {publicHomepage && <span className="rounded-full bg-white/15 px-2 py-1 text-[11px]">مرشد الطالب</span>}
              {!publicHomepage && autoSpeechButton}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className={`rounded-xl p-2 transition-colors ${publicHomepage ? 'text-white hover:bg-white/15' : 'text-slate-400 hover:text-white'}`}
                aria-label="إغلاق"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* Messages Feed */}
          <div className={`min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs ${publicHomepage ? 'bg-gray-50 dark:bg-slate-900' : ''}`}>
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.sender === 'user' ? 'items-start' : 'items-end'}`}
              >
                {m.imagePreview && (
                  <img
                    src={m.imagePreview}
                    alt="صورة المسألة"
                    loading="lazy"
                    className="mb-1 max-h-36 max-w-[200px] rounded-2xl border object-contain"
                  />
                )}
                <div
                  className={`max-w-[85%] rounded-2xl p-3.5 leading-6 ${
                    m.sender === 'user'
                      ? 'bg-indigo-600 text-white rounded-br-none'
                      : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100 rounded-bl-none'
                  }`}
                >
                  {renderMessageHtml ? (
                    <div
                      dangerouslySetInnerHTML={{
                        __html: renderMessageHtml(m.text),
                      }}
                    />
                  ) : (
                    <div className="whitespace-pre-wrap">{m.text}</div>
                  )}
                  {m.sender === 'bot' && (
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200/60 pt-1.5 text-[10px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                      {m.provider && <span>{providerLabels[m.provider] || m.provider}</span>}
                      <button
                        type="button"
                        onClick={() => speakArabic(m.text)}
                        className="inline-flex items-center gap-1 hover:text-indigo-600 dark:hover:text-indigo-400"
                        title="استماع للشرح بصوت المعلم"
                      >
                        <Volume2 size={13} />
                        استمع
                      </button>
                    </div>
                  )}
                </div>

                {canPrepareBankDraft && m.bankDraftCommand && <Link
                  to="/admin-dashboard/assessments" state={{ bankDraftCommand:m.bankDraftCommand }}
                  className="mt-2 rounded-xl bg-indigo-50 px-2.5 py-1 text-[11px] font-black text-indigo-700"
                  onClick={()=>setIsOpen(false)}>افتح مسودة من بنك الأسئلة</Link>}
                {m.recommendedLinks && m.recommendedLinks.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.recommendedLinks.map((link) => (
                      <Link
                        key={link.href}
                        to={link.href}
                        className="inline-flex items-center gap-1 rounded-xl bg-indigo-50 px-2.5 py-1 text-[11px] font-black text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:text-indigo-300"
                      >
                        {link.label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {isLoading && (
              <div className="flex items-center gap-2 text-slate-500">
                <Loader2 size={16} className="animate-spin text-indigo-600" />
                <span className="text-[11px] font-bold">المعلم الذكي يفكّر في الحل...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompts */}
          {messages.length <= 2 && (
            <div className={`flex shrink-0 gap-1.5 border-t border-slate-100 bg-slate-50/60 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/50 ${publicHomepage ? 'overflow-x-auto' : 'flex-wrap'}`}>
              {quickPrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSend(q)}
                  disabled={isLoading}
                  className={`rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 ${publicHomepage ? 'shrink-0' : ''}`}
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Error Notice */}
          {mediaError && (
            <div className="px-3 py-1 bg-rose-50 text-[11px] font-bold text-rose-700">
              {mediaError}
            </div>
          )}

          {/* Attached Image Preview */}
          {imagePreview && (
            <div className="relative mx-3 mb-2 flex items-center gap-2 rounded-2xl border border-indigo-100 bg-indigo-50/50 p-2 dark:border-slate-800 dark:bg-slate-800/50">
              <img loading="lazy" decoding="async"
                src={imagePreview}
                alt="معاينة"
                className="h-12 w-12 rounded-xl object-cover border"
              />
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                تم تجهيز صورة المسألة للتحليل البصري
              </span>
              <button
                type="button"
                onClick={clearImage}
                className="ms-auto rounded-lg p-1 text-slate-400 hover:text-rose-600"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {/* Input Bar */}
          <div className="border-t border-slate-100 p-3 bg-white rounded-b-3xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-1.5">
              <UnifiedFileInput
                policy={UPLOAD_POLICIES.chatImage}
                inputRef={fileInputRef}
                onFile={({ file }) => void handleImagePick(file)}
                onError={setMediaError}
                hideInlineError
                className="hidden"
              />
              {publicHomepage ? <>{voiceButton}{autoSpeechButton}{uploadButton}</> : <>{uploadButton}{voiceButton}</>}

              <input
                type="text"
                aria-label="سؤالك"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSend()}
                placeholder={isListening ? 'أستمع لصوتك الآن...' : 'اكتب سؤالك أو انطق بالميكروفون...'}
                className="min-w-0 flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-slate-800 focus:border-indigo-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />

              <button
                type="button"
                aria-label="إرسال السؤال"
                onClick={() => handleSend()}
                disabled={isLoading || (!inputValue.trim() && !imageFile)}
                className={`rounded-2xl p-2.5 text-white disabled:opacity-40 ${publicHomepage ? 'bg-[#059669] hover:bg-[#047857]' : 'bg-indigo-600 hover:bg-indigo-700'}`}
              >
                <Send size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
