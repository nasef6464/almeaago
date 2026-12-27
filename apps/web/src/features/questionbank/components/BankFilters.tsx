import { useEffect, useState } from 'react';
import { questionBankClient, type CollectionLabel } from '../api/questionbank-client';
const tones: Record<string,string> = {blue:'bg-sky-100 text-sky-950',red:'bg-rose-100 text-rose-950',green:'bg-emerald-100 text-emerald-950',gray:'bg-slate-100 text-slate-950',violet:'bg-violet-100 text-violet-950'};
export function BankBadges({banks}:{banks?:CollectionLabel[]}){
 if(!banks?.length)return null;
 return <span className="flex flex-wrap items-center gap-1.5">{banks.map(b=><span key={b.id} className={`rounded-full px-2 py-1 text-xs font-bold ${tones[b.color]||tones.gray}`}>{b.name}</span>)}</span>;
}
export function BankFilters({banks,value,onChange,label='فلترة حسب بنك الأسئلة'}:{banks:CollectionLabel[];value:string;onChange:(id:string)=>void;label?:string}){
 if(!banks.length)return null;
 return <div aria-label={label} role="group" className="my-3 flex flex-wrap gap-2">
  {[{id:'',name:'الكل'},...banks].map(b=><button key={b.id||'all'} type="button" aria-pressed={value===b.id} onClick={()=>onChange(b.id)}
    className={`rounded-full border px-3 py-2 text-sm font-bold ${value===b.id?'bg-indigo-700 text-white':'bg-white text-slate-800'}`}>{b.name}</button>)}
 </div>;
}
type BankSurface = 'training' | 'tests' | 'skills' | 'mocks' | 'library';

export function useBankCatalogState(path: string, subject: string, surface: BankSurface) {
  const [revision, setRevision] = useState(0);
  const key = JSON.stringify([path, subject, surface, revision]);
  const enabled = Boolean(path && (surface === 'mocks' || subject));
  const [data, set] = useState<{ key: string; items: CollectionLabel[]; error: boolean }>({ key: '', items: [], error: false });
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    questionBankClient.collectionCatalog(path, subject, surface, controller.signal).then(
      result => { if (!controller.signal.aborted) set({ key, items: result.items, error: false }); },
      () => { if (!controller.signal.aborted) set({ key, items: [], error: true }); },
    );
    return () => controller.abort();
  }, [key, enabled, path, subject, surface]);
  return {
    items: enabled && data.key === key ? data.items : [],
    loading: enabled && data.key !== key,
    error: enabled && data.key === key && data.error,
    retry: () => setRevision(value => value + 1),
  };
}

export function useBankCatalog(path: string, subject: string, surface: BankSurface) {
  return useBankCatalogState(path, subject, surface).items;
}
