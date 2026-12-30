import { useEffect, useMemo, useState } from 'react';
import type { authClient } from '../../auth/api/auth-client';
import type { AdminUsersPagination } from '../../auth/api/auth-types';

export type ImportStaffOption = { id: string; name: string; email: string };
const PAGE_SIZE = 20;
const EMPTY: ImportStaffOption[] = [];
type Request = { search: string; page: number; revision: number };
type Result = { request: Request; kind: 'ready'; items: ImportStaffOption[]; pagination: AdminUsersPagination }
  | { request: Request; kind: 'error' };

export function useImportStaffDirectory(enabled: boolean, client: Pick<typeof authClient, 'adminListUsers'>, selectedIds: string[]) {
  const [searchInput, setSearchInput] = useState('');
  const [request, setRequest] = useState<Request>({search:'',page:1,revision:0});
  const [result, setResult] = useState<Result | null>(null);
  const [remembered, setRemembered] = useState<ImportStaffOption[]>([]);
  const current = result?.request === request ? result : null;
  const items = current?.kind === 'ready' ? current.items : EMPTY;
  const pagination = current?.kind === 'ready' ? current.pagination : null;
  const loading = enabled && !current;
  const failed = current?.kind === 'error';
  const invalidSearch = new TextEncoder().encode(searchInput.trim()).length > 120;

  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    // Permit cleanup of a discarded render before making its request.
    queueMicrotask(() => {
      if (ctrl.signal.aborted) return;
      void client.adminListUsers({role:'teacher',isActive:true,search:request.search,page:request.page,limit:PAGE_SIZE},ctrl.signal)
      .then((response) => {
        if (ctrl.signal.aborted) return;
        const p = response.pagination;
        if (!p || p.page !== request.page || p.limit !== PAGE_SIZE ||
          !Number.isSafeInteger(p.total) || p.total < 0 || p.totalPages !== Math.ceil(p.total / PAGE_SIZE) ||
          !Array.isArray(response.users) || response.users.length > Math.min(PAGE_SIZE,Math.max(0,p.total-(request.page-1)*PAGE_SIZE)) ||
          new Set(response.users.map(u=>u.id)).size !== response.users.length ||
          response.users.some(u=>typeof u.id !== 'string' || !u.id || typeof u.name !== 'string' || typeof u.email !== 'string' ||
            u.status !== 'active' || u.isActive !== true || !Array.isArray(u.roles) || !u.roles.includes('teacher'))) {
          throw new Error('Invalid staff directory page');
        }
        setResult({request,kind:'ready',items:response.users.map(({id,name,email})=>({id,name,email})),pagination:p});
      })
      .catch(() => { if (!ctrl.signal.aborted) setResult({request,kind:'error'}); });
    });
    return () => ctrl.abort();
  }, [client, enabled, request]);

  // Remember only explicitly selected or already assigned labels, not every
  // browsed page. Current IDs remain intact even when their labels are unknown.
  useEffect(() => {
    setRemembered(prev => {
      const map = new Map([...prev,...items].map(item=>[item.id,item]));
      const next = [...new Set(selectedIds)].flatMap(id=>map.has(id)?[map.get(id)!]:[]);
      return next.length === prev.length && next.every((item,i)=>item === prev[i]) ? prev : next;
    });
  }, [items, selectedIds]);
  const options = useMemo(() => [...new Map([...remembered,...items].map(item=>[item.id,item])).values()], [remembered,items]);
  function load(search: string, page: number) {
    if (loading) return;
    setRequest(prev => ({search,page,revision:prev.revision+1}));
  }
  return {
    searchInput,setSearchInput,options,pagination,loading,failed,invalidSearch,appliedSearch:request.search,
    search:()=>{if(!invalidSearch)load(searchInput.trim(),1);},
    retry:()=>load(request.search,request.page),
    previous:()=>{if(request.page>1)load(request.search,request.page-1);},
    next:()=>{if(pagination && request.page<pagination.totalPages)load(request.search,request.page+1);},
  };
}
