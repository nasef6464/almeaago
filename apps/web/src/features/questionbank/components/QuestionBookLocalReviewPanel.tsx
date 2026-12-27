import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { taxonomyAdminClient } from '../../taxonomy/api/taxonomy-admin-client';
import { buildFactoryTaxonomyScope, buildFactoryTaxonomySnapshotId } from '../utils/factoryContract';
import { buildBookWorkPacket, verifyBookSuggestion, type BookTextSpan, type BookWorkPacket } from '../utils/questionBookWorkPacket';
import type { BookImportHandoff } from '../utils/questionBookHandoff';
import { computeSha256Hex } from '../utils/webpCropFidelity';

async function selectedPacket(book: BookImportHandoff, candidateId: string, pathId: string, subjectId: string) {
  const pageInfo=book.pages.find(p=>p.page===book.selectedPage);
  const candidate=pageInfo?.candidates.find(c=>c.id===candidateId);
  if (!pageInfo || !candidate || candidate.source!=='pdf_text_layout') throw new Error('manual');
  const bootstrap=await taxonomyAdminClient.bootstrap();
  const scope=buildFactoryTaxonomyScope(bootstrap,pathId,subjectId);
  if (!scope.snapshot) throw new Error('stale');
  const bytes=await book.file.arrayBuffer();
  if (await computeSha256Hex(bytes)!==book.sha256) throw new Error('source');
  const task=pdfjsLib.getDocument({data:new Uint8Array(bytes),disableAutoFetch:true,disableStream:true});
  try {
    const doc=await task.promise;
    if(doc.numPages!==book.pageCount)throw new Error('source');
    const page=await doc.getPage(book.selectedPage);
    const viewport=page.getViewport({scale:1.2});
    if(Math.floor(viewport.width)!==pageInfo.width || Math.floor(viewport.height)!==pageInfo.height || viewport.rotation!==0)throw new Error('geometry');
    const text=await page.getTextContent({disableNormalization:true});
    const spans:BookTextSpan[]=[];
    for(const [index,item] of text.items.entries()){
      if(!('str' in item)||!item.str.trim())continue;
      const tx=pdfjsLib.Util.transform(viewport.transform,item.transform);
      const fontSize=Math.max(8,Math.hypot(tx[0],tx[1]));
      const pt=viewport.convertToViewportPoint(item.transform[4],item.transform[5]);
      const h=Math.max(fontSize,(item.height||fontSize)*1.2);
      const rect={x:Math.max(0,pt[0]),y:Math.max(0,pt[1]-h),w:Math.max(4,item.width*1.2),h};
      const c=candidate.rect;
      const intersects=rect.x<c.x+c.w&&c.x<rect.x+rect.w&&rect.y<c.y+c.h&&c.y<rect.y+rect.h;
      if(intersects&&Math.abs(tx[1])>0.01)throw new Error('rotated_text');
      spans.push({id:'s'+index,text:item.str,rect});
    }
    return await buildBookWorkPacket({sourcePdfSha256:book.sha256,physicalPage:book.selectedPage,pageCount:book.pageCount,
      viewport:{width:pageInfo.width,height:pageInfo.height,scale:1.2,rotation:viewport.rotation},candidateRect:candidate.rect,
      scope:{pathId,subjectId,taxonomySnapshot:buildFactoryTaxonomySnapshotId(scope),skillCodes:scope.skills.map(s=>s.code)},spans});
  } finally { await task.destroy().catch(()=>undefined); }
}

