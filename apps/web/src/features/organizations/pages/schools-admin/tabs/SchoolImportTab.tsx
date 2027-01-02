import { SchoolImportPanel } from '../../../components/SchoolImportPanel';
import { useSchoolsAdmin } from '../SchoolsAdminContext';

export function SchoolImportTab() {
  const { importRows, importSummary, isImporting, importCredentials, importFailures, importError, importPreviewStats, handleImportFile, handleStartImport, downloadTemplate, downloadCredentials, credentialAckStatus, pendingCredentialCount, confirmCredentialsSaved, clearImport } = useSchoolsAdmin();

  return (
    <div className="space-y-6">
      <SchoolImportPanel
        importRows={importRows}
        importSummary={importSummary}
        isImporting={isImporting}
        importCredentials={importCredentials}
        importError={importError}
        importPreviewStats={importPreviewStats}
        handleImportFile={handleImportFile}
        handleStartImport={handleStartImport}
        downloadTemplate={downloadTemplate}
        downloadCredentials={downloadCredentials}
        credentialAckStatus={credentialAckStatus}
        pendingCredentialCount={pendingCredentialCount}
        onConfirmCredentialsSaved={confirmCredentialsSaved}
        failures={importFailures}
        onReset={clearImport}
      />
    </div>
  );
}
