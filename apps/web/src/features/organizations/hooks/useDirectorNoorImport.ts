import { readNoorRoster } from '../utils/noorRosterFile';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { ImportCredentialItem, ImportSummary } from '../components/SchoolImportPanel';
import {
  acknowledgeDownloadedCredentials,
  importDirectorRoster,
  newDirectorImportOperationIds,
  type DirectorImportFailure,
} from '../utils/importDirectorRoster';
import {
  inspectImportData,
  normalizeRows,
  parseImportRows,
  parseTextToRows,
  type ImportRow,
} from '../utils/importRowParsing';

interface UseDirectorNoorImportOptions {
  schoolId: string | undefined;
  schoolName: string | undefined;
  canAddStudents: boolean;
  activeSchoolIdRef: MutableRefObject<string>;
  getCsrfToken: () => Promise<string>;
  onImported: () => void;
  mode?: 'director' | 'admin';
}

export function useDirectorNoorImport({
  schoolId,
  schoolName,
  canAddStudents,
  activeSchoolIdRef,
  getCsrfToken,
  onImported,
  mode = 'director',
}: UseDirectorNoorImportOptions) {
  const [showImportModal, setShowImportModal] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importCredentials, setImportCredentials] = useState<ImportCredentialItem[]>([]);
  // Generated passwords count as delivered only after the director downloads
  // the credentials file and explicitly confirms saving it. Track which
  // operations were in the last download and which are already acked.
  const [downloadedOperationIds, setDownloadedOperationIds] = useState<string[]>([]);
  const [ackedOperationIds, setAckedOperationIds] = useState<string[]>([]);
  const [credentialAckStatus, setCredentialAckStatus] = useState<
    'idle' | 'downloaded' | 'confirming' | 'confirmed' | 'error'
  >('idle');
  const pendingGeneratedCredentials = importCredentials.filter(
    (c) => c.generated && c.operationId && !ackedOperationIds.includes(c.operationId),
  );
  const [importFailures, setImportFailures] = useState<DirectorImportFailure[]>([]);
  const importedClassIds = useRef(new Set<string>());
  const importOperationIds = useRef(newDirectorImportOperationIds());
  const importVersion = useRef(0);
  const importRunning = useRef(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importPreviewStats, setImportPreviewStats] = useState({
    classNames: [] as string[],
    rowsWithoutPassword: 0,
    duplicateEmails: [] as string[],
    existingEmails: [] as string[],
  });

  const clearDirectorImport = useCallback(() => {
    ++importVersion.current;
    importRunning.current = false;
    importedClassIds.current.clear();
    importOperationIds.current = newDirectorImportOperationIds();
    setIsImporting(false);
    setImportRows([]);
    setImportSummary(null);
    setImportCredentials([]);
    setDownloadedOperationIds([]);
    setAckedOperationIds([]);
    setCredentialAckStatus('idle');
    setImportFailures([]);
    setImportError(null);
    setImportPreviewStats({
      classNames: [],
      rowsWithoutPassword: 0,
      duplicateEmails: [],
      existingEmails: [],
    });
  }, []);

  const resetDirectorImport = useCallback(() => {
    if (!importRunning.current) clearDirectorImport();
  }, [clearDirectorImport]);

  useEffect(() => () => { ++importVersion.current; importRunning.current = false; }, []);
  const hasUnconfirmedCredentials = pendingGeneratedCredentials.length > 0;
  useEffect(() => {
    if (!isImporting && !hasUnconfirmedCredentials) return;
    const preventExit = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', preventExit);
    return () => window.removeEventListener('beforeunload', preventExit);
  }, [isImporting, hasUnconfirmedCredentials]);

  const handleDirectorImportFile = async (file: File) => {
    if (importRunning.current) return;
    clearDirectorImport();
    const version = importVersion.current;
    try {
      const text = await readNoorRoster(file);
      if (version !== importVersion.current) return;
      const rawRows = parseTextToRows(text);
      if (rawRows.length < 2) {
        setImportError('الملف فارغ أو لا يحتوي على صفوف صالحة.');
        return;
      }
      const parsed = parseImportRows(rawRows);
      if (parsed.length === 0) {
        setImportError('لم يتم العثور على صفوف صالحة. تأكد من وجود عمود الاسم والبريد الإلكتروني.');
        return;
      }
      const incompleteCount = normalizeRows(rawRows).length - 1 - parsed.length;
      if (incompleteCount > 0) {
        setImportError(
          `الكشف فيه ${incompleteCount} صف بدون اسم أو بريد إلكتروني أو سجل مدني. صحح البيانات ثم ارفع الكشف من جديد.`,
        );
        return;
      }
      const stats = inspectImportData(parsed);
      if (stats.errors.length) {
        setImportError(stats.errors[0].message + '. صحح الكشف ثم ارفعه من جديد.');
        return;
      }
      setImportRows(parsed);
      setImportPreviewStats({
        classNames: stats.classNames,
        rowsWithoutPassword: stats.rowsWithoutPassword,
        duplicateEmails: stats.duplicateEmails,
        existingEmails: [],
      });
      if (stats.duplicateEmails.length > 0) {
        setImportError(`يوجد ${stats.duplicateEmails.length} إيميل مكرر في الملف. يرجى تصحيح التكرار.`);
      }
    } catch (err: unknown) {
      if (version !== importVersion.current) return;
      const msg = err instanceof Error ? err.message : 'تعذر قراءة ملف الكشف.';
      setImportError(msg);
    }
  };

  const handleDirectorStartImport = async () => {
    if (!schoolId || !canAddStudents || importRunning.current || importPreviewStats.duplicateEmails.length) return;
    const rows = importSummary ? importFailures.map(({ row }) => row) : importRows;
    if (!rows.length) return;
    const targetSchool = schoolId;
    const version = importVersion.current;
    const isCurrent = () => version === importVersion.current && targetSchool === activeSchoolIdRef.current;
    importRunning.current = true;
    try {
      setIsImporting(true);
      setImportError(null);
      const csrf = await getCsrfToken();
      const result = await importDirectorRoster(targetSchool, rows, csrf, isCurrent, mode, importOperationIds.current);
      if (!isCurrent()) return;
      for (const classId of result.classIds) importedClassIds.current.add(classId);
      // Latest credential per student wins: a reissue supersedes any earlier
      // password for the same student still sitting in the list.
      setImportCredentials((current) => {
        const byStudent = new Map<string, ImportCredentialItem>();
        for (const credential of [...current, ...result.credentials]) {
          byStudent.set(credential.studentId || credential.email.toLowerCase(), credential);
        }
        return [...byStudent.values()];
      });
      setImportFailures(result.failures);
      setImportSummary({
        totalRows: importRows.length,
        imported: (importSummary?.imported ?? 0) + result.credentials.length + result.linked,
        linked: (importSummary?.linked ?? 0) + result.linked,
        classesTouched: importedClassIds.current.size,
      });
      onImported();
    } catch {
      if (isCurrent()) setImportError('تعذر تجهيز الاستيراد. تحقق من الجلسة واتصال الخادم ثم أعد المحاولة.');
    } finally {
      if (isCurrent()) {
        importRunning.current = false;
        setIsImporting(false);
      }
    }
  };

  const downloadDirectorTemplate = () => {
    const csvContent =
      '\uFEFFاسم الطالب,البريد الإلكتروني,الفصل,كلمة المرور\nفيصل بن سعد,faisal@example.com,الصف الثالث الثانوي (أ),Pass@123\nسارة خالد المنصور,sara@example.com,الصف الثالث الثانوي (ب),';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'school-import-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadDirectorCredentials = () => {
    if (importCredentials.length === 0) return;
    const header = 'اسم الطالب,البريد الإلكتروني,الفصل,كلمة المرور\n';
    const csvField = (value: string) =>
      `"${(/^[\s\u0000-\u001f]*[=+@-]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`;
    const rows = importCredentials
      .map((c) => [c.name, c.email, c.className || '', c.password || ''].map(csvField).join(','))
      .join('\n');
    const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `credentials-${schoolName || 'school'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    // Remember exactly which generated credentials this file carried; the
    // confirmation below acks only those, never ones added afterwards.
    const inFile = importCredentials
      .filter((c) => c.generated && c.operationId && !ackedOperationIds.includes(c.operationId))
      .map((c) => c.operationId as string);
    setDownloadedOperationIds(inFile);
    if (inFile.length > 0) setCredentialAckStatus('downloaded');
  };

  const confirmCredentialsSaved = async () => {
    if (!schoolId || credentialAckStatus === 'confirming') return;
    const toAck = importCredentials.filter(
      (c) => c.generated && c.operationId && downloadedOperationIds.includes(c.operationId),
    );
    if (toAck.length === 0) return;
    const targetSchool = schoolId;
    const version = importVersion.current;
    setCredentialAckStatus('confirming');
    try {
      const csrf = await getCsrfToken();
      const result = await acknowledgeDownloadedCredentials(targetSchool, toAck, csrf, mode);
      if (version !== importVersion.current || targetSchool !== activeSchoolIdRef.current) return;
      const failedIds = new Set(result.failed.map((c) => c.operationId));
      const acked = toAck
        .map((c) => c.operationId as string)
        .filter((id) => !failedIds.has(id));
      setAckedOperationIds((current) => [...current, ...acked]);
      setDownloadedOperationIds((current) => current.filter((id) => failedIds.has(id)));
      setCredentialAckStatus(result.failed.length > 0 ? 'error' : 'confirmed');
    } catch {
      if (version === importVersion.current) setCredentialAckStatus('error');
    }
  };

  return {
    showImportModal,
    setShowImportModal,
    importRows,
    importSummary,
    isImporting,
    importCredentials,
    importFailures,
    importError,
    importPreviewStats,
    clearDirectorImport,
    resetDirectorImport,
    handleDirectorImportFile,
    handleDirectorStartImport,
    downloadDirectorTemplate,
    downloadDirectorCredentials,
    credentialAckStatus,
    pendingCredentialCount: pendingGeneratedCredentials.length,
    confirmCredentialsSaved,
  };
}
