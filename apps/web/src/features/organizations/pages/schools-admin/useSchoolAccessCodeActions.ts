import { commerceClient } from '../../../commerce/api/commerce-client';
import type { CommerceAccessCode } from '../../../commerce/api/commerce-types';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';
import type { SchoolsDirectoryState } from './useSchoolsDirectory';
import { useAuth } from '../../../auth/state/AuthProvider';

export type SchoolAccessCodeActions = ReturnType<typeof useSchoolAccessCodeActions>;

export function useSchoolAccessCodeActions(workspace: SchoolWorkspaceState, directory: Pick<SchoolsDirectoryState, 'setError' | 'setNotice' | 'loadSchools'>) {
  const { selectedSchool, packageProducts, selectedProductId, newCodeMaxUses, newCodeDurationDays, setCodeActionBusy, accessCodes, setAccessCodes } = workspace;
  const { setError, setNotice, loadSchools } = directory;
  const { getCsrfToken } = useAuth();

  const handleGenerateAccessCode = async () => {
      if (!selectedSchool) return;
      if (!selectedProductId) {
        setError('يلزم اختيار باقة مدفوعة نشطة قبل توليد كود وصول جديد.');
        return;
      }
      try {
        setCodeActionBusy(true);
        setError(null);
        setNotice(null);
        const csrf = await getCsrfToken();
        const rawPrefix = (selectedSchool.code || 'SCH').replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase() || 'SCH';
        const suffix = Math.random().toString(36).substring(2, 7).toUpperCase();
        const code = `${rawPrefix}-${suffix}`;
        const maxUses = Math.max(1, Math.min(10000, Number(newCodeMaxUses) || 50));
        const days = Math.max(1, Math.min(3650, Number(newCodeDurationDays) || 365));
        const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

        const res = await commerceClient.createAccessCode(
          {
            code,
            productId: selectedProductId,
            schoolId: selectedSchool.id,
            maxUses,
            expiresAt,
          },
          csrf,
        );
        const updated = await commerceClient.accessCodes(1, 100, selectedSchool.id);
        setAccessCodes(updated.items || (res?.accessCode ? [res.accessCode, ...accessCodes] : accessCodes));
        setNotice(`تم توليد كود وصول جديد: ${res?.accessCode?.code || code}`);
        void loadSchools();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر توليد كود الوصول';
        setError(msg);
      } finally {
        setCodeActionBusy(false);
      }
    };

  const handleToggleAccessCodeStatus = async (row: CommerceAccessCode) => {
      if (!selectedSchool) return;
      const nextStatus = row.status === 'active' ? 'paused' : 'active';
      try {
        setCodeActionBusy(true);
        setError(null);
        const csrf = await getCsrfToken();
        const res = await commerceClient.setAccessCodeStatus(row, nextStatus, csrf);
        if (res?.accessCode) {
          setAccessCodes((prev) => prev.map((c) => (c.id === row.id ? res.accessCode : c)));
        }
        setNotice(nextStatus === 'active' ? `تم تفعيل الكود ${row.code}` : `تم إيقاف الكود ${row.code} مؤقتًا`);
        void loadSchools();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر تحديث حالة الكود';
        setError(msg);
      } finally {
        setCodeActionBusy(false);
      }
    };

  const handleExportAccessCodesCsv = () => {
      if (!selectedSchool || accessCodes.length === 0) {
        setError('لا توجد أكواد وصول مسجلة لتصديرها.');
        return;
      }
      const productNameById = new Map(packageProducts.map((p) => [p.id, p.name]));
      const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const header = ['الكود', 'الباقة', 'الاستخدامات', 'الحد الأقصى', 'تاريخ الانتهاء', 'الحالة'].map(esc).join(',');
      const rows = accessCodes.map((c) =>
        [
          c.code,
          productNameById.get(c.productId) || c.productId,
          c.currentUses,
          c.maxUses,
          c.expiresAt ? c.expiresAt.slice(0, 10) : '',
          c.status,
        ]
          .map(esc)
          .join(','),
      );
      const csv = '\uFEFF' + [header, ...rows].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `access-codes-${selectedSchool.code || 'school'}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setNotice('تم تنزيل كشف أكواد الوصول بصيغة CSV.');
    };

  return {
    handleGenerateAccessCode,
    handleToggleAccessCodeStatus,
    handleExportAccessCodesCsv,
  };
}
