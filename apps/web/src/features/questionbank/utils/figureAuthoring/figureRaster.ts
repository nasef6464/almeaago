import { toCanvas } from 'html-to-image';
import {externalFetch} from '../../../../shared/api/http';
import { loadTajawalFontFaceCss } from '../tajawalFontEmbed';
import { FIGURE_WIDTH, FIGURE_HEIGHT, type FigureShape } from './figureScene';
import { paintGeometry } from '../../components/questionCanvas';

const fonts=import.meta.glob('/node_modules/katex/dist/fonts/*.woff2',{query:'?url',import:'default'}) as Record<string,()=>Promise<string>>;
const cssCache=new Map<string,Promise<string>>();
export function figureFontCss(layer:HTMLElement):Promise<string> {
  const families=new Set<string>();
  for(const node of layer.querySelectorAll('.katex span')){
    for(const family of getComputedStyle(node).fontFamily.matchAll(/KaTeX_[A-Za-z0-9]+/g))families.add(family[0]);
  }
  const key=[...families].sort().join(',');
  let cachedFontCss=cssCache.get(key);
  if(!cachedFontCss){cachedFontCss=Promise.all([
    loadTajawalFontFaceCss(),
    import('../../../../assets/math/AlmeaaMath-Regular.woff2?inline').then(x=>`@font-face{font-family:"Almeaa Math";src:url("${x.default}") format("woff2");font-weight:400;}`),
    Promise.all(Object.entries(fonts).filter(([path])=>families.has(path.split('/').at(-1)!.split('-')[0])).map(async ([path,load])=>{
      const name=path.split('/').at(-1)!.replace('.woff2','');
      const [family,variant]=name.split('-');
      const url=new URL(await load(),location.href);
      if(url.origin!==location.origin)throw Error('مصدر خط غير محلي.');
      const response=await externalFetch(url.toString(),{cache:'force-cache'});if(!response.ok)throw Error('تعذر تجهيز الخط الرياضي.');
      const uri=await new Promise<string>((resolve,reject)=>{response.blob().then(blob=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(blob);},reject);});
      return `@font-face{font-family:"${family}";src:url("${uri}") format("woff2");font-weight:${variant.includes('Bold')?'700':'400'};font-style:${variant.includes('Italic')?'italic':'normal'};}`;
    })).then(x=>x.join('\n')),
  ]).then(x=>x.join('\n')).catch(e=>{cssCache.delete(key);throw e;});
    if(cssCache.size>=4)cssCache.clear();cssCache.set(key,cachedFontCss);
  }
  return cachedFontCss;
}

/** Only the controlled local scene layer is captured. This never rasterizes
 * uploaded SVG/HTML, never calls a service, and uploads only the final PNG. */
export async function rasterizeFigure(base:HTMLCanvasElement|null,labels:HTMLElement|null,labelCount:number,shapes:readonly FigureShape[]=[]):Promise<string>{
  const scale=3;
  const out=document.createElement('canvas');
  out.width=FIGURE_WIDTH*scale;out.height=FIGURE_HEIGHT*scale;
  const ctx=out.getContext('2d');
  if(!ctx)throw Error('تعذر إعداد صورة الرسم.');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,out.width,out.height);
  if(base)ctx.drawImage(base,0,0,out.width,out.height);
  ctx.save();ctx.scale(scale,scale);paintGeometry(ctx,shapes);ctx.restore();
  if(labelCount){
    if(!labels)throw Error('تعذر معاينة النصوص فوق الرسم.');
    await document.fonts.ready;
    const bounds=labels.getBoundingClientRect();
    for(const child of labels.children){
      const b=child.getBoundingClientRect();
      if(b.left<bounds.left-1||b.right>bounds.right+1||b.top<bounds.top-1||b.bottom>bounds.bottom+1)
        throw Error('يوجد نص خارج حدود الرسم. حرّكه للداخل قبل الإدراج.');
    }
    const layer=await toCanvas(labels,{
      width:FIGURE_WIDTH,height:FIGURE_HEIGHT,pixelRatio:scale,
      fontEmbedCSS:await figureFontCss(labels),
      style:{position:'static',transform:'none',margin:'0',background:'transparent'},
      skipAutoScale:true,
    });
    const overlay=layer.getContext('2d');
    if(!overlay)throw Error('تعذر تصدير المعادلات فوق الرسم.');
    const pixels=overlay.getImageData(0,0,layer.width,layer.height).data;
    let hasInk=false;for(let i=3;i<pixels.length;i+=4)if(pixels[i]>16){hasInk=true;break;}
    if(!hasInk)throw Error('لم تُرسم النصوص؛ احتفظ بالرسم وحاول مجددًا.');
    ctx.drawImage(layer,0,0,out.width,out.height);
  }
  // Check the final pixels, including erased strokes and white-on-white shapes.
  const pixels=ctx.getImageData(0,0,out.width,out.height).data;
  for(let i=0;i<pixels.length;i+=4){
    if(pixels[i]<250||pixels[i+1]<250||pixels[i+2]<250)return out.toDataURL('image/png');
  }
  throw Error('الرسم فارغ أو غير ظاهر. أضف خطًا بلون واضح قبل الإدراج.');
}
