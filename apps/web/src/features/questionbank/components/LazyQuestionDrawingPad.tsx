import { lazy, useRef, useState, Suspense } from 'react';
import { RouteErrorBoundary } from '../../../shared/components/RouteErrorBoundary';
import type { QuestionDrawingPadProps } from './QuestionDrawingPad';

export function OptionDrawing({index,disabled,upload,assetId}:{
  assetId?:string;index:number;disabled:boolean;upload:(index:number,file:File,remember?:(id:string,csrf?:string)=>Promise<boolean>)=>Promise<boolean>;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const close=()=>{dialog.current?.close();setOpen(false);setError('');};
  async function insert(dataUrl:string,remember?:(id:string,csrf?:string)=>Promise<boolean>){
    if(saving||disabled)return;
    setSaving(true);setError('');
    try{
      const prefix='data:image/png;base64,';
      if(!dataUrl.startsWith(prefix))throw Error();
      const bytes=Uint8Array.from(atob(dataUrl.slice(prefix.length)),c=>c.charCodeAt(0));
      const file=new File([bytes], 'option-'+(index+1)+'.png',{type:'image/png'});
      if(await upload(index,file,remember))close();
      else setError('تعذّر إدراج الرسم. راجع كود السؤال وحالة الرفع ثم أعد المحاولة.');
    }catch{setError('تعذّر تجهيز رسم الخيار. احتفظ بالمصدر وأعد المحاولة.');}
    finally{setSaving(false);}
  }
  return <>
    <button type="button" disabled={disabled} className="rounded-lg border px-3 py-1 text-xs font-bold text-indigo-800"
      onClick={()=>{setOpen(true);dialog.current?.showModal();}}>{index<0?'تعديل رسم السؤال':'رسم للخيار '+(index+1)}</button>
    <dialog ref={dialog} dir="rtl" aria-label={index<0?'رسم السؤال':'رسم الخيار '+(index+1)}
      onCancel={event=>{event.preventDefault();if(!saving)close();}}
      className="m-auto max-h-[92dvh] w-[min(96vw,56rem)] overflow-auto rounded-xl p-3 backdrop:bg-slate-900/40">
      {open && <>
        <button type="button" disabled={saving} onClick={close}>إغلاق لوحة الرسم</button>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <LazyQuestionDrawingPad assetId={assetId} optionNumber={index<0?undefined:index+1} onInsertImage={insert}/>
      </>}
    </dialog>
  </>;
}

const QuestionDrawingPadLazy = lazy(() =>
  import('./QuestionDrawingPad').then((m) => ({
    default: m.QuestionDrawingPad,
  })),
);

export function LazyQuestionDrawingPad(props: QuestionDrawingPadProps) {
  return (
    <RouteErrorBoundary compact title="تعذر تحميل لوحة الرسم">
      <Suspense
        fallback={
          <div
            role="status"
            className="rounded-2xl border border-indigo-100 bg-indigo-50/40 px-4 py-8 text-center text-xs font-bold text-indigo-800"
          >
            جارٍ تحميل لوحة الرسم…
          </div>
        }
      >
        <QuestionDrawingPadLazy {...props} />
      </Suspense>
    </RouteErrorBoundary>
  );
}
