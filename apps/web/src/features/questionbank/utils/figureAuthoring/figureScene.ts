import type { NumericStyle, QuestionMathDirection } from '../../../../shared/questionPresentation';
import { validateFormulaLatex } from '../questionFormulaComposer.ts';

export const FIGURE_WIDTH = 720, FIGURE_HEIGHT = 360;
export const MAX_LABELS = 24;
const MAX_SCENE_BYTES = 4_000_000;
const pngData = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
export type FigureLabel = {
  id: string;
  kind: 'text' | 'math';
  source: string;
  textStyle?: {bold:boolean;italic:boolean;underline:boolean};
  x: number;
  y: number;
  size: number;
  color: string;
  direction: QuestionMathDirection;
  numericStyle: NumericStyle;
};
export type FigureScene = {version:1; width:720; height:360; basePng:string; labels:FigureLabel[]};

const finite = (value:unknown,min:number,max:number):value is number =>
  typeof value==='number' && Number.isFinite(value) && value>=min && value<=max;
const record = (x:unknown):x is Record<string,unknown> => !!x && typeof x==='object' && !Array.isArray(x);
const exact = (x:Record<string,unknown>, keys:string[])=>Object.keys(x).length===keys.length&&Object.keys(x).every(k=>keys.includes(k));

export function validateFigureLabel(value:unknown):value is FigureLabel {
  if (!record(value)||!exact(value,['id','kind','source','x','y','size','color','direction','numericStyle',...('textStyle' in value?['textStyle']:[])]))return false;
  if ('textStyle' in value && (value.kind!=='text'||!record(value.textStyle)||
      !exact(value.textStyle,['bold','italic','underline'])||
      !Object.values(value.textStyle).every(flag=>typeof flag==='boolean')))return false;
  if(typeof value.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(value.id)||
    (value.kind!=='math'&&value.kind!=='text')||typeof value.source!=='string'||
    !value.source.trim()||value.source.length>512||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value.source)||
    !finite(value.x,0,FIGURE_WIDTH)||!finite(value.y,0,FIGURE_HEIGHT)||!finite(value.size,12,56)||
    typeof value.color!=='string'||!/^#[a-f0-9]{6}$/i.test(value.color)||
    (value.direction!=='rtl'&&value.direction!=='ltr')||
    !['context','preserve','arabic-indic','western'].includes(String(value.numericStyle)))return false;
  // Reading/exporting existing editable scenes keeps the original syntax-only
  // contract. The question-content authoring warning must not invalidate files.
  return value.kind!=='math'||validateFormulaLatex(value.source,value.direction,'syntax')===null;
}

function basePngHasExpectedHeader(value:string):boolean {
  if (!pngData.test(value)) return false;
  try {
    const header=Uint8Array.from(atob(value.slice('data:image/png;base64,'.length,'data:image/png;base64,'.length+32)),c=>c.charCodeAt(0));
    if(header.length<24||header.slice(0,8).join(',')!=='137,80,78,71,13,10,26,10'||String.fromCharCode(...header.slice(12,16))!=='IHDR')return false;
    const view=new DataView(header.buffer);
    return view.getUint32(8)===13&&view.getUint32(16)===FIGURE_WIDTH&&view.getUint32(20)===FIGURE_HEIGHT;
  }catch{return false;}
}
export function parseFigureScene(source:string):FigureScene {
  if(source.length>MAX_SCENE_BYTES)throw Error('ملف الرسم أكبر من الحد المسموح.');
  const v:unknown=JSON.parse(source);
  if(!record(v)||!exact(v,['version','width','height','basePng','labels'])||v.version!==1||
    v.width!==FIGURE_WIDTH||v.height!==FIGURE_HEIGHT||typeof v.basePng!=='string'||!basePngHasExpectedHeader(v.basePng)||
    !Array.isArray(v.labels)||v.labels.length>MAX_LABELS||!v.labels.every(validateFigureLabel)||
    new Set(v.labels.map(l=>l.id)).size!==v.labels.length)throw Error('ملف الرسم غير صالح.');
  return v as FigureScene;
}

export function figureLabelPosition(x:number,y:number){return {x:Math.max(0,Math.min(FIGURE_WIDTH,x)),y:Math.max(0,Math.min(FIGURE_HEIGHT,y))};}

export function serializeFigureScene(basePng:string,labels:FigureLabel[]):string {
  const result=JSON.stringify({version:1,width:FIGURE_WIDTH,height:FIGURE_HEIGHT,basePng,labels});
  parseFigureScene(result);
  return result;
}
