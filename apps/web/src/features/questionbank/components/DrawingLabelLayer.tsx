import { useEffect,useRef,useState,type PointerEvent, type RefObject } from 'react';
import { QuestionRichContent } from '../../../shared/components/QuestionRichContent';
import { FIGURE_WIDTH,FIGURE_HEIGHT,figureLabelPosition,type FigureLabel } from '../utils/figureAuthoring/figureScene';
import { localizeStandaloneNumerals } from '../../../lib/rtlMath/arabicRtlMath';

export function DrawingLabelLayer({labels,selected,layerRef,onSelect,onMove,onBeginMove}:{
  labels:readonly FigureLabel[];selected:string|null;layerRef:RefObject<HTMLDivElement|null>;
  onSelect:(id:string)=>void;onMove:(id:string,x:number,y:number)=>void;onBeginMove:()=>void;
}){
  const outer=useRef<HTMLDivElement>(null);
  const drag=useRef<{id:string;x:number;y:number;startX:number;startY:number;moved:boolean}|null>(null);
  const [scale,setScale]=useState(1);
  useEffect(()=>{
    const node=outer.current;if(!node)return;
    const measure=()=>setScale(node.getBoundingClientRect().width/FIGURE_WIDTH);
    const observer=new ResizeObserver(measure);observer.observe(node);measure();return ()=>observer.disconnect();
  },[]);
  const down=(e:PointerEvent<HTMLButtonElement>,label:FigureLabel)=>{
    e.stopPropagation();onSelect(label.id);e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={id:label.id,x:label.x,y:label.y,startX:e.clientX,startY:e.clientY,moved:false};
  };
  const move=(e:PointerEvent<HTMLButtonElement>)=>{
    const active=drag.current;if(!active||!scale)return;
    const dx=(e.clientX-active.startX)/scale,dy=(e.clientY-active.startY)/scale;
    if(!active.moved){if(Math.hypot(dx,dy)<3)return;active.moved=true;onBeginMove();}
    const p=figureLabelPosition(active.x+dx,active.y+dy);onMove(active.id,p.x,p.y);
  };
  return <div ref={outer} className="pointer-events-none absolute inset-0" aria-label="النصوص والمعادلات على الرسم">
    {/* Capture layer has no interactive elements or selection chrome. */}
    <div ref={layerRef} className="pointer-events-none absolute top-0 left-0" style={{width:FIGURE_WIDTH,height:FIGURE_HEIGHT,transform:`scale(${scale})`,transformOrigin:'top left',fontFamily:'Tajawal, sans-serif'}}>
      {labels.map(label=><div key={label.id} data-figure-label={label.id} style={{position:'absolute',left:label.x,top:label.y,transform:'translate(-50%,-50%)',fontSize:label.size,color:label.color,lineHeight:1.45,fontWeight:label.textStyle?.bold===false?400:700,fontStyle:label.textStyle?.italic?'italic':'normal',textDecoration:label.textStyle?.underline?'underline':'none',whiteSpace:'nowrap'}} dir={label.direction}>
        {label.kind==='math'?<QuestionRichContent value={'$'+label.source+'$'} presentation={{mathDirection:label.direction,numericStyle:label.numericStyle}}/>:<span>{localizeStandaloneNumerals(label.source,label.numericStyle==='context'?(label.direction==='rtl'?'arabic-indic':'western'):label.numericStyle)}</span>}
      </div>)}
    </div>
    <div className="pointer-events-none absolute top-0 left-0" style={{width:FIGURE_WIDTH,height:FIGURE_HEIGHT,transform:`scale(${scale})`,transformOrigin:'top left'}}>
      {labels.map(label=><button type="button" key={label.id} aria-label={`تحريك ${label.kind==='math'?'المعادلة':'النص'} ${label.source}`} aria-pressed={label.id===selected} onPointerDown={e=>down(e,label)} onPointerMove={move} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onClick={()=>onSelect(label.id)} onKeyDown={e=>{
        const offset:Record<string,[number,number]>={ArrowLeft:[-2,0],ArrowRight:[2,0],ArrowUp:[0,-2],ArrowDown:[0,2]};const delta=offset[e.key];if(!delta)return;e.preventDefault();onSelect(label.id);onBeginMove();const p=figureLabelPosition(label.x+delta[0],label.y+delta[1]);onMove(label.id,p.x,p.y);
      }} className={`pointer-events-auto absolute touch-none cursor-move rounded border-2 ${label.id===selected?'border-indigo-500':'border-transparent'} focus-visible:border-indigo-700`} style={{left:label.x,top:label.y,width:Math.max(36,label.size*1.3),height:Math.max(36,label.size*1.4),transform:'translate(-50%,-50%)'}}/>)}
    </div>
  </div>;
}
