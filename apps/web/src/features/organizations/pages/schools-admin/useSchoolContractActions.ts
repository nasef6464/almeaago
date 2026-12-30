import { useLayoutEffect, useRef } from 'react';
import { OrganizationsApiError, organizationsClient } from '../../api/organizations-client';
import { PACKAGE_TIERS } from '../../utils/schoolContractModules';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';
import { useAuth } from '../../../auth/state/AuthProvider';

export type SchoolContractActions = ReturnType<typeof useSchoolContractActions>;

export function useSchoolContractActions(workspace: SchoolWorkspaceState) {
  const { selectedSchool, activeSchoolIdRef, workspaceGenerationRef, contractMutationRef: saving, loadSchoolWorkspace, refreshSchoolFacts, workspaceLoading, contractKnown, contractData, setContractData, contractModules, setContractModules, contractStatus, contractValidFrom, contractValidUntil, contractAllowedPaths, setContractAllowedPaths, contractLogoUrl, contractMaxSeats, setContractMaxSeats, contractMaxClasses, setContractMaxClasses, contractTier, setContractTier, setContractSaving, setContractNotice, contractLoadFailed, setContractError } = workspace;
  const { getCsrfToken, user } = useAuth();
  const actorRef=useRef({id:user?.id,generation:0});
  if(actorRef.current.id!==user?.id)actorRef.current={id:user?.id,generation:actorRef.current.generation+1};
  useLayoutEffect(()=>()=>{actorRef.current.generation++},[user?.id]);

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
      if (!selectedSchool || !user?.id || workspaceLoading || !contractKnown || contractLoadFailed) return;
      const operation:NonNullable<typeof saving.current>={workspace:workspaceGenerationRef.current,actor:actorRef.current.generation};
      if(saving.current?.workspace===operation.workspace&&saving.current.actor===operation.actor)return;
      if (!Number.isInteger(contractMaxSeats)||contractMaxSeats<1||contractMaxSeats>100000||!Number.isInteger(contractMaxClasses)||contractMaxClasses<1||contractMaxClasses>10000) {
        setContractError('أدخل سعة صحيحة بالأعداد الموجبة للمقاعد والفصول.'); return;
      }
      if (contractModules.includes('PATHS_AND_COURSES') && contractAllowedPaths.length===0) {
        setContractError('حدد مساراً تعليمياً واحداً على الأقل عند تفعيل وحدة المسارات. القائمة الفارغة في العقود القديمة تعني إتاحة جميع المسارات.');return;
      }
      if (contractValidFrom && contractValidUntil && contractValidUntil < contractValidFrom) {
        setContractError('تاريخ انتهاء العقد يجب ألا يسبق تاريخ البداية.');
        return;
      }
      const schoolId=selectedSchool.id;
      const isCurrent=()=>activeSchoolIdRef.current===schoolId&&workspaceGenerationRef.current===operation.workspace&&actorRef.current.generation===operation.actor;
      saving.current=operation;
      let confirmed=false,dispatched=false;
      try {
        setContractSaving(true);
        setContractError(null);
        setContractNotice(null);
        const csrf = await getCsrfToken();
        if(!isCurrent())return;
        const payload = {
          status: contractStatus,
          modules: contractModules,
          validFrom: contractValidFrom ? new Date(contractValidFrom).toISOString() : null,
          validUntil: contractValidUntil ? new Date(contractValidUntil).toISOString() : null,
          expectedRevision: contractData?.revision || 0,
          metadata: {
            ...contractData?.metadata,
            packageTier: contractTier,
            allowedPaths: contractAllowedPaths,
            maxSeats: Number(contractMaxSeats) || 0,
            maxClasses: Number(contractMaxClasses) || 0,
            logoUrl: contractLogoUrl.trim(),
            branding: {
              ...contractData?.metadata?.branding,
              subtitle: `${selectedSchool.name} - ترخيص معتمد`,
            },
          },
        };

        dispatched=true;
        const res = await organizationsClient.updateContract(schoolId, payload, csrf);
        if(!isCurrent())return;
        const saved=res.contract;
        if (!saved||saved.schoolId!==schoolId||saved.revision!==payload.expectedRevision+1||saved.status!==payload.status||
            JSON.stringify([...saved.modules].sort())!==JSON.stringify([...payload.modules].sort())||
            JSON.stringify([...(saved.metadata?.allowedPaths||[])].sort())!==JSON.stringify([...payload.metadata.allowedPaths].sort())||
            saved.metadata?.maxSeats!==payload.metadata.maxSeats||saved.metadata?.maxClasses!==payload.metadata.maxClasses||saved.metadata?.packageTier!==payload.metadata.packageTier)throw new Error('تعذر تأكيد حفظ جميع بنود العقد. أعد تحميل العقد قبل إعادة المحاولة.');
        setContractData(saved);
        confirmed=true;
        setContractNotice('تم حفظ بنود العقد والهوية بنجاح.');
      } catch (err: unknown) {
        const msg = err instanceof OrganizationsApiError&&err.status===409?'تغيرت نسخة العقد أو تعارضت البنود. أعد فتح العقد ثم راجع التعديلات.':err instanceof Error ? err.message : 'تعذر حفظ إعدادات العقد';
        if(isCurrent())setContractError(msg);
      } finally {
        if(saving.current===operation){
          saving.current=null;
          if(isCurrent()){
            setContractSaving(false);
            if(operation.deferredRefresh&&confirmed)void loadSchoolWorkspace(operation.deferredRefresh);
            else if(dispatched)refreshSchoolFacts();
          }
        }
      }
    };

  return {
    handleSelectPackageTier,
    handleToggleModule,
    handleTogglePath,
    handleSaveContract,
  };
}
