import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Gift,
  HelpCircle,
  Phone,
  Send,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
} from 'lucide-react';
import { usePublicWhatsAppNumber } from '../../support/usePublicWhatsAppNumber';
import {
  computeSchoolPricingSummary,
  SCHOOL_PRICING_TIERS,
} from './schools-pitch/schoolPricingTiers';
import { SchoolsPitchShowcaseSection } from './schools-pitch/SchoolsPitchShowcaseSection';
import { SchoolsPitchRoiCalculator } from './schools-pitch/SchoolsPitchRoiCalculator';
import { SchoolsPitchProposalForm } from './schools-pitch/SchoolsPitchProposalForm';

export { SCHOOL_PRICING_TIERS };

export function SchoolsPitchPage() {
  const whatsappNumber = usePublicWhatsAppNumber();
  const [studentCount, setStudentCount] = useState<number>(250);
  const [selectedTierId, setSelectedTierId] = useState<string>('tier_excellence');
  const [billingCycle, setBillingCycle] = useState<'annual' | 'term'>('annual');
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const selectedTier = useMemo(
    () => SCHOOL_PRICING_TIERS.find((t) => t.id === selectedTierId) || SCHOOL_PRICING_TIERS[1],
    [selectedTierId],
  );

  const pricingSummary = useMemo(
    () => computeSchoolPricingSummary(selectedTier, studentCount, billingCycle),
    [selectedTier, studentCount, billingCycle],
  );

  const handleApplyToForm = () => {
    const el = document.getElementById('school-proposal-form');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <main data-testid="schools-pitch-page" dir="rtl" className="min-h-screen bg-slate-900 text-slate-100 font-sans selection:bg-indigo-500 selection:text-white">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-emerald-900 via-teal-900 to-indigo-950 border-b border-emerald-500/20 px-4 py-2 text-center text-xs font-bold text-emerald-200">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles size={14} className="text-amber-400" />
          <span>المبادرة الوطنية لتمكين المدارس الرائدة | شراكة معتمدة لرفع مؤشرات قياس ونافس 2026/2027</span>
        </span>
      </div>

      {/* ========================================================================= */}
      {/* 1. HERO SECTION */}
      {/* ========================================================================= */}
      <section className="relative overflow-hidden pt-16 pb-20 md:pt-24 md:pb-28 border-b border-slate-800">
        {/* Ambient lighting glow */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[450px] bg-gradient-to-tr from-indigo-600/20 via-emerald-600/15 to-transparent blur-3xl pointer-events-none -z-0" />

        <div className="max-w-6xl mx-auto px-4 relative z-10 text-center">
          {/* Badge */}
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-black text-emerald-400 mb-6 shadow-xs">
            <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>🇸🇦 حلول متكاملة لمدارس التعليم العام، الأهلية، والعالمية بالمملكة</span>
          </div>

          {/* Main Title */}
          <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black text-white tracking-tight leading-tight sm:leading-tight">
            اصنع الفارق في نتائج طلابك وتصدّر
            <br />
            <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 bg-clip-text text-transparent">
              لوائح التميز في اختبارات قياس ونافس
            </span>
          </h1>

          {/* Subtitle */}
          <p className="mt-6 max-w-3xl mx-auto text-base sm:text-xl font-bold leading-relaxed text-slate-300">
            منظومة رقمية متكاملة تمنح مدرستك هوية مستقلة كاملة (شعار المدرسة، والشهادات المعتمدة، ولوحة تحكم المدير)،
            مع أحدث أدوات الذكاء الاصطناعي: توليد الاختبارات من PDF بضغطة زر، المعلم السقراطي الناطق، والربط السلس مع شيتات نظام نور.
          </p>

          {/* Action CTAs */}
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={handleApplyToForm}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-slate-950 font-black px-7 py-4 text-base shadow-xl hover:shadow-emerald-500/25 transition-all transform hover:-translate-y-0.5 cursor-pointer"
            >
              <Send size={18} />
              <span>طلب عرض سعر رسمي وتجربة للمدرسة</span>
            </button>
            <a
              href="#roi-calculator"
              className="inline-flex items-center gap-2 rounded-2xl bg-slate-800/80 hover:bg-slate-700/80 text-white font-black px-6 py-4 text-base border border-slate-700 hover:border-slate-600 transition-all cursor-pointer"
            >
              <Calculator size={18} className="text-cyan-400" />
              <span>حاسبة العائد والتوفير المالي (ROI)</span>
            </a>
          </div>

          {/* Trust stats counter bar */}
          <div className="mt-16 grid grid-cols-2 md:grid-cols-4 gap-4 max-w-4xl mx-auto">
            <div className="rounded-2xl border border-slate-800 bg-slate-800/40 backdrop-blur-xs p-4 text-center">
              <div className="text-2xl sm:text-3xl font-black text-emerald-400">+9.4 درجات</div>
              <div className="text-xs font-bold text-slate-400 mt-1">متوسط ارتفاع درجات الطلاب</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-800/40 backdrop-blur-xs p-4 text-center">
              <div className="text-2xl sm:text-3xl font-black text-cyan-400">+45 مدرسة</div>
              <div className="text-xs font-bold text-slate-400 mt-1">شريكة في مدن المملكة</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-800/40 backdrop-blur-xs p-4 text-center">
              <div className="text-2xl sm:text-3xl font-black text-amber-400">100% متوافق</div>
              <div className="text-xs font-bold text-slate-400 mt-1">مع نظام نور ومؤشرات قياس</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-800/40 backdrop-blur-xs p-4 text-center">
              <div className="text-2xl sm:text-3xl font-black text-purple-400">3 دقائق</div>
              <div className="text-xs font-bold text-slate-400 mt-1">وقت استيراد فصول المدرسة كاملة</div>
            </div>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 2. INTERACTIVE FEATURE SHOWCASE (VClasses AI + Socratic Chalkboard + White-Label + Noor) */}
      {/* ========================================================================= */}
      {/* ========================================================================= */}
      {/* 2. INTERACTIVE TECHNOLOGY SHOWCASE */}
      {/* ========================================================================= */}
      <SchoolsPitchShowcaseSection />

      {/* ========================================================================= */}
      {/* 3. PACKAGES MATRIX SECTION */}
      {/* ========================================================================= */}
      <section className="py-20 bg-slate-950 border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center max-w-3xl mx-auto">
            <span className="text-xs font-black text-indigo-400 uppercase tracking-wider">
              مرونة تامة في العقود والمسارات والموديولات
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-white mt-2">
              باقات المدارس المعتمدة وفق احتياج كل صرح تعليمي
            </h2>
            <p className="text-sm sm:text-base font-bold text-slate-400 mt-3">
              اختر الباقة المناسبة لمدرستك، أو صمم عقداً مخصصاً يلبي كافة تطلعات طلابك وهيئتك التعليمية.
            </p>
          </div>

          <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {SCHOOL_PRICING_TIERS.map((tier) => {
              const isSelected = selectedTierId === tier.id;
              return (
                <div
                  key={tier.id}
                  onClick={() => setSelectedTierId(tier.id)}
                  className={`relative rounded-3xl border p-6 flex flex-col justify-between transition-all cursor-pointer ${
                    isSelected
                      ? `${tier.border} ${tier.bg} shadow-2xl scale-[1.02]`
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                  }`}
                >
                  {tier.isPopular && (
                    <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-indigo-500 to-purple-600 px-3.5 py-1 text-[11px] font-black text-white shadow-md">
                      {tier.badge}
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-slate-400">{tier.badge}</span>
                      {isSelected && (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-white">
                          <Check size={12} />
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg font-black text-white mt-3">{tier.name}</h3>
                    <p className="text-xs font-bold text-slate-400 mt-2 leading-relaxed">{tier.tagline}</p>

                    <div className="mt-5 border-t border-slate-800 pt-4">
                      <div className="text-xs font-bold text-slate-400">المسارات المرخصة:</div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {tier.paths.map((p, idx) => (
                          <span
                            key={idx}
                            className="inline-block rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-bold text-slate-300"
                          >
                            {p}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-4 border-t border-slate-800 pt-3">
                      <div className="text-xs font-bold text-slate-400 mb-2">أبرز المزايا والموديولات:</div>
                      <ul className="space-y-1.5 text-xs font-bold text-slate-300">
                        {tier.modules.slice(0, 4).map((mod, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <Check size={13} className="text-emerald-400 shrink-0 mt-0.5" />
                            <span className="leading-snug">{mod}</span>
                          </li>
                        ))}
                        {tier.modules.length > 4 && (
                          <li className="text-[11px] text-indigo-400 font-bold">
                            + {tier.modules.length - 4} مزايا إضافية متقدمة
                          </li>
                        )}
                      </ul>
                    </div>
                  </div>

                  <div className="mt-6 pt-4 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedTierId(tier.id);
                        handleApplyToForm();
                      }}
                      className={`w-full py-2.5 rounded-xl text-xs font-black transition-all ${
                        isSelected
                          ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-md'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                      }`}
                    >
                      {isSelected ? 'الباقة المحددة في الحسبة ✓' : 'اختيار هذه الباقة'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 4. INTERACTIVE SCHOOL SEAT & ROI CALCULATOR */}
      {/* ========================================================================= */}
      {/* ========================================================================= */}
      {/* 4. INTERACTIVE SCHOOL ROI & PRICING CALCULATOR */}
      {/* ========================================================================= */}
      <SchoolsPitchRoiCalculator
        studentCount={studentCount}
        onStudentCountChange={setStudentCount}
        selectedTierId={selectedTierId}
        onSelectedTierChange={setSelectedTierId}
        billingCycle={billingCycle}
        onBillingCycleChange={setBillingCycle}
        pricingSummary={pricingSummary}
        onApplyToForm={handleApplyToForm}
      />

      {/* ========================================================================= */}
      {/* 5 & 6. B2B SCHOOL LEAD CAPTURE & SUCCESS CONFIRMATION MODAL */}
      {/* ========================================================================= */}
      <SchoolsPitchProposalForm
        selectedTier={selectedTier}
        studentCount={studentCount}
        pricingSummary={pricingSummary}
        whatsappNumber={whatsappNumber}
      />

      {/* ========================================================================= */}
      {/* 7. FAQ SECTION FOR PRINCIPALS */}
      {/* ========================================================================= */}
      <section className="py-20 bg-slate-900 border-b border-slate-800">
        <div className="max-w-4xl mx-auto px-4">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs font-black text-indigo-400 uppercase tracking-wider">
              إجابات شاملة لمدراء ومشرفي المدارس
            </span>
            <h2 className="text-2xl sm:text-3xl font-black text-white mt-2">
              الأسئلة الشائعة حول شراكة المدارس
            </h2>
          </div>

          <div className="space-y-4">
            {[
              {
                q: 'كيف يتم تفعيل حسابات الطلاب والفصول في المدرسة؟',
                a: 'بكل سهولة وبدون أي مجهود يدوي، يمكنك تصدير شيت إكسل الطلاب من نظام "نور" ورفعه مباشرة إلى لوحة تحكم المدير، ليقوم النظام في أقل من 3 دقائق بإنشاء حسابات الطلاب وتوزيعهم على فصولهم وتزويدهم بأكواد دخول فورية.',
              },
              {
                q: 'هل تظهر هويتنا وشعار مدرستنا على المنصة والشهادات؟',
                a: 'نعم، في باقتي "التميز الأكاديمي" و"المدرسة الذكية VIP"، يتم تفعيل نظام العلامة البيضاء (White-Label)؛ حيث يظهر شعار المدرسة واسمها الرسمي في حسابات الطلاب والمعلمين، وتُطبع شهادات التكريم الملكية حاملة لشعار مدرستك وتوقيع المدير مع رمز QR للتحقق.',
              },
              {
                q: 'ماذا لو رغب طالب في شراء مسار لم تشترك فيه المدرسة؟',
                a: 'تدعم المنصة نموذج "الوصول الهجين المتراكم"؛ يحصل الطالب مجاناً على كافة المسارات التي رخصتها مدرسته، وإذا رغب في دراسة مسار إضافي أو ترقية حسابه لعضوية فردية، يمكنه الشراء مباشرة دون أي تعارض مع عضويته المدرسية.',
              },
              {
                q: 'كيف نتحكم في استهلاك الذكاء الاصطناعي (AI Quotas) للمعلمين والطلاب؟',
                a: 'توفر لوحة المدير حوكمة صارمة لحصص الذكاء الاصطناعي؛ حيث يستطيع المدير تحديد عدد مرات استخدام المعلم لتوليد الاختبارات من PDF، وتحديد حصص الأسئلة السقراطية اليومية للطلاب، مع تتبع دقيق لبيانات الاستخدام في الزمن الحقيقي.',
              },
              {
                q: 'هل تقدمون تدريباً ودعماً فنياً للمعلمين والإدارة المدرسية؟',
                a: 'نعم، يتضمن كل عقد ورشة تدريبية تفاعلية عن بعد مدتها 45 دقيقة للهيئة التعليمية، مع دليل مصور فوري، ومستشار دعم فني مخصص عبر الواتساب والهاتف متاح طوال أيام الأسبوع لمتابعة أي استفسار.',
              },
            ].map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={idx}
                  className="rounded-2xl border border-slate-800 bg-slate-950 overflow-hidden transition-all"
                >
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full p-5 text-right flex items-center justify-between text-xs sm:text-sm font-black text-white hover:text-emerald-400 transition-colors cursor-pointer"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      size={18}
                      className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180 text-emerald-400' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 pt-1 text-xs sm:text-sm font-bold text-slate-300 leading-relaxed border-t border-slate-800/60">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 8. BOTTOM CONVERSION CTA BANNER */}
      {/* ========================================================================= */}
      <section className="py-16 bg-gradient-to-r from-emerald-950 via-slate-900 to-indigo-950 border-t border-slate-800">
        <div className="max-w-4xl mx-auto px-4 text-center space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-1.5 text-xs font-black text-emerald-400">
            <Trophy size={16} />
            <span>انضم لأكثر من 45 مدرسة رائدة في المملكة</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-black text-white">
            جاهزون لنقل مدرستك إلى صدارة مدارس المملكة؟
          </h2>

          <p className="text-sm font-bold text-slate-300 max-w-xl mx-auto">
            احصل على عرض سعر مخصص ونسخة تجريبية حية لفصول مدرستك ومعلميك دون أي التزام مسبق.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <button
              onClick={handleApplyToForm}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black px-8 py-4 text-sm shadow-xl transition-all cursor-pointer"
            >
              <Send size={16} />
              <span>ابدأ الآن - طلب عرض سعر وتجربة للمدرسة</span>
            </button>
          </div>
        </div>
      </section>
    </main>
  );
}
