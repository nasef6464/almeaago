import { Upload, X } from 'lucide-react';
import { useConfirmDialog } from '../../../shared/components/ConfirmDialog';
import { SchoolImportPanel, type CredentialAckStatus, type ImportCredentialItem, type ImportSummary } from './SchoolImportPanel';
import type { DirectorImportFailure } from '../utils/importDirectorRoster';
import type { ImportRow } from '../utils/importRowParsing';

interface DirectorNoorImportModalProps {
  open: boolean;
  importRows: ImportRow[];
  importSummary: ImportSummary | null;
  isImporting: boolean;
  importCredentials: ImportCredentialItem[];
  importFailures: DirectorImportFailure[];
  importError: string | null;
  importPreviewStats: {
    classNames: string[];
    rowsWithoutPassword: number;
    duplicateEmails: string[];
    existingEmails: string[];
  };
  onClose: () => void;
  onImportFile: (file: File) => Promise<void>;
  onStartImport: () => Promise<void>;
  onDownloadTemplate: () => void;
  onDownloadCredentials: () => void;
  credentialAckStatus?: CredentialAckStatus;
  pendingCredentialCount?: number;
  onConfirmCredentialsSaved?: () => void | Promise<void>;
  onReset: () => void;
}

export function DirectorNoorImportModal({
  open,
  importRows,
  importSummary,
  isImporting,
  importCredentials,
  importFailures,
  importError,
  importPreviewStats,
  onClose,
  onImportFile,
  onStartImport,
  onDownloadTemplate,
  onDownloadCredentials,
  credentialAckStatus,
  pendingCredentialCount,
  onConfirmCredentialsSaved,
  onReset,
}: DirectorNoorImportModalProps) {
  const { askConfirm, confirmDialog } = useConfirmDialog();
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs" dir="rtl">
      <div role="dialog" aria-modal="true" aria-labelledby="director-import-title" className="flex max-h-[calc(100dvh-2rem)] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 p-4 sm:p-6">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700">
              <Upload size={20} />
            </span>
            <div>
              <h3 id="director-import-title" className="text-lg font-black text-slate-900">استيراد كشف طلاب نظام نور</h3>
              <p className="text-xs text-slate-500">رفع ومعاينة كشوفات الفصول والطلاب واستيرادها إلى المدرسة مباشرة</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="إغلاق استيراد كشف نور"
            disabled={isImporting}
            onClick={async () => {
              // Closing before download+confirmation leaves generated
              // passwords undelivered; re-import will reissue them.
              if ((pendingCredentialCount ?? 0) > 0 &&
                !(await askConfirm({
                  title: 'إغلاق دون تأكيد حفظ كلمات المرور؟',
                  description: 'كلمات مرور مولدة لم يُؤكد حفظ ملفها بعد. الإغلاق الآن يعني إعادة إصدارها عند الاستيراد التالي.',
                  confirmLabel: 'إغلاق',
                }))) return;
              onClose();
            }}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        <div className="min-h-0 overflow-y-auto px-4 sm:px-6">
          <SchoolImportPanel
            importRows={importRows}
            importSummary={importSummary}
            isImporting={isImporting}
            importCredentials={importCredentials}
            importError={importError}
            importPreviewStats={importPreviewStats}
            handleImportFile={onImportFile}
            handleStartImport={onStartImport}
            downloadTemplate={onDownloadTemplate}
            downloadCredentials={onDownloadCredentials}
            credentialAckStatus={credentialAckStatus}
            pendingCredentialCount={pendingCredentialCount}
            onConfirmCredentialsSaved={onConfirmCredentialsSaved}
            onReset={onReset}
            failures={importFailures}
          />
        </div>
      </div>
      {confirmDialog}
    </div>
  );
}
