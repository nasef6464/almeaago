import {useMemo,useState} from 'react';
import {loadRtlMathCss} from '../../../lib/questionHtml';
import {scienceSymbols,symbolGroups,normalizedExternalSymbol,type SymbolGroup} from '../utils/scienceSymbols';
export function QuestionSymbolPalette({onInsert}:{onInsert:(text:string)=>void}){
  const [group,setGroup]=useState<SymbolGroup|'all'>('all');
  const [query,setQuery]=useState('');
  const [external,setExternal]=useState('');
  const symbols=useMemo(()=>scienceSymbols.filter(s=>(group==='all'||s.group===group)&&(`${s.symbol} ${s.name}`).toLowerCase().includes(query.trim().toLowerCase())),[group,query]);
  const value=normalizedExternalSymbol(external);
  return <details onToggle={e=>{if(e.currentTarget.open)loadRtlMathCss();}} className="rounded-xl border border-indigo-100 p-2">
    <summary className="cursor-pointer font-bold text-indigo-800 text-sm">إدراج رمز من المكتبة أو من الخارج (Ω)</summary>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">
      <label className="text-xs font-bold">الفئة<select aria-label="فئة مكتبة الرموز" className="block w-full rounded-lg border p-2" value={group} onChange={e=>setGroup(e.target.value as SymbolGroup|'all')}><option value="all">كل الرموز</option>{Object.entries(symbolGroups).map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
      <label className="text-xs font-bold">ابحث باسم الرمز أو شكله<input dir="auto" aria-label="بحث الرموز" className="block w-full rounded-lg border p-2" value={query} maxLength={80} onChange={e=>setQuery(e.target.value)}/></label>
    </div>
    <div role="group" aria-label="نتائج الرموز" className="mt-2 flex flex-wrap gap-1.5 max-h-48 overflow-y-auto">
      {symbols.map(({symbol,name,group})=><button type="button" key={group+symbol+name} aria-label={`إدراج ${name} ${symbol}`} title={name} onMouseDown={e=>e.preventDefault()} onClick={()=>onInsert(symbol)} className="min-w-10 min-h-10 rounded-lg border bg-white px-2 text-lg hover:bg-indigo-50 focus-visible:ring-2 focus-visible:ring-indigo-600" style={{fontFamily:'Almeaa Math,Tajawal,sans-serif'}}>{symbol}</button>)}
      {!symbols.length&&<p className="text-xs">لا توجد نتائج.</p>}
    </div>
    <label className="mt-2 block text-xs font-bold">رمز خارجي (الصق الرمز كنص)<input aria-label="رمز خارجي" dir="auto" maxLength={48} value={external} onChange={e=>setExternal(e.target.value)} className="block w-full rounded-lg border p-2"/></label>
    <button type="button" disabled={!value} onMouseDown={e=>e.preventDefault()} onClick={()=>{if(value){onInsert(value);setExternal('');}}} className="mt-1 rounded-lg bg-indigo-600 px-3 py-2 text-white text-xs font-bold disabled:opacity-50">إدراج الرمز الخارجي</button>
  </details>;
}
