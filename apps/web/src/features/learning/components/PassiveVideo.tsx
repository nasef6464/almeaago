import {useState} from 'react';
import {resolvePassiveVideoSource,type PassiveVideoContext,type PassiveVideoSource} from './passiveVideoSource';

function Media({source,title,className,trailer}:{source:PassiveVideoSource;title:string;className:string;trailer:boolean}){
  const [failed,setFailed]=useState(false);
  if(failed)return <p role="alert" className="rounded-2xl bg-amber-50 p-4 text-sm font-bold text-amber-900">تعذر تشغيل الفيديو. يرجى مراجعة الرابط أو المحاولة لاحقًا.</p>;
  if(source.kind==='iframe')return <iframe src={source.url} title={title} className={className}
    loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allow={trailer?'accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture':undefined}
    allowFullScreen onError={()=>setFailed(true)}/>;
  return <video src={source.url} aria-label={title} className={className} controls autoPlay={source.autoPlay}
    preload={source.preload} onError={()=>setFailed(true)}/>;
}

export function PassiveVideo({url,title,context,className}:{url:string;title:string;context:PassiveVideoContext;className:string}){
  const source=resolvePassiveVideoSource(url,context);
  const missing=typeof url==='string'&&!url.trim();
  if(!source)return <p role={missing?'status':'alert'} className="rounded-2xl bg-amber-50 p-4 text-sm font-bold text-amber-900">
    {missing?'لا يوجد فيديو مضاف لهذا الدرس بعد.':'رابط الفيديو غير صالح أو مصدره غير مدعوم في هذه المعاينة.'}
  </p>;
  return <Media key={JSON.stringify([source,context.mode])} source={source} title={title} className={className} trailer={context.mode==='trailer'}/>;
}
