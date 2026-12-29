import { Award } from 'lucide-react';
import { useTrainerDashboard } from '../TrainerDashboardContext';

export function TrainerSkillsTab() {
  const { overview } = useTrainerDashboard();

  return (
    <div className="mt-6 space-y-6">
      <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs">
        <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
          <Award className="text-indigo-600" size={22} /> شواهد المهارات وأولويات المحتوى
        </h2>
        <p className="text-xs text-slate-500 mt-1">عينة اختبارات المنصة المباشرة خلال آخر 90 يومًا ضمن المواد المسندة إليك؛ لا تتضمن نتائج المدارس أو تشخيصًا للجاهزية.</p>

        {(overview?.skills ?? []).length === 0 ? (
          <div className="mt-6 rounded-2xl border border-slate-100 bg-slate-50 p-6 text-center text-xs font-bold text-slate-500">
            {overview?.skillReleaseStatus==="awaiting_privacy_policy"?"المؤشرات المجمعة محجوبة حتى اعتماد سياسة الخصوصية الإحصائية.":"لا توجد عينة كافية للعرض ضمن نطاق موادك حتى الآن."}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
            {overview!.skills.map((sk) => {
              const pct = Math.round(sk.mastery);
              const known = sk.source === 'platform_direct_exam' && (sk.qualifiedStudents ?? 0) >= 10;
              const badge = 'أداء في العينة';
              return (
                <div key={sk.skillId} className="rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
                  <div className="flex justify-between items-start gap-2">
                    <span className="text-xs font-black text-slate-900">{sk.skillName}</span>
                    <span className="text-[10px] font-bold">{badge}</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs font-black">
                    <span className="text-slate-500">متوسط الأداء الخام ({known ? `${sk.qualifiedStudents} طالب · ${sk.evidenceCount} دليل` : 'عينة غير مثبتة'})</span>
                    <span className={pct < 65 ? 'text-rose-600' : 'text-emerald-700'}>{known ? `${pct}%` : 'غير متاح'}</span>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${pct < 65 ? 'bg-rose-500' : 'bg-emerald-500'}`}
                      style={{ width: `${known ? Math.min(100, Math.max(0, pct)) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
