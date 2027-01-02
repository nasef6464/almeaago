import { Building2, FileSpreadsheet, RefreshCcw, Sparkles, Volume2 } from 'lucide-react';
import type { SchoolAiQuotaRow } from '../api/ai-types';
import { DataTable } from '../../../shared/components/DataTable';

type SchoolAiQuotaMatrixProps = {
    schoolQuotas: SchoolAiQuotaRow[];
    schoolQuotasTruncated: boolean;
    loadingMoreQuotas: boolean;
    saving: string;
    onResetSchoolUsage: (schoolId: string) => Promise<void>;
    onLoadMoreSchoolQuotas: () => Promise<void>;
};

export function SchoolAiQuotaMatrix({ schoolQuotas, schoolQuotasTruncated, loadingMoreQuotas, saving, onResetSchoolUsage, onLoadMoreSchoolQuotas }: SchoolAiQuotaMatrixProps) {
    return <>
{/* School AI Quotas & Enterprise Governance Matrix */}
<section data-testid="school-ai-quota-matrix" className="rounded-3xl border bg-white p-6 shadow-sm space-y-4">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
            <div className="flex items-center gap-2 text-indigo-600">
                <Building2 size={20} />
                <h2 className="text-lg font-black">إدارة كوتة المدارس وحزم الذكاء الاصطناعي المؤسسية</h2>
            </div>
            <p className="mt-1 text-xs font-bold text-gray-500">
                مراقبة وتوزيع حصص التوكنز وتوليد الاختبارات من PDF والصوت الذكي لمدارس الشراكة الأكاديمية.
            </p>
        </div>
        <div className="flex items-center gap-2">
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-700">
                {schoolQuotasTruncated ? `أحدث ${schoolQuotas.length} مدرسة (توجد مدارس أخرى)` : `${schoolQuotas.length} مدارس نشطة`}
            </span>
        </div>
    </div>

    {schoolQuotas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs font-bold text-slate-500">
            لا توجد مدارس نشطة مسجلة لعرض حصص الذكاء الاصطناعي حاليًا.
        </div>
    ) : (
        <DataTable
            caption="حصص الذكاء الاصطناعي للمدارس"
            containerClassName=""
            scrollClassName="overflow-x-auto"
            tableClassName="w-full text-right text-xs"
            theadClassName=""
            headerRowClassName="border-b bg-slate-50/75 text-gray-500 font-black"
            tbodyClassName="divide-y font-bold"
            rowClassName="hover:bg-slate-50/50"
            rows={schoolQuotas}
            rowKey={(school)=>school.id}
            columns={[
                {id:'school',header:'المدرسة والباقة',headerClassName:'p-3',className:'p-3',cell:(school)=><>
                    <div className="font-black text-slate-800">{school.name}</div>
                    <div className="mt-1 flex items-center gap-1.5">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-black ${
                            school.tier === 'enterprise'
                                ? 'bg-purple-100 text-purple-800'
                                : school.tier === 'pro'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-slate-100 text-slate-700'
                        }`}>
                            {school.tier === 'enterprise' ? 'مؤسسي Enterprise' : school.tier === 'pro' ? 'متقدم Pro' : 'أساسي Basic'}
                        </span>
                    </div>
                </>},
                {id:'tokens',header:'استهلاك التوكنز الشهري',headerClassName:'p-3',className:'p-3 min-w-[140px]',cell:(school)=>{
                    const limit = school.tokenLimit > 0 ? school.tokenLimit : 1;
                    const tokenPercent = Math.min(100, Math.round((school.tokensUsed / limit) * 100));
                    return <>
                        <div className="flex justify-between text-[11px] mb-1">
                            <span>{school.tokensUsed.toLocaleString('en-US')}</span>
                            <span className="text-gray-400">/ {school.tokenLimit.toLocaleString('en-US')}</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                            <div
                                className={`h-full rounded-full ${
                                    tokenPercent > 85 ? 'bg-rose-500' : tokenPercent > 60 ? 'bg-amber-500' : 'bg-indigo-600'
                                }`}
                                style={{ width: `${tokenPercent}%` }}
                            />
                        </div>
                    </>;
                }},
                {id:'pdf',header:'توليد الاختبارات (AI PDF)',headerClassName:'p-3',className:'p-3',cell:(school)=><div className="flex items-center gap-1.5">
                    <FileSpreadsheet size={14} className="text-indigo-500" />
                    <span>{school.pdfExamsUsed}</span>
                    <span className="text-gray-400">/ {school.pdfExamLimit} اختبار</span>
                </div>},
                {id:'voice',header:'دقائق الصوت التفاعلي',headerClassName:'p-3',className:'p-3',cell:(school)=><div className="flex items-center gap-1.5">
                    <Volume2 size={14} className="text-emerald-600" />
                    <span>{school.voiceMinutesUsed}</span>
                    <span className="text-gray-400">/ {school.voiceMinutesLimit} دقيقة</span>
                </div>},
                {id:'whiteboard',header:'السبورة الذكية',headerClassName:'p-3',className:'p-3',cell:(school)=>school.whiteboardEnabled ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-black text-emerald-700">
                        <Sparkles size={12} />
                        مفعلة
                    </span>
                ) : (
                    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-black text-slate-500">
                        غير مشمولة
                    </span>
                )},
                {id:'actions',header:'الإجراءات',headerClassName:'p-3 text-center',className:'p-3 text-center',cell:(school)=><button
                    type="button"
                    disabled={saving === 'quota:' + school.id}
                    onClick={() => void onResetSchoolUsage(school.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-[11px] font-black text-slate-700 hover:bg-slate-100 disabled:opacity-40 transition cursor-pointer"
                >
                    <RefreshCcw size={12} />
                    تصفير الاستهلاك
                </button>},
            ]}
        />
    )}
    {schoolQuotasTruncated ? (
        <button type="button" disabled={loadingMoreQuotas} onClick={() => void onLoadMoreSchoolQuotas()} className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-100 disabled:opacity-60">
            {loadingMoreQuotas ? 'جارٍ تحميل مدارس أخرى...' : 'عرض مدارس أخرى'}
        </button>
    ) : null}
</section>
    </>;
}
