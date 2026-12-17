import { organizationsClient } from '../../api/organizations-client';
import { PACKAGE_TIERS } from '../../utils/schoolContractModules';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';
import { useAuth } from '../../../auth/state/AuthProvider';

export type SchoolContractActions = ReturnType<typeof useSchoolContractActions>;

export function useSchoolContractActions(workspace: SchoolWorkspaceState) {
  const { selectedSchool, contractData, setContractData, contractModules, setContractModules, contractStatus, contractValidFrom, contractValidUntil, contractAllowedPaths, setContractAllowedPaths, contractLogoUrl, contractMaxSeats, setContractMaxSeats, contractMaxClasses, setContractMaxClasses, contractTier, setContractTier, setContractSaving, setContractNotice, contractError, setContractError } = workspace;
  const { getCsrfToken } = useAuth();

  const handleSelectPackageTier = (tierId: string) => {
      setContractTier(tierId);
      const found = PACKAGE_TIERS.find((t) => t.id === tierId);
      if (found && tierId !== 'custom') {
        setContractModules([...found.modules]);
        setContractAllowedPaths([...found.allowedPaths]);
        setContractMaxSeats(found.maxSeats);
        setContractMaxClasses(found.maxClasses);
      }
    };

  const handleToggleModule = (modId: string) => {
      setContractTier('custom');
      setContractModules((prev) =>
        prev.includes(modId) ? prev.filter((m) => m !== modId) : [...prev, modId]
      );
    };

  const handleTogglePath = (pathId: string) => {
      setContractTier('custom');
      setContractAllowedPaths((prev) =>
        prev.includes(pathId) ? prev.filter((p) => p !== pathId) : [...prev, pathId]
      );
    };

  const handleSaveContract = async () => {
      if (!selectedSchool || contractError) return;
      if (contractValidFrom && contractValidUntil && contractValidUntil < contractValidFrom) {
        setContractError('تاريخ انتهاء العقد يجب ألا يسبق تاريخ البداية.');
        return;
      }
      try {
        setContractSaving(true);
        setContractError(null);
        setContractNotice(null);
        const csrf = await getCsrfToken();
        const payload = {
          status: contractStatus,
          modules: contractModules,
          validFrom: contractValidFrom ? new Date(contractValidFrom).toISOString() : null,
          validUntil: contractValidUntil ? new Date(contractValidUntil).toISOString() : null,
          expectedRevision: contractData?.revision || 0,
          metadata: {
            packageTier: contractTier,
            allowedPaths: contractAllowedPaths,
            maxSeats: Number(contractMaxSeats) || 0,
            maxClasses: Number(contractMaxClasses) || 0,
            logoUrl: contractLogoUrl.trim(),
            branding: {
              subtitle: `${selectedSchool.name} - ترخيص معتمد`,
            },
          },
        };

        const res = await organizationsClient.updateContract(selectedSchool.id, payload, csrf);
        if (res && res.contract) {
          setContractData(res.contract);
          setContractNotice('✅ تم حفظ بنود العقد والهوية بنجاح وتحديث التراخيص.');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر حفظ إعدادات العقد';
        setContractError(msg);
      } finally {
        setContractSaving(false);
      }
    };

  return {
    handleSelectPackageTier,
    handleToggleModule,
    handleTogglePath,
    handleSaveContract,
  };
}
