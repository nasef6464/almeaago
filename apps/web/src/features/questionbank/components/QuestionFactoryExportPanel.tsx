import { QuestionAuthoringRequestPanel } from './QuestionAuthoringRequestPanel';
import { useState } from 'react';
import { Download, FileArchive, ShieldCheck } from 'lucide-react';
import type { TaxonomyFull } from '../../content/api/content-types';
import { taxonomyAdminClient } from '../../taxonomy/api/taxonomy-admin-client';
import { questionBankClient, type QuestionCollection } from '../api/questionbank-client';
import { buildFactoryTaxonomyScope, buildFactoryTaxonomySnapshotId } from '../utils/factoryContract';
import { buildQuestionFactoryKit, downloadQuestionFactoryKit } from '../utils/questionFactoryKit';
import { downloadQuestionFactoryBundle } from '../utils/questionFactoryExportBundle';
import { resolveQuestionPresentationDefaults } from '../utils/questionPresentationDefaults';

interface QuestionFactoryExportPanelProps {
  taxonomy?: TaxonomyFull;
  defaultPathId?: string;
  defaultSubjectId?: string;
  collections?: QuestionCollection[];
}

interface ExportReport {
  skills: number;
  collections: number;
  snapshot: string;
}

export function QuestionFactoryExportPanel({
  taxonomy,
  defaultPathId = '',
  defaultSubjectId = '',
  collections = [],
}: QuestionFactoryExportPanelProps) {
  const [busy, setBusy] = useState<'zip' | 'json' | null>(null);
  const [error, setError] = useState('');
  const [report, setReport] = useState<ExportReport | null>(null);
  const path = taxonomy?.paths.find((item) => item.id === defaultPathId);
  const subject = taxonomy?.subjects.find((item) => item.id === defaultSubjectId && item.pathId === defaultPathId);
  const canExport = Boolean(path && subject);

  async function prepareKit(updateReport = true, requireServerSnapshot = false) {
    if (!path || !subject) {
      if (updateReport) setError('اختر المسار والمادة أولًا ثم أعد تجهيز حزمة التصدير.');
      return null;
    }
    const bootstrap = await taxonomyAdminClient.bootstrap();
    const scope = buildFactoryTaxonomyScope(bootstrap, path.id, subject.id);
    if (requireServerSnapshot && !scope.snapshot) throw new Error('snapshot_required');
    const scopedCollections = requireServerSnapshot ? (await questionBankClient.collections(path.id,subject.id)).items.filter(collection => collection.pathId === path.id && collection.subjectId === subject.id) : collections;
    const kit = buildQuestionFactoryKit({
      scope,
      taxonomySnapshot: buildFactoryTaxonomySnapshotId(scope),
      collections: scopedCollections,
      presentationDefault: resolveQuestionPresentationDefaults(subject, path),
    });
    if (updateReport) setReport({ skills: scope.skills.length, collections: kit.collections.length, snapshot: kit.taxonomySnapshot });
    return kit;
  }

  async function exportKit(format: 'zip' | 'json') {
    if (busy) return;
    setBusy(format);
    setError('');
    try {
      const kit = await prepareKit();
      if (!kit) return;
      if (format === 'zip') downloadQuestionFactoryBundle(kit);
      else downloadQuestionFactoryKit(kit);
    } catch {
      setReport(null);
      setError('تعذر التحقق من نطاق التصنيف المصرح أو تجهيز حزمة التصدير. حدّث الصفحة وتأكد من المسار والمادة والصلاحيات.');
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-labelledby="question-export-heading"
      className="rounded-3xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-sm sm:p-5"
      dir="rtl"
    >
      <header>
        <p className="text-xs font-black text-emerald-700">EXPORT · AUTHORING CONTRACT</p>
        <h2 id="question-export-heading" className="flex items-center gap-2 text-lg font-black text-slate-900">
          <FileArchive size={20} className="text-emerald-700" aria-hidden="true" />
          تصدير حزمة المصنع
        </h2>
        <p className="mt-2 text-sm leading-7 text-slate-600">
          نزّل الحزمة الكاملة للتأليف الخارجي أو المحلي الاختياري على جهازك. الحزمة لا تنشر شيئًا، وأي أسئلة تعود تمر عبر التحقق ثم pending_review واعتماد بشري.
        </p>
      </header>

      <dl className="mt-4 grid gap-2 text-xs sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-100 bg-white p-3">
          <dt className="font-black text-slate-500">المسار</dt>
          <dd className="mt-1 font-bold text-slate-900">{path?.name || 'غير محدد'}</dd>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-white p-3">
          <dt className="font-black text-slate-500">المادة</dt>
          <dd className="mt-1 font-bold text-slate-900">{subject?.name || 'غير محدد'}</dd>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-white p-3">
          <dt className="font-black text-slate-500">الحدود</dt>
          <dd className="mt-1 font-bold text-slate-900">1000 سؤال / 10 دفعات × 100</dd>
        </div>
      </dl>

      <div className="mt-3 rounded-2xl border border-emerald-100 bg-white p-3 text-xs leading-6 text-slate-600">
        <p className="font-black text-slate-800">ZIP يتضمّن: manifest.json، AGENTS.md، README_AR.md، taxonomy.json، skills-guide.json، questions.schema.json، questions.template.json، examples.json، rendering-rules.json، validate-package.mjs، local-agent.mjs، question-factory-kit.json.</p>
        <p className="mt-2 font-black text-slate-800">التأليف المحلي بدون اشتراك إضافي (اختياري)</p>
        <p className="mt-1">إذا كان لديك Node.js ونموذج Ollama مثبت ومحمّل مسبقًا، اتبع خطوات README_AR.md داخل ZIP بعد فصل الإنترنت عن جهاز النموذج. لا ينزّل المشغّل نموذجًا ولا يرفع الأسئلة تلقائيًا. استورد الملف الناتج هنا بعد فحصه بشريًا.</p>
        <p className="mt-1">يُعاد التحقق من نطاق التصنيف المصرح عبر تصنيف الأدمن عند الضغط، ولا تُجلب بيانات إضافية عند فتح البنك.</p>
      </div>

      {report ? (
        <p role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-100/70 p-3 text-xs font-black text-emerald-900">
          تم التحقق من النطاق: {report.skills} مهارة نشطة، {report.collections} مجموعة، البصمة {report.snapshot}.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-black text-red-800">{error}</p>
      ) : null}

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy !== null || !canExport}
          onClick={() => { void exportKit('zip'); }}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-black text-white shadow-sm transition hover:bg-emerald-800 disabled:opacity-40"
        >
          <Download size={17} aria-hidden="true" />
          <span>{busy === 'zip' ? 'جارٍ تجهيز ZIP…' : 'تنزيل حزمة التصدير الكاملة (ZIP)'}</span>
        </button>
        <button
          type="button"
          disabled={busy !== null || !canExport}
          onClick={() => { void exportKit('json'); }}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-sm font-black text-emerald-900 hover:bg-emerald-50 disabled:opacity-40"
        >
          <ShieldCheck size={17} aria-hidden="true" />
          <span>{busy === 'json' ? 'جارٍ تجهيز الحزمة…' : 'تنزيل حزمة التأليف (JSON)'}</span>
        </button>
      </div>
      <QuestionAuthoringRequestPanel key={defaultPathId + ':' + defaultSubjectId} canExport={canExport} loadKit={() => prepareKit(false, true)} />
      {!canExport ? <p className="mt-2 text-xs font-bold text-amber-800">اختر المسار والمادة من شريط النطاق أولًا.</p> : null}
    </section>
  );
}
