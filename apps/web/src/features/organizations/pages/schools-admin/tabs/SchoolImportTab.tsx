import { SchoolImportPanel } from '../../../components/SchoolImportPanel';
import { useSchoolsAdmin } from '../SchoolsAdminContext';

export function SchoolImportTab() {
  const { importRows, setImportRows, importSummary, setImportSummary, isImporting, importCredentials, setImportCredentials, importError, setImportError, importPreviewStats, setImportPreviewStats, handleImportFile, handleStartImport, downloadTemplate, downloadCredentials } = useSchoolsAdmin();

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
        onReset={() => {
          setImportRows([]);
          setImportSummary(null);
          setImportCredentials([]);
          setImportError(null);
          setImportPreviewStats({
            classNames: [],
            rowsWithoutPassword: 0,
            duplicateEmails: [],
            existingEmails: [],
          });
        }}
      />
    </div>
  );
}
