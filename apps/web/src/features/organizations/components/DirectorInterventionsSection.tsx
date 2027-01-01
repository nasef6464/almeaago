import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRightLeft, Loader2 } from 'lucide-react';
import type { TaxonomySubject } from '../../content/api/content-types';
import type { SchoolIntervention,InterventionStatus } from '../../learning/api/learning-client';
import { interventionEvidenceSummary } from '../../learning/utils/interventionEvidence';
import { InterventionSchedulePreview } from '../../learning/components/InterventionSchedulePreview';
import type { DirectorStudent, SchoolClass } from '../api/organizations-client';

interface DirectorInterventionsSectionProps {
  schoolId: string;
  interventions: SchoolIntervention[];
  interventionsLoading: boolean;
  interventionsError: string;
  status:InterventionStatus; page:number; hasMore:boolean; onStatusChange:(status:InterventionStatus)=>void; onPageChange:(page:number)=>void;
  students: DirectorStudent[];
  classes: SchoolClass[];
  subjects: TaxonomySubject[];
  canMoveClass: boolean;
  canManage:boolean;
  onReload: () => void;
  onMoveStudent: (studentId: string, classId: string) => Promise<void>;
}

export function DirectorInterventionsSection({
  schoolId,
  interventions,
  interventionsLoading,
  interventionsError,
  status,page,hasMore,onStatusChange,onPageChange,
  students,
  classes,
  subjects,
  canMoveClass,canManage,
  onReload,
  onMoveStudent,
}: DirectorInterventionsSectionProps) {
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferStudent, setTransferStudent] = useState<DirectorStudent | null>(null);
  const [transferTargetClassId, setTransferTargetClassId] = useState('');

  return (
    <section aria-label="مركز التدخلات العلاجية" className="mt-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-5 rounded-3xl border shadow-sm">
        <div>
          <span className="text-xs font-black text-amber-600 flex items-center gap-1.5">
            <AlertTriangle size={14} /> خطط المعالجة الأكاديمية
          </span>
          <h2 className="text-xl font-black text-slate-900 mt-1">مركز التدخلات العلاجية ونقل الطلاب</h2>
          <p className="text-xs text-slate-500 mt-0.5">متابعة خطط التدخل المعتمدة من الخادم ونقل الطلاب بين الفصول مع تحديث العضوية فورًا</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {canManage ? (
          <Link
            to={`/school-director-dashboard/interventions?schoolId=${encodeURIComponent(schoolId)}`}
            className="inline-flex min-h-11 items-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-black text-indigo-800 hover:bg-indigo-100"
          >
            إنشاء وقياس التدخلات
          </Link>
        ) : null}
        {canMoveClass && students.length > 0 ? (
          <button
            onClick={() => {
              setTransferStudent(students[0]);
              setTransferTargetClassId(classes[1]?.id || classes[0]?.id || '');
              setShowTransferModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-800"
          >
            <ArrowRightLeft size={14} /> نقل طالب بين الفصول
          </button>
        ) : null}
        </div>
      </div>

      <div className="rounded-3xl border bg-white p-5 shadow-sm sm:p-6">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-black text-slate-900 text-base">خطط التدخل العلاجي المعروضة ({interventions.length})</h3>
          <button
            type="button"
            onClick={onReload}
            className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            تحديث
          </button>
        </div>
        <label className="block text-sm font-bold mb-3">حالة التدخل<select aria-label="حالة التدخل" value={status} onChange={e=>onStatusChange(e.target.value as InterventionStatus)} className="mt-1 min-h-11 rounded-xl border p-2 w-full sm:w-auto"><option value="active">نشط</option><option value="completed">مكتمل</option><option value="cancelled">ملغي</option></select></label>
        <p className="text-xs text-slate-600 mb-3">القياسات وصفية ولا تثبت أن التدخل سبب التغير.</p>
        {interventionsLoading ? (
          <div role="status" className="flex items-center gap-2 py-6 text-xs font-bold text-slate-500">
            <Loader2 size={16} className="animate-spin text-indigo-600" /> جارٍ تحميل خطط التدخل العلاجي…
          </div>
        ) : interventionsError ? (
          <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-700 flex items-center justify-between gap-2">
            <span>{interventionsError}</span>
            <button type="button" onClick={onReload} className="underline">إعادة المحاولة</button>
          </div>
        ) : interventions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center text-xs font-bold text-slate-500">
            لا توجد خطط تدخل علاجي مسجلة لهذه المدرسة حاليًا.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {interventions.map((item) => {
              const st = students.find((s) => s.studentId === item.studentId);
              const clsName = classes.find((c) => c.id === item.classId)?.name || st?.className || 'الفصل الدراسي';
              const subName = subjects.find((s) => s.id === item.subjectId)?.name || 'المادة الدراسية';
              const evidence=interventionEvidenceSummary(item.baseline,item.outcome,item.minimumEvidence);
              const statusLabel = item.status === 'completed' ? 'مكتمل' : item.status === 'cancelled' ? 'ملغي' : 'نشط';
              return (
                <div key={item.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between py-3 gap-2">
                  <div>
                    <h4 className="font-bold text-slate-900 text-sm">{item.studentName || 'اسم الطالب غير متاح في النطاق الحالي'}</h4>
                    <p className="text-xs text-slate-500">
                      {clsName} · {subName} · خط الأساس: {evidence.before!==null ? `${Math.round(evidence.before)}%` : 'غير مقاس'} ({item.baseline.evidenceCount} شاهد)
                    </p>
                    <p className="mt-1 text-xs text-slate-600">{!item.outcome?'لا قياس لاحق مسجل':evidence.after===null?`القياس اللاحق: ${item.outcome.evidenceCount} شاهد — أدلة غير كافية`:`القياس اللاحق: ${Math.round(evidence.after)}% (${item.outcome.correct} من ${item.outcome.evidenceCount})`}{item.outcome?.measuredAt?` · ${new Date(item.outcome.measuredAt).toLocaleDateString('ar-SA')}`:''}</p>{item.outcome&&<p className="mt-1 text-xs text-slate-600">{evidence.delta!==null?`فرق وصفي ${evidence.delta.toFixed(1)} نقطة (لا يثبت أثر التدخل)`:'فرق الأداء غير متاح لعدم كفاية أحد القياسين'}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        item.status === 'completed'
                          ? 'bg-emerald-50 text-emerald-700'
                          : item.status === 'cancelled'
                          ? 'bg-slate-100 text-slate-600'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {statusLabel}
                    </span>
                    {st && st.classId===item.classId && item.studentName && canMoveClass ? (
                      <button
                        onClick={() => {
                          setTransferStudent(st);
                          setTransferTargetClassId(classes.find((c) => c.id !== st.classId)?.id || classes[0]?.id || '');
                          setShowTransferModal(true);
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        نقل الفصل
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <nav aria-label="صفحات التدخلات" className="mt-3 flex items-center gap-3 text-sm"><button type="button" disabled={page<=1||interventionsLoading} className="rounded-xl border px-3 py-2 disabled:opacity-40" onClick={()=>onPageChange(page-1)}>السابق</button><span>صفحة {page}</span><button type="button" disabled={!hasMore||interventionsLoading} className="rounded-xl border px-3 py-2 disabled:opacity-40" onClick={()=>onPageChange(page+1)}>التالي</button></nav>
      </div>

      {canManage&&status==="active"&&!interventionsLoading&&!interventionsError&&<InterventionSchedulePreview interventions={interventions} classes={classes} subjects={subjects}/>}
      {showTransferModal && transferStudent ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-2xs">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl animate-scale-in text-right">
            <h3 className="text-lg font-black text-slate-900">نقل الطالب بين فصول المدرسة</h3>
            <p className="mt-1 text-xs text-slate-500">
              سيتم نقل الطالب <strong>{transferStudent.name}</strong> من فصله الحالي إلى الفصل المختار وتحديث العضويات.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">الفصل الحالي</label>
                <input
                  type="text"
                  disabled
                  value={transferStudent.className || 'بدون فصل'}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">الفصل المستهدف</label>
                <select
                  value={transferTargetClassId}
                  onChange={(e) => setTransferTargetClassId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-800"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={async () => {
                  if (!transferTargetClassId) return;
                  await onMoveStudent(transferStudent.studentId, transferTargetClassId);
                  setShowTransferModal(false);
                }}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700"
              >
                تأكيد النقل الفوري
              </button>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-black text-slate-700 hover:bg-slate-50"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