export function QuestionBookLocalReviewPanel({book,pathId,subjectId}: {book:BookImportHandoff;pathId:string;subjectId:string}) {
  const [choice,setChoice]=useState('');
  const [rights,setRights]=useState(false);
  const [packet,setPacket]=useState<BookWorkPacket|null>(null);
  const [suggestion,setSuggestion]=useState<ReturnType<typeof verifyBookSuggestion>|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const generation=useRef(0);
  useEffect(()=>()=>{generation.current++},[]);
  const candidates=book.pages.find(p=>p.page===book.selectedPage)?.candidates.filter(c=>c.source==='pdf_text_layout')??[];

  function reset() { generation.current++;setPacket(null);setSuggestion(null);setError('');setBusy(false); }
  async function downloadPacket() {
    if(!choice||!rights||busy||!pathId||!subjectId)return;
    const token=++generation.current;setBusy(true);setError('');setPacket(null);setSuggestion(null);
    try {
      const result=await selectedPacket(book,choice,pathId,subjectId);
      if(generation.current!==token)return;
      const blob=new Blob([JSON.stringify(result,null,2)+'\n'],{type:'application/json'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download='book-candidate-'+result.packetId+'.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      setPacket(result);
    }catch{if(generation.current===token)setError('النص غير مكتمل أو متداخل، أو التصنيف غير متاح. استخدم القص والمراجعة اليدوية دون تخمين.');}
    finally{if(generation.current===token)setBusy(false);}
  }
  async function readSuggestion(file:File) {
    if(!packet||busy)return;
    if(file.size>64*1024){setSuggestion(null);setError('ملف الاقتراح أكبر من الحد المسموح.');return;}
    const token=++generation.current;setError('');setSuggestion(null);setBusy(true);
    try{
      const raw=JSON.parse(await file.text());
      const result=verifyBookSuggestion(packet,raw);
      // Recheck current authorized scope after returning from an offline model.
      const current=buildFactoryTaxonomyScope(await taxonomyAdminClient.bootstrap(),pathId,subjectId);
      if(!current.snapshot||buildFactoryTaxonomySnapshotId(current)!==packet.scope.taxonomySnapshot)throw new Error('stale');
      if(generation.current===token)setSuggestion(result);
    }catch{if(generation.current===token)setError('تعذر مطابقة الاقتراح مع الملف والمرشح والتصنيف الحالي. أعد تصدير المرشح.');}
    finally{if(generation.current===token)setBusy(false);}
  }
  const textFor=(ids:string[])=>ids.map(id=>packet?.spans.find(s=>s.id===id)?.text??'').join(' ');
  return (
    <section className="space-y-3 rounded-xl border border-sky-300 bg-white p-3 text-sm" aria-label="مساعد مراجعة النص المحلي" aria-busy={busy} dir="rtl">
      <h3 className="font-black text-slate-900">مساعد مراجعة النص المحلي (تجريبي)</h3>
      <p className="text-slate-700">اختر مرشحًا نصيًا من صفحة البدء. تُنزّل حزمة محلية للمراجعة مع Ollama المثبّت مسبقًا؛ لا تُرفع للمنصة، ولا تُملأ إجابات أو أرقام مطبوعة تلقائيًا. الصور والمسح الضوئي والتداخل تُراجع بالقص اليدوي.</p>
      {candidates.length===0?<p>لا توجد مرشحات نصية لهذه الصفحة؛ استخدم القص اليدوي.</p>:(
        <>
          <label className="block font-bold">المرشح
            <select className="mt-1 block w-full rounded-lg border p-2" value={choice} onChange={e=>{reset();setChoice(e.target.value);}}>
              <option value="">اختر مرشحًا</option>
              {candidates.map((c,i)=><option key={c.id} value={c.id}>{i+1} — {c.textPreview}</option>)}
            </select>
          </label>
          <label className="flex items-start gap-2"><input type="checkbox" checked={rights} onChange={e=>{reset();setRights(e.target.checked);}}/>أؤكد أن لدي الإذن بتحليل هذا النص محليًا، مع مراجعة حقوق النشر قبل الاستيراد.</label>
          <button type="button" className="rounded-lg border p-2 font-bold disabled:opacity-40" disabled={busy||!choice||!rights||!pathId||!subjectId} onClick={()=>void downloadPacket()}>تنزيل حزمة المرشح النصي</button>
        </>
      )}
      {error?<p role="alert" className="text-red-700">{error}</p>:null}
      {packet?<div className="space-y-2">
        <p role="status">حزمة المراجعة جاهزة. ضعها داخل مجلد حزمة تصدير المصنع، واتبع أمر extract الوارد في README_AR.md بعد فصل الإنترنت عن جهاز النموذج.</p>
        <p className="break-all text-xs" dir="ltr">book-candidate-{packet.packetId}.json</p>
        <label className="block font-bold">فتح ملف suggestions.json للمراجعة فقط
          <input type="file" accept="application/json,.json" disabled={busy} className="block w-full" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void readSuggestion(f);}}/>
        </label>
      </div>:null}
      {suggestion?<div className="rounded-lg border p-3">
        <p className="font-black">اقتراح للمراجعة فقط — الإجابة غير معروفة</p>
        {suggestion.status==='needs_manual'?<p>لم يتمكن المساعد من فصل السؤال والخيارات؛ استخدم القص اليدوي.</p>:<>
          <p>{textFor(suggestion.stemSpanIds)}</p>
          <ol className="list-decimal ps-6">{suggestion.optionSpanIds.map((ids,i)=><li key={i}>{textFor(ids)}</li>)}</ol>
          <p>المهارة المقترحة: {suggestion.skillCode??'غير محددة'}</p>
        </>}
        <p>تحقق من المصدر بصريًا؛ لن يُغيّر الاقتراح النص أو القص أو الإجابة أو قاعدة البيانات.</p>
      </div>:null}
    </section>
  );
}
