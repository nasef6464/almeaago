import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { ImportCredentialItem, ImportSummary } from '../components/SchoolImportPanel';
import { importDirectorRoster, type DirectorImportFailure } from '../utils/importDirectorRoster';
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
  const [importFailures, setImportFailures] = useState<DirectorImportFailure[]>([]);
  const importedClassIds = useRef(new Set<string>());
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
    setIsImporting(false);
    setImportRows([]);
    setImportSummary(null);
    setImportCredentials([]);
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
  useEffect(() => {
    if (!isImporting) return;
    const preventExit = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', preventExit);
    return () => window.removeEventListener('beforeunload', preventExit);
  }, [isImporting]);

  const handleDirectorImportFile = async (file: File) => {
    if (importRunning.current) return;
    clearDirectorImport();
    const version = importVersion.current;
    try {
      if (/\.xlsx?$/i.test(file.name)) {
        setImportError('احفظ كشف Excel بصيغة CSV ثم ارفعه من جديد.');
        return;
      }
      const text = await file.text();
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
      const result = await importDirectorRoster(targetSchool, rows, csrf, isCurrent, mode);
      if (!isCurrent()) return;
      for (const classId of result.classIds) importedClassIds.current.add(classId);
      setImportCredentials((current) => [...current, ...result.credentials]);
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
  };
}
