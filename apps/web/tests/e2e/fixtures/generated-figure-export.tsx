import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource/tajawal/arabic-400.css';
import '@fontsource/tajawal/arabic-700.css';
import '@fontsource/tajawal/latin-400.css';
import '@fontsource/tajawal/latin-700.css';
import '../../../src/app/styles.css';
import {QuestionFigureLibrary} from '../../../src/features/questionbank/components/QuestionFigureLibrary';

function Fixture() {
  const [result,setResult]=useState<{webp:string;report:Record<string,unknown>}>();
  async function inspect(png:string) {
    const decoded=await createImageBitmap(await (await fetch(png)).blob());
    const canvas=document.createElement('canvas');
    canvas.width=decoded.width;canvas.height=decoded.height;
    const ctx=canvas.getContext('2d')!;
    ctx.drawImage(decoded,0,0);decoded.close();
    const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
    const alpha=(x:number,y:number)=>data[(y*canvas.width+x)*4+3];
    const cornerAlphas=[alpha(0,0),alpha(canvas.width-1,0),alpha(0,canvas.height-1),alpha(canvas.width-1,canvas.height-1)];
    let transparent=0, dark=0, light=0, blue=0;
    for(let i=0;i<data.length;i+=4){
      const [r,g,b,a]=data.subarray(i,i+4);
      if(a===0)transparent++;
      if(a>220&&r<100&&g<115&&b<135)dark++;
      if(a>220&&r>235&&g>235&&b>235)light++;
      if(a>90&&b>r+25&&g>r+12)blue++;
    }
    const webp=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',1));
    if(!webp||webp.type!=='image/webp')throw new Error('WebP encoding failed');
    const bitmap=await createImageBitmap(webp);
    ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0);bitmap.close();
    const webpCornerAlpha=ctx.getImageData(0,0,1,1).data[3];
    const reader=new FileReader();
    const webpUrl=await new Promise<string>((resolve,reject)=>{reader.onload=()=>resolve(String(reader.result));reader.onerror=()=>reject(reader.error);reader.readAsDataURL(webp);});
    setResult({webp:webpUrl,report:{width:canvas.width,height:canvas.height,cornerAlphas,webpCornerAlpha,transparentFraction:transparent/(canvas.width*canvas.height),dark,light,blue,webpBytes:webp.size,pngBytes:Math.round(png.length*0.75)}});
  }
  return <main style={{fontFamily:'Tajawal, sans-serif',padding:8,boxSizing:'border-box',maxWidth:'100%',minWidth:0}}>
    <QuestionFigureLibrary onInsert={inspect}/>
    {result&&<section data-testid="generated-comparison" style={{display:'grid',gap:12,gridTemplateColumns:'repeat(auto-fit,minmax(min(300px,100%),1fr))',width:'100%',boxSizing:'border-box',maxWidth:900,margin:'12px auto'}}>
      {['#ffffff','#0f172a'].map(background=><div key={background} style={{background,color:background==='#ffffff'?'#0f172a':'#ffffff',padding:12,border:'1px solid #94a3b8',minWidth:0,boxSizing:'border-box'}}>
        <p>{background==='#ffffff'?'الوضع النهاري':'الوضع الليلي'}</p>
        <img src={result.webp} alt="الرسم المُدرج" style={{width:'100%',maxWidth:420,height:'auto',display:'block',margin:'auto'}}/>
      </div>)}
      <output data-testid="generated-report" style={{display:'none'}}>{JSON.stringify(result.report)}</output>
    </section>}
  </main>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
