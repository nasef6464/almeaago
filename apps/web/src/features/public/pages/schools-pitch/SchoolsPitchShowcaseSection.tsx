import { useEffect, useState } from 'react';
import {
  Award,
  Bot,
  BrainCircuit,
  Building2,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Mic,
  Sparkles,
  Trophy,
  Volume2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

type ShowcaseTab = 'ai_exam' | 'socratic_board' | 'royal_cert' | 'noor_dashboard';

export function SchoolsPitchShowcaseSection() {
  const [activeShowcaseTab, setActiveShowcaseTab] = useState<ShowcaseTab>('ai_exam');
  const [isPlayingSocraticAudio, setIsPlayingSocraticAudio] = useState(false);
  const [socraticStep, setSocraticStep] = useState(1);

  useEffect(() => {
    return () => {
      window.speechSynthesis?.cancel();
    };
  }, []);

  const handleSocraticStepChange = (newStep: number) => {
    if (isPlayingSocraticAudio) {
      setIsPlayingSocraticAudio(false);
      window.speechSynthesis?.cancel();
    }
    setSocraticStep(newStep);
  };

  const toggleSocraticAudio = () => {
    if (isPlayingSocraticAudio) {
      setIsPlayingSocraticAudio(false);
      window.speechSynthesis?.cancel();
    } else {
      setIsPlayingSocraticAudio(true);
      if ('speechSynthesis' in window) {
        const textToSpeak =
          socraticStep === 1
            ? 'أهلاً بك يا بطل. لنبدأ بتحليل المعادلة الرياضية. ما هي العوامل المشتركة التي تراها في البسط؟'
            : socraticStep === 2
            ? 'ممتاز جداً! بما أن البسط هو فرق بين مربعين، كيف يمكننا تحليله رياضياً؟'
            : 'أحسنت صنعاً! باختصار العامل المشترك مع المقام، يتبقى لدينا الحل النهائي.';
        const utterance = new SpeechSynthesisUtterance(textToSpeak);
        utterance.lang = 'ar-SA';
        utterance.rate = 0.95;
        utterance.onend = () => setIsPlayingSocraticAudio(false);
        utterance.onerror = () => {
          setTimeout(() => setIsPlayingSocraticAudio(false), 5000);
        };
        window.speechSynthesis.speak(utterance);
      } else {
        setTimeout(() => setIsPlayingSocraticAudio(false), 3000);
      }
    }
  };

  return (
    <section className="py-20 bg-slate-900 border-b border-slate-800">
      <div className="max-w-6xl mx-auto px-4">
        <div className="text-center max-w-3xl mx-auto">
          <span className="text-xs font-black text-emerald-400 uppercase tracking-wider">
            تقنيات حصرية تُحدث ثورة في إدارة التعلم المدرسي
          </span>
          <h2 className="text-2xl sm:text-4xl font-black text-white mt-2">
            أدوات ذكية متطورة صُممت خصيصاً للمدير والمعلم والطالب
          </h2>
          <p className="text-sm sm:text-base font-bold text-slate-400 mt-3">
            استكشف المزايا الحصرية التي تجعل منصة المئة الخيار الأول للمدارس الطامحة لتصدر مؤشرات الأداء الوطني.
          </p>
        </div>

        {/* Showcase Tabs Switcher */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-2 p-1.5 rounded-2xl bg-slate-800/80 border border-slate-700 max-w-3xl mx-auto">
          <button
            onClick={() => setActiveShowcaseTab('ai_exam')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
              activeShowcaseTab === 'ai_exam'
                ? 'bg-emerald-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bot size={16} />
            <span>توليد اختبارات من PDF (AI)</span>
          </button>
          <button
            onClick={() => setActiveShowcaseTab('socratic_board')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
              activeShowcaseTab === 'socratic_board'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BrainCircuit size={16} />
            <span>السبورة السقراطية الناطقة</span>
          </button>
          <button
            onClick={() => setActiveShowcaseTab('royal_cert')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
              activeShowcaseTab === 'royal_cert'
                ? 'bg-amber-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Award size={16} />
            <span>شعار مدرستك وشهادات التكريم</span>
          </button>
          <button
            onClick={() => setActiveShowcaseTab('noor_dashboard')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition-all cursor-pointer ${
              activeShowcaseTab === 'noor_dashboard'
                ? 'bg-cyan-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileSpreadsheet size={16} />
            <span>تكامل نور ولوحة المدير</span>
          </button>
        </div>

        {/* Tab 1: AI PDF Exam Generator */}
        {activeShowcaseTab === 'ai_exam' && (
          <div className="mt-10 rounded-3xl border border-emerald-500/30 bg-slate-950/80 p-6 sm:p-8 backdrop-blur-md">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-black">
                  <Sparkles size={14} />
                  <span>مماثل لمنظومة VClasses العالمية</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white">
                  حوّل ملازم وتجميعات مدرستك الورقية إلى اختبارات إلكترونية تفاعلية في ثوانٍ
                </h3>
                <p className="text-xs sm:text-sm font-bold text-slate-300 leading-relaxed">
                  وفر على المعلمين عشرات ساعات الطباعة وإدخال الأسئلة. ارفع ورقة الأسئلة أو ملف PDF،
                  ليقوم الذكاء الاصطناعي باستخراج الأسئلة، الخيارات، صيغ الرياضيات KaTeX، ونموذج الإجابة بدقة متناهية.
                </p>
                <ul className="space-y-2 text-xs font-bold text-slate-300">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <span>استخراج دقيق للكسور والمعادلات الرياضية بصيغ LaTeX / KaTeX المعتمدة.</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <span>توليد تلقائي لصعوبة السؤال، والتصنيف المهاري، والشرح التوضيحي.</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <span>إمكانية نشر الاختبار فوراً لفصول المدرسة أو تصديره إلى صيغة PDF مطبوعة.</span>
                  </li>
                </ul>
              </div>

              <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                    <FileText size={16} className="text-emerald-400" />
                    <span>ورقة_تجميعات_القدرات_النموذج_أ.pdf</span>
                  </div>
                  <span className="text-[11px] font-black bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full">
                    تم الاستخراج بالذكاء الاصطناعي ✓
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <div className="flex justify-between text-xs font-black text-slate-400 mb-2">
                      <span>السؤال الأول (جبر وتحليل):</span>
                      <span className="text-amber-400">قدرات كمي - المستوى المتقدم</span>
                    </div>
                    <p className="text-sm font-bold text-white leading-relaxed">
                      إذا كانت س² - ص² = ٤٨ ، وكانت (س + ص) = ١٢ ، فما قيمة (س - ص) ؟
                    </p>
                    <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {['أ) ٢', 'ب) ٤ (الإجابة الصحيحة)', 'ج) ٦', 'د) ٨'].map((opt, i) => (
                        <div
                          key={i}
                          className={`p-2 rounded-lg text-xs font-black text-center ${
                            i === 1
                              ? 'bg-emerald-600/30 border border-emerald-500 text-emerald-300'
                              : 'bg-slate-900 border border-slate-800 text-slate-400'
                          }`}
                        >
                          {opt}
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 rounded-lg bg-emerald-950/40 border border-emerald-800/40 p-2.5 text-xs text-emerald-200 font-bold">
                      💡 <strong>الشرح النموذجي:</strong> المقدار س² - ص² = (س - ص)(س + ص) = ٤٨. بقسمة ٤٨ على ١٢ = ٤.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Socratic Voice Whiteboard */}
        {activeShowcaseTab === 'socratic_board' && (
          <div className="mt-10 rounded-3xl border border-indigo-500/30 bg-slate-950/80 p-6 sm:p-8 backdrop-blur-md">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 text-xs font-black">
                  <Mic size={14} />
                  <span>المعلم السقراطي الناطق بالعربية</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white">
                  معلم افتراضي خاص لكل طالب في مدرستك يشرح الحل خطوة بخطوة بالصوت والسبورة
                </h3>
                <p className="text-xs sm:text-sm font-bold text-slate-300 leading-relaxed">
                  بدلاً من إعطاء الطالب الحل الجاهز الذي ينساه سريعاً، يوجهه المعلم الذكي بالأسئلة التوجيهية السقراطية،
                  ويكتب الخطوات على السبورة التفاعلية متزامنة مع الصوت العربي الفصيح.
                </p>
                <div className="pt-2">
                  <button
                    data-testid="socratic-audio-toggle"
                    onClick={toggleSocraticAudio}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black px-5 py-3 text-xs shadow-lg transition-all cursor-pointer"
                  >
                    <Volume2 size={16} className={isPlayingSocraticAudio ? 'animate-bounce text-amber-300' : ''} />
                    <span>{isPlayingSocraticAudio ? 'إيقاف الشرح الصوتي' : 'استمع لتفاعل المعلم السقراطي 🔊'}</span>
                  </button>
                </div>
              </div>

              <div className="lg:col-span-7 bg-slate-950 border border-indigo-900/50 rounded-2xl p-5 shadow-2xl relative overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-indigo-400">
                    <BrainCircuit size={16} />
                    <span>سبورة الشرح الذكي - الأسلوب السقراطي التفاعلي</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleSocraticStepChange(Math.max(1, socraticStep - 1))}
                      disabled={socraticStep === 1}
                      className="px-2 py-1 rounded bg-slate-800 text-xs text-slate-300 disabled:opacity-40"
                    >
                      السابق
                    </button>
                    <span className="text-xs font-black text-amber-400">خطوة {socraticStep} من 3</span>
                    <button
                      onClick={() => handleSocraticStepChange(Math.min(3, socraticStep + 1))}
                      disabled={socraticStep === 3}
                      className="px-2 py-1 rounded bg-slate-800 text-xs text-slate-300 disabled:opacity-40"
                    >
                      التالي
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-900 border border-slate-800 p-5 min-h-[180px] flex flex-col justify-between">
                  <div>
                    <div className="text-xs font-black text-amber-400 mb-1">
                      {socraticStep === 1
                        ? 'الخطوة 1: استكشاف البنية والمعطيات'
                        : socraticStep === 2
                        ? 'الخطوة 2: تحليل الفرق بين المربعين'
                        : 'الخطوة 3: التبسيط والوصول للناتج النهائي'}
                    </div>
                    <p className="text-sm font-bold text-slate-200 leading-relaxed">
                      {socraticStep === 1 &&
                        '«ما هي العلاقة بين المقدار (س² - ص²) والمقدارين (س - ص) و (س + ص)؟ تذكّر قانون المتطابقات الشهيرة.»'}
                      {socraticStep === 2 &&
                        '«ممتاز! قانون الفرق بين المربعين: س² - ص² = (س - ص)(س + ص). لدينا س² - ص² = ٤٨ و (س + ص) = ١٢.»'}
                      {socraticStep === 3 &&
                        '«إذاً: ١٢ × (س - ص) = ٤٨. بالقسمة على ١٢ نجد أن (س - ص) = ٤ مباشرة. أحسنت الاستنتاج!»'}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
                    <span className="flex items-center gap-1.5">
                      <Bot size={14} className="text-indigo-400" />
                      <span>نظام التوجيه السقراطي الصوتي مفعل</span>
                    </span>
                    <span className="font-mono text-emerald-400">KaTeX Active ✓</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 3: Royal Certificate & School White-Label */}
        {activeShowcaseTab === 'royal_cert' && (
          <div className="mt-10 rounded-3xl border border-amber-500/30 bg-slate-950/80 p-6 sm:p-8 backdrop-blur-md">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-black">
                  <Trophy size={14} />
                  <span>الهوية المدرسية الحصرية (White-Label)</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white">
                  شعار مدرستك يتصدر المنصة، وشهادات تفوق ملكية فورية برمز QR مشفر للتحقق
                </h3>
                <p className="text-xs sm:text-sm font-bold text-slate-300 leading-relaxed">
                  عزز ولاء وفخر طلابك وأولياء الأمور بمدرستهم. عند إتمام كل دورة أو اختبار محاكاة،
                  يتم إصدار شهادة إتقان ملكية تحمل شعار مدرستك الرسمي، اسم المدير، ورقم توثيق رسمي يمكن مسحه بالجوال.
                </p>
                <div className="space-y-2 text-xs font-bold text-slate-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-amber-400" />
                    <span>ظهور شعار المدرسة المعتمد في ترويسة الطالب والمعلم.</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-amber-400" />
                    <span>إمكانية طباعة الشهادات بدقة فائقة 300DPI لحفلات التكريم المدرسية.</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 bg-gradient-to-b from-amber-950/40 to-slate-950 border-2 border-amber-500/40 rounded-2xl p-6 shadow-2xl relative text-center">
                <div className="border border-amber-400/30 rounded-xl p-5 bg-slate-900/90">
                  <div className="flex items-center justify-between mb-4 border-b border-amber-500/20 pb-3">
                    <div className="text-right">
                      <div className="text-xs font-black text-amber-300">المملكة العربية السعودية</div>
                      <div className="text-[11px] font-bold text-slate-400">مجمع مدارس الأندلس الأهلية الرائدة</div>
                    </div>
                    <div className="w-12 h-12 rounded-full border border-amber-400 bg-amber-500/20 flex items-center justify-center text-amber-300 font-black text-xs">
                      شعارك
                    </div>
                  </div>

                  <h4 className="text-lg font-black text-amber-200">شهادة تقدير وإتقان أكاديمي</h4>
                  <p className="text-xs text-slate-300 mt-2">
                    تشهد إدارة المدرسة بأن الطالب المتميز: <strong className="text-white">سعود بن فيصل العتيبي</strong>
                    <br />
                    قد أتم بنجاح متطلبات: <strong className="text-amber-300">المحاكاة الشاملة لاختبار القدرات العامة</strong>
                    <br />
                    بمعدل تفوق قدره: <strong className="text-emerald-400 font-mono text-sm">٩٦.٥%</strong>
                  </p>

                  <div className="mt-5 flex items-center justify-between border-t border-amber-500/20 pt-3">
                    <div className="text-right text-[11px] text-slate-400">
                      <div>مدير المدرسة: أ. عبدالعزيز القحطاني</div>
                      <div className="font-mono text-[10px] text-amber-400">REF: ALM-SCH-2026-9812</div>
                    </div>
                    <div className="bg-white p-1 rounded-md shadow-xs">
                      <QRCodeSVG value="https://almeaa.net/verify/ALM-SCH-2026-9812" size={44} />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Noor Integration & Director Dashboard */}
        {activeShowcaseTab === 'noor_dashboard' && (
          <div className="mt-10 rounded-3xl border border-cyan-500/30 bg-slate-950/80 p-6 sm:p-8 backdrop-blur-md">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-black">
                  <FileSpreadsheet size={14} />
                  <span>تكامل فوري بدون أي مجهود يدوي</span>
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white">
                  استيراد شيت إكسل نظام نور بضغطة زر واحدة وتوزيع الطلاب على فصولهم فوراً
                </h3>
                <p className="text-xs sm:text-sm font-bold text-slate-300 leading-relaxed">
                  لا داعي لإدخال بيانات الطلاب يدوياً. قم بتحميل شيت الطلاب من نظام نور الوزاري،
                  وارفعه للمنصة ليقوم النظام بإنشاء حساباتهم، وتعيينهم لفصولهم، وتزويد المعلمين والمدير برادار تشخيصي فوري.
                </p>
                <div className="space-y-2 text-xs font-bold text-slate-300">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-cyan-400" />
                    <span>توليد أكواد دخول تلقائية للطلاب أو ربط بحسابات البريد الوزاري.</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-cyan-400" />
                    <span>رادار تشخيص الفجوات المهارية لكل فصل لمساعدة المشرفين التربويين.</span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-2xl">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3 mb-4">
                  <div className="flex items-center gap-2 text-xs font-black text-cyan-400">
                    <Building2 size={16} />
                    <span>لوحة تحكم مدير المدرسة | الفصل الدراسي الثاني</span>
                  </div>
                  <span className="text-[11px] font-bold text-slate-400">محدث الآن</span>
                </div>

                <div className="grid grid-cols-3 gap-3 mb-4">
                  <div className="rounded-xl bg-slate-950 p-3 text-center border border-slate-800">
                    <div className="text-xl font-black text-white">٣٨٠</div>
                    <div className="text-[11px] font-bold text-slate-400">إجمالي طلاب المدرسة</div>
                  </div>
                  <div className="rounded-xl bg-slate-950 p-3 text-center border border-slate-800">
                    <div className="text-xl font-black text-emerald-400">٩١.٤%</div>
                    <div className="text-[11px] font-bold text-slate-400">متوسط إنجاز المقررات</div>
                  </div>
                  <div className="rounded-xl bg-slate-950 p-3 text-center border border-slate-800">
                    <div className="text-xl font-black text-cyan-400">١٢ فصلاً</div>
                    <div className="text-[11px] font-bold text-slate-400">فصول ذكية نشطة</div>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-950 p-3 border border-slate-800 text-xs">
                  <div className="font-black text-slate-300 mb-2">مقارنة فصول الثالث ثانوي في اختبار محاكاة القدرات:</div>
                  <div className="space-y-2">
                    <div>
                      <div className="flex justify-between text-[11px] font-bold text-slate-400 mb-1">
                        <span>فصل ٣/١ (علمي)</span>
                        <span className="text-emerald-400 font-black">٨٩% متوسط</span>
                      </div>
                      <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                        <div className="bg-emerald-500 h-full rounded-full" style={{ width: '89%' }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] font-bold text-slate-400 mb-1">
                        <span>فصل ٣/٢ (علمي)</span>
                        <span className="text-indigo-400 font-black">٨٤% متوسط</span>
                      </div>
                      <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                        <div className="bg-indigo-500 h-full rounded-full" style={{ width: '84%' }} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
