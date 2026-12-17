import { type ImportCredentialItem } from '../../components/SchoolImportPanel';
import { parseImportRows, parseTextToRows, inspectImportData } from '../../utils/importRowParsing';
import { organizationsClient } from '../../api/organizations-client';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';
import { useAuth } from '../../../auth/state/AuthProvider';

export type SchoolImportActions = ReturnType<typeof useSchoolImportActions>;

export function useSchoolImportActions(workspace: SchoolWorkspaceState) {
  const { selectedSchool, classes, selectedClassId, importRows, setImportRows, setImportSummary, setIsImporting, importCredentials, setImportCredentials, setImportError, setImportPreviewStats, loadSchoolWorkspace } = workspace;
  const { getCsrfToken } = useAuth();

  const handleImportFile = async (file: File) => {
      try {
        setImportError(null);
        const text = await file.text();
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
        const msg = err instanceof Error ? err.message : 'تعذر قراءة ملف الكشف.';
        setImportError(msg);
      }
    };

  const handleStartImport = async () => {
      if (!selectedSchool || importRows.length === 0) return;
      try {
        setIsImporting(true);
        setImportError(null);
        const csrf = await getCsrfToken();
        const createdCreds: ImportCredentialItem[] = [];
        const touchedClasses = new Set<string>();

        const existingClassMap = new Map<string, string>();
        classes.forEach((c) => existingClassMap.set(c.name.trim(), c.id));
        let fallbackClassId = selectedClassId || classes[0]?.id || '';

        for (const row of importRows) {
          let classId = '';
          if (row.className && row.className.trim()) {
            const cName = row.className.trim();
            touchedClasses.add(cName);
            if (existingClassMap.has(cName)) {
              classId = existingClassMap.get(cName)!;
            } else {
              try {
                const res = await organizationsClient.createClass(selectedSchool.id, { name: cName }, csrf);
                classId = res.class.id;
                existingClassMap.set(cName, classId);
              } catch {
                classId = fallbackClassId;
              }
            }
          } else {
            classId = fallbackClassId;
          }
          if (!classId) {
            const res = await organizationsClient.createClass(selectedSchool.id, { name: 'الصف الافتراضي' }, csrf);
            classId = res.class.id;
            fallbackClassId = classId;
            existingClassMap.set('الصف الافتراضي', classId);
          }

          const pwd = row.password && row.password.trim() ? row.password.trim() : `Almeaa@${Math.floor(1000 + Math.random() * 9000)}`;
          await organizationsClient.addSchoolStudent(selectedSchool.id, {
            name: row.name,
            email: row.email,
            password: pwd,
            classId,
          }, csrf);
          createdCreds.push({
            name: row.name,
            email: row.email,
            password: pwd,
            className: row.className || 'الصف الافتراضي',
          });
        }

        setImportCredentials(createdCreds);
        setImportSummary({
          totalRows: importRows.length,
          imported: createdCreds.length,
          classesTouched: touchedClasses.size || 1,
        });
        void loadSchoolWorkspace(selectedSchool);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر إتمام عملية الاستيراد.';
        setImportError(msg);
      } finally {
        setIsImporting(false);
      }
    };

  const downloadTemplate = () => {
      const csvContent = '\uFEFFاسم الطالب,البريد الإلكتروني,الفصل,كلمة المرور\nفيصل بن سعد,faisal@example.com,الصف الثالث الثانوي (أ),Pass@123\nسارة خالد المنصور,sara@example.com,الصف الثالث الثانوي (ب),';
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'school-import-template.csv';
      link.click();
      URL.revokeObjectURL(url);
    };

  const downloadCredentials = () => {
      if (importCredentials.length === 0) return;
      const header = 'اسم الطالب,البريد الإلكتروني,الفصل,كلمة المرور\n';
      const rows = importCredentials.map((c) => `"${c.name}","${c.email}","${c.className || ''}","${c.password || ''}"`).join('\n');
      const blob = new Blob(['\uFEFF' + header + rows], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `credentials-${selectedSchool?.code || 'school'}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    };

  return {
    handleImportFile,
    handleStartImport,
    downloadTemplate,
    downloadCredentials,
  };
}
