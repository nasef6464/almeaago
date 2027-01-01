import { buildAuthoringGuide } from '../utils/factoryAuthoringGuide';
import { useEffect, useMemo, useRef, useState } from 'react';
import { allocateAuthoringRequest, buildFactoryAuthoringRequest, type AuthoringRequestOptions, type AuthoringSourceDeclaration } from '../utils/factoryAuthoringRequest';
import type { QuestionFactoryKit } from '../utils/questionFactoryKit';
import { factorySkillLinks } from '../utils/factoryContract';
import { downloadQuestionFactoryBundle } from '../utils/questionFactoryExportBundle';

export function QuestionAuthoringRequestPanel({loadKit,canExport}:{loadKit:()=>Promise<QuestionFactoryKit|null>;canExport:boolean}) {
  const [kit,setKit]=useState<QuestionFactoryKit|null>(null);
  const [count,setCount]=useState('20');
  const [selection,setSelection]=useState<string[]>([]);
  const [language,setLanguage]=useState<AuthoringRequestOptions['language']>('ar');
  const [mathDirection,setMathDirection]=useState<AuthoringRequestOptions['mathDirection']>('rtl');
  const [optionLabelStyle,setOptionLabelStyle]=useState<AuthoringRequestOptions['optionLabelStyle']>('arabic');
  const [bankId,setBankId]=useState('');
  const [sourceDeclaration,setSourceDeclaration]=useState<AuthoringSourceDeclaration>({mode:'original',title:'',reference:'',rights:'unknown'});
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [ready,setReady]=useState('');
  const revision=useRef(0);
  const requestIdRef=useRef('');
  useEffect(()=>()=>{revision.current++;},[]);
  const allocation=useMemo(()=>{
    try{return allocateAuthoringRequest(Number(count),selection);}catch{return [];}
  },[count,selection]);
  const selectableSkills=kit?.skills.filter(skill=>factorySkillLinks(kit,skill.code))??[];
  const byCode=new Map(allocation.map(item=>[item.skillCode,item.count]));

  async function loadSkills() {
    if(busy||!canExport)return;
    const token=++revision.current;setBusy(true);setError('');setReady('');setKit(null);setSelection([]);setBankId('');requestIdRef.current='';
    try{
      const current=await loadKit();
      if(revision.current!==token)return;
      if(!current||current.skills.length===0)throw new Error('empty');
      setKit(current);
      setMathDirection(current.presentationDefault.mathDirection);
      setOptionLabelStyle(current.presentationDefault.optionLabelStyle);
    }catch{if(revision.current===token)setError('تعذر تحميل المهارات النشطة. تحقق من المسار والمادة ثم أعد المحاولة.');}
    finally{if(revision.current===token)setBusy(false);}
  }
  function changed() {setReady('');setError('');requestIdRef.current='';}
  async function download(format:'zip'|'json'|'guide'|'copy'|'txt') {
    if(!canExport||!kit||busy||!allocation.length)return;
    const token=++revision.current;setBusy(true);setReady('');setError('');
    try{
      const fresh=await loadKit();
      if(revision.current!==token)return;
      if(!fresh||fresh.taxonomySnapshot!==kit.taxonomySnapshot||fresh.scope.pathId!==kit.scope.pathId||fresh.scope.subjectId!==kit.scope.subjectId||
        selection.some(code=>fresh.skills.find(s=>s.code===code)?.id!==kit.skills.find(s=>s.code===code)?.id)||
        (bankId&&fresh.collections.find(b=>b.id===bankId)?.name!==kit.collections.find(b=>b.id===bankId)?.name)){
        setError('تغيّر التصنيف أو البنك؛ حدّث قائمة المهارات وأعد اختيار التوزيع.');return;
      }
      const requestId=requestIdRef.current||crypto.randomUUID().replace(/-/g,'').toUpperCase();
      const request=buildFactoryAuthoringRequest(fresh,{count:Number(count),skillCodes:selection,language,mathDirection,optionLabelStyle,requestId,bankId,sourceDeclaration});
      requestIdRef.current=requestId;
      if(format==='guide'||format==='copy'||format==='txt'){
        const guide=buildAuthoringGuide(fresh,request);
        const prompt=guide.instructions.join('\n');
        if(format==='copy'){
          try { await navigator.clipboard.writeText(prompt); }
          catch { setError('تعذر النسخ. نزّل التعليمات بصيغة TXT.');return; }
          setReady('نُسخت التعليمات. أرفق قالب JSON والمصدر المصرح به عند الحاجة.');
          return;
        }
        const txt=format==='txt';
        const url=URL.createObjectURL(new Blob([txt?prompt:JSON.stringify(guide,null,2)],{type:txt?'text/plain;charset=utf-8':'application/json'}));
        const a=document.createElement('a');
        a.href=url;a.download=txt?'authoring-instructions.txt':'authoring-guide.json';
        a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        setReady(txt?'تم تجهيز التعليمات. أرفق معها القالب.':'استورد محتوى resultTemplate فقط بعد تعبئته ومراجعته.');
        return;
      }
      if(format==='zip')downloadQuestionFactoryBundle(fresh,request);
      else{
        const url=URL.createObjectURL(new Blob([JSON.stringify(request,null,2)+'\n'],{type:'application/json'}));
        const a=document.createElement('a');a.href=url;a.download='authoring-request.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }
      setReady('تم تجهيز طلب '+request.count+' سؤال. أرسل الطلب للوكيل مع حزمة المصنع، ولا تستورد الطلب نفسه.');
    }catch{if(revision.current===token)setError('تعذر تجهيز طلب التأليف. راجع العدد والمهارات وأعد المحاولة.');}
    finally{if(revision.current===token)setBusy(false);}
  }
  const missingSource=sourceDeclaration.mode==='authorized_reference'&&!sourceDeclaration.title.trim()&&!sourceDeclaration.reference.trim();
  return (
    <section aria-label="طلب تأليف دفعة أسئلة" className="mt-4 space-y-3 rounded-2xl border border-emerald-200 bg-white p-4 text-sm" aria-busy={busy}>
      <h3 className="font-black text-slate-900">طلب تأليف دفعة أسئلة</h3>
      <p className="text-xs leading-6 text-slate-700">لإنشاء أسئلة نصية جديدة، اختر العدد والمهارات ثم نزّل القالب مع التعليمات. القالب لا يحتوي على الكتاب. أرفق المصدر المصرح به بنفسك عند الحاجة.</p>
      <button type="button" disabled={!canExport||busy} onClick={()=>void loadSkills()} className="rounded-xl border border-emerald-300 px-3 py-2 font-bold text-emerald-900 disabled:opacity-50">{kit?'تحديث قائمة المهارات':'تحميل المهارات للتوزيع'}</button>
      {kit?<>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block font-bold">عدد الأسئلة (1–100)
            <input type="number" min={1} max={100} step={1} value={count} disabled={busy} onChange={e=>{setCount(e.target.value);changed();}} className="mt-1 block w-28 rounded-lg border px-3 py-2"/>
          </label>
          {[20,100].map(n=><button type="button" key={n} disabled={busy} onClick={()=>{setCount(String(n));changed();}} aria-pressed={count===String(n)} className="rounded-lg border px-3 py-2 font-bold">{n} سؤال</button>)}
        </div>
        <fieldset disabled={busy}>
          <legend className="mb-2 font-bold">المهارات المراد التأليف فيها</legend>
          <p className="mb-2 text-xs text-slate-600">اختر المهارة الفرعية الدقيقة عند وجود فروع نشطة؛ تُعرض للتأليف المهارات الرئيسية التي لا فروع لها والمهارات الفرعية فقط.</p>
          <div className="mb-2 flex flex-wrap gap-2">
            <button type="button" onClick={()=>{setSelection(selectableSkills.map(s=>s.code));changed();}} className="rounded-lg border px-2 py-1">اختيار الكل</button>
            <button type="button" onClick={()=>{setSelection([]);changed();}} className="rounded-lg border px-2 py-1">إلغاء الاختيار</button>
          </div>
          <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2">
            {selectableSkills.map(skill=><label key={skill.id} className="flex items-center gap-2 rounded px-1 py-1">
              <input type="checkbox" checked={selection.includes(skill.code)} onChange={e=>{setSelection(prev=>e.target.checked?[...prev,skill.code]:prev.filter(c=>c!==skill.code));changed();}}/>
              <span className="min-w-0 flex-1 break-words">{skill.name} <span dir="ltr" className="text-xs text-slate-500">({skill.code})</span></span>
              {selection.includes(skill.code)?<span className="font-black">{byCode.get(skill.code)??'—'} سؤال</span>:null}
            </label>)}
          </div>
        </fieldset>
        <p role="status" className="rounded-lg bg-emerald-50 p-2 font-bold">المهارات المحددة: {selection.length} — مجموع التوزيع: {allocation.reduce((sum,item)=>sum+item.count,0)} / {count||'—'} سؤال</p>
        {selection.length>Number(count)?<p className="text-amber-800">عدد المهارات أكبر من عدد الأسئلة. اختر مجموعة أصغر أو زد العدد؛ لن تُحذف أي مهارة تلقائيًا.</p>:null}
        <p className="text-xs text-slate-600">التوزيع متساوٍ، وتُمنح الأسئلة المتبقية للمهارات حسب ترتيب رمز المهارة. الأعداد معروضة أمام كل مهارة.</p>
        <fieldset disabled={busy} className="grid gap-2 rounded-lg border p-3">
          <legend className="font-bold">البنك والمصدر وحقوق الاستخدام (للمراجعة)</legend>
          <label>البنك المطلوب (اختياري)<select value={bankId} onChange={e=>{setBankId(e.target.value);changed();}} className="block w-full rounded-lg border p-2">
            <option value="">بدون بنك محدد</option>{kit.collections.map(bank=><option key={bank.id} value={bank.id}>{bank.name}</option>)}
          </select></label>
          <label>نوع المصدر<select value={sourceDeclaration.mode} onChange={e=>{setSourceDeclaration(prev=>({...prev,mode:e.target.value as AuthoringSourceDeclaration['mode']}));changed();}} className="block w-full rounded-lg border p-2">
            <option value="original">تأليف أسئلة أصلية جديدة</option><option value="authorized_reference">مرجع مأذون به لتأليف أسئلة أصلية</option>
          </select></label>
          <label>عنوان المصدر (اختياري)<input value={sourceDeclaration.title} maxLength={200} onChange={e=>{setSourceDeclaration(prev=>({...prev,title:e.target.value}));changed();}} className="block w-full rounded-lg border p-2"/></label>
          <label>مرجع المصدر (اختياري)<input value={sourceDeclaration.reference} maxLength={400} onChange={e=>{setSourceDeclaration(prev=>({...prev,reference:e.target.value}));changed();}} className="block w-full rounded-lg border p-2"/></label>
          <label>حقوق الاستخدام<select value={sourceDeclaration.rights} onChange={e=>{setSourceDeclaration(prev=>({...prev,rights:e.target.value as AuthoringSourceDeclaration['rights']}));changed();}} className="block w-full rounded-lg border p-2">
            <option value="unknown">لم تُراجع الحقوق بعد</option><option value="operator_confirmed">أؤكد أن لدي إذن الاستخدام</option>
          </select></label>
          {missingSource?<p className="text-amber-800">أدخل عنوان المرجع أو بياناته قبل التصدير.</p>:null}
          <p className="text-xs text-slate-600">الإقرار من المستخدم وليس تحققًا من الترخيص. البنك والمصدر والحقوق تعليمات داخل الطلب فقط. إذا أردت نقل أسئلة كتاب فعلية، استخدم مصنع الكتب لتوثيق أصلها.</p>
        </fieldset>
        <p className="text-xs text-slate-600">العقد الحالي يدعم اختيارًا من متعدد: نص السؤال، 2–12 خيارًا، الإجابة بمؤشر يبدأ من صفر، الشرح، المهارة، العرض والمصدر. الصعوبة الافتراضية متوسطة؛ ليست حقلًا في حزمة v1.</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <label>لغة المحتوى<select disabled={busy} value={language} onChange={e=>{setLanguage(e.target.value as typeof language);changed();}} className="block w-full rounded-lg border p-2"><option value="ar">العربية</option><option value="en">English</option></select></label>
          <label>اتجاه الرياضيات<select disabled={busy} value={mathDirection} onChange={e=>{setMathDirection(e.target.value as typeof mathDirection);changed();}} className="block w-full rounded-lg border p-2"><option value="rtl">من اليمين لليسار</option><option value="ltr">من اليسار لليمين</option></select></label>
          <label>حروف الاختيارات<select disabled={busy} value={optionLabelStyle} onChange={e=>{setOptionLabelStyle(e.target.value as typeof optionLabelStyle);changed();}} className="block w-full rounded-lg border p-2"><option value="arabic">أ ب ج د</option><option value="latin">A B C D</option></select></label>
        </div>
        <div className="flex flex-wrap gap-2">
          <p className="w-full">{kit.scope.pathName} / {kit.scope.subjectName} · {kit.collections.find(b=>b.id===bankId)?.name || 'دون بنك محدد'} · {selection.length} مهارات · {kit.generatedAt.slice(0,10)}</p>
          {([['guide','تنزيل قالب JSON مع تعليمات الذكاء الاصطناعي'],['copy','نسخ البرومبت'],['txt','تنزيل التعليمات TXT']] as const).map(([format,label])=>(
            <button key={format} type="button" disabled={!canExport||busy||!allocation.length||missingSource} onClick={()=>void download(format)} className="rounded-xl border border-emerald-700 px-3 py-2 font-bold text-emerald-900 disabled:opacity-40">{label}</button>
          ))}
          <button type="button" disabled={busy||!allocation.length||missingSource} onClick={()=>void download('zip')} className="rounded-xl bg-emerald-700 px-3 py-2 font-black text-white disabled:opacity-40">تنزيل حزمة طلب التأليف (ZIP)</button>
          <button type="button" disabled={busy||!allocation.length||missingSource} onClick={()=>void download('json')} className="rounded-xl border px-3 py-2 font-bold disabled:opacity-40">تنزيل طلب التأليف (JSON)</button>
        </div>
      </>:null}
      {error?<p role="alert" className="text-red-700">{error}</p>:null}
      {ready?<p role="status" className="font-bold text-emerald-900">{ready}</p>:null}
    </section>
  );
}
