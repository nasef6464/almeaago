import { Calendar, Users } from 'lucide-react';
import {
  formatSchoolMoney,
  SCHOOL_PRICING_TIERS,
  type SchoolPricingSummary,
} from './schoolPricingTiers';

interface SchoolsPitchRoiCalculatorProps {
  studentCount: number;
  onStudentCountChange: (count: number) => void;
  selectedTierId: string;
  onSelectedTierChange: (tierId: string) => void;
  billingCycle: 'annual' | 'term';
  onBillingCycleChange: (cycle: 'annual' | 'term') => void;
  pricingSummary: SchoolPricingSummary;
  onApplyToForm: () => void;
}

export function SchoolsPitchRoiCalculator({
  studentCount,
  onStudentCountChange,
  selectedTierId,
  onSelectedTierChange,
  billingCycle,
  onBillingCycleChange,
  pricingSummary,
  onApplyToForm,
}: SchoolsPitchRoiCalculatorProps) {
  return (
    <section id="roi-calculator" className="py-20 bg-slate-900 border-b border-slate-800">
      <div className="max-w-5xl mx-auto px-4">
        <div className="text-center max-w-3xl mx-auto">
          <span className="text-xs font-black text-cyan-400 uppercase tracking-wider">
            حاسبة الاستثمار والعائد المالي (School ROI Calculator)
          </span>
          <h2 className="text-2xl sm:text-4xl font-black text-white mt-2">
            احسب تكلفة مدرستك وقيمة التوفير المالي فوراً
          </h2>
          <p className="text-sm sm:text-base font-bold text-slate-400 mt-2">
            حرك مؤشر المقاعد لتحديد عدد الطلاب ومشاهدة التكلفة السنوية المباشرة وحجم الوفر المحقق.
          </p>
        </div>

        <div className="mt-12 rounded-3xl border border-slate-700 bg-slate-950 p-6 sm:p-10 shadow-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-7 space-y-6">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-black text-white flex items-center gap-2">
                    <Users size={18} className="text-emerald-400" />
                    <span>عدد طلاب المدرسة المراد تسجيلهم:</span>
                  </label>
                  <span className="text-2xl font-black text-emerald-400 font-mono">
                    {studentCount} <span className="text-xs text-slate-400 font-sans">طالب</span>
                  </span>
                </div>

                <input
                  data-testid="roi-student-slider"
                  type="range"
                  min="50"
                  max="2000"
                  step="25"
                  value={studentCount}
                  onChange={(e) => onStudentCountChange(Number(e.target.value))}
                  className="w-full h-3 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                />

                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-bold text-slate-400">
                  <span>خيارات سريعة:</span>
                  {[100, 250, 500, 1000, 1500].map((num) => (
                    <button
                      key={num}
                      data-testid={`roi-preset-${num}`}
                      type="button"
                      onClick={() => onStudentCountChange(num)}
                      className={`px-2.5 py-1 rounded-lg border text-xs font-black transition-all cursor-pointer ${
                        studentCount === num
                          ? 'bg-emerald-600 text-white border-emerald-500'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      {num} طالب
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-sm font-black text-white block mb-2">
                  الباقة المختارة للحسبة:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {SCHOOL_PRICING_TIERS.map((tier) => (
                    <button
                      key={tier.id}
                      data-testid={`roi-tier-${tier.id}`}
                      type="button"
                      onClick={() => onSelectedTierChange(tier.id)}
                      className={`p-3 rounded-xl border text-right transition-all cursor-pointer ${
                        selectedTierId === tier.id
                          ? 'bg-indigo-600 text-white border-indigo-400 shadow-md'
                          : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-black truncate">{tier.name}</div>
                      <div className="text-[10px] opacity-80 mt-1">{tier.badge}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-slate-900 border border-slate-800 p-3">
                <div className="flex items-center gap-2">
                  <Calendar size={18} className="text-amber-400" />
                  <div>
                    <div className="text-xs font-black text-white">فترة العقد المالي</div>
                    <div className="text-[11px] text-emerald-400 font-bold">
                      خصم سنوي إضافي 15% عند التعاقد للعام الدراسي كاملاً
                    </div>
                  </div>
                </div>
                <div className="flex rounded-xl bg-slate-950 p-1 border border-slate-800">
                  <button
                    type="button"
                    onClick={() => onBillingCycleChange('annual')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                      billingCycle === 'annual'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    سنوي (موصى به)
                  </button>
                  <button
                    type="button"
                    onClick={() => onBillingCycleChange('term')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                      billingCycle === 'term'
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    فصلي
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl bg-gradient-to-br from-indigo-950/70 via-slate-900 to-emerald-950/50 border border-indigo-500/30 p-6 text-center space-y-4 shadow-xl">
              <span className="inline-block rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-3 py-1 text-xs font-black">
                تقدير العرض المالي المعتمد
              </span>

              <div>
                <div className="text-xs font-bold text-slate-400">التكلفة السنوية التقديرية للطالب:</div>
                <div className="text-4xl font-black text-white font-mono mt-1">
                  {formatSchoolMoney(pricingSummary.pricePerStudent)}
                  <span className="text-xs font-sans text-slate-400"> / طالب / سنة</span>
                </div>
              </div>

              <div className="border-t border-slate-800 pt-3">
                <div className="text-xs font-bold text-slate-400">إجمالي استثمار العقد التقديري:</div>
                <div className="text-2xl font-black text-emerald-400 font-mono mt-1">
                  {formatSchoolMoney(pricingSummary.totalContract)}
                </div>
              </div>

              <div className="rounded-xl bg-emerald-950/50 border border-emerald-800/50 p-3 text-xs text-emerald-200 font-bold space-y-1">
                <div className="flex justify-between">
                  <span>قيمة التوفير مقارنة بالاشتراكات الفردية:</span>
                  <span className="font-mono text-emerald-300 font-black">
                    {formatSchoolMoney(pricingSummary.totalSavings)}
                  </span>
                </div>
                <div className="flex justify-between text-amber-300">
                  <span>نسبة الوفر المحققة لأولياء الأمور:</span>
                  <span className="font-mono font-black">{pricingSummary.savingsPercent}% توفير</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onApplyToForm}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs shadow-lg transition-all cursor-pointer"
              >
                اعتماد هذه الحسبة في نموذج العرض 🚀
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
