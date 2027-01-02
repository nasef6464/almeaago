import { MAX_SOURCE, captureFormulaRange, formulaSpans, markupRanges } from './questionFormulaComposer.ts';

const textFormats = {
  highlight: ['<mark>', '</mark>'], strike:['<s>','</s>'],
  bold: ['<strong>', '</strong>'], italic: ['<em>', '</em>'], underline: ['<u>', '</u>'],
  rtl: ['<span dir="rtl">', '</span>'], ltr: ['<span dir="ltr">', '</span>'],
} as const;
export type TextFormat = keyof typeof textFormats;
export type TableAction='insert'|'row'|'column'|'removeRow'|'removeColumn'|'rtl'|'ltr';
export function editQuestionTable(source:string,caret:number,action:TableAction){
  if(!Number.isInteger(caret)||caret<0||caret>source.length||source.length>MAX_SOURCE)return null;
  const blank='<td dir="auto"></td>';
  const start=source.lastIndexOf('<table',caret);
  const close=source.indexOf('</table>',caret);
  if(action==='insert'){
    if((start>=0&&source.lastIndexOf('</table>',caret)<start)||!captureFormulaRange(source,caret,caret)||
       formulaSpans(source).some(r=>caret>r.start&&caret<r.end))return null;
    const row='<tr>'+blank.repeat(2)+'</tr>';
    const html='<table dir="rtl"><tbody>'+row+row+'</tbody></table>';
    if(source.length+html.length>MAX_SOURCE)return null;
    return {value:source.slice(0,caret)+html+source.slice(caret),start:caret+html.indexOf('</td>')};
  }
  if(start<0||close<0)return null;
  const html=source.slice(start,close+8);
  const prefix='<table dir="rtl"><tbody>',suffix='</tbody></table>';
  if(!html.startsWith(prefix)||!html.endsWith(suffix))return null;
  const rows:string[][]=Array.from(html.matchAll(/<tr>([\s\S]*?)<\/tr>/g),m=>m[1].match(/<td dir="(?:auto|rtl|ltr)">[\s\S]*?<\/td>/g)??[]);
  const render=()=>prefix+rows.map(row=>'<tr>'+row.join('')+'</tr>').join('')+suffix;
  if(!rows.length||rows.some(row=>!row.length||row.length!==rows[0].length)||render()!==html)return null;
  let r=-1,c=-1,pos=start+prefix.length;
  rows.forEach((row,i)=>{
    pos+=4;
    row.forEach((cell,j)=>{
      if(caret>=pos+cell.indexOf('>')+1&&caret<=pos+cell.length-5){r=i;c=j;}
      pos+=cell.length;
    });
    pos+=5;
  });
  if(r<0)return null;
  const empty=(cell:string)=>/^(?:<td dir="(?:auto|rtl|ltr)">)\s*<\/td>$/.test(cell);
  if(action==='row'){if(rows.length>=30)return null;rows.splice(++r,0,rows[0].map(()=>blank));}
  if(action==='column'){if(rows[0].length>=12)return null;c++;rows.forEach(row=>row.splice(c,0,blank));}
  if(action==='removeRow'){
    if(rows.length===1||!rows[r].every(empty))return null;
    rows.splice(r,1);r=Math.min(r,rows.length-1);
  }
  if(action==='removeColumn'){
    if(rows[0].length===1||!rows.every(row=>empty(row[c])))return null;
    rows.forEach(row=>row.splice(c,1));c=Math.min(c,rows[0].length-1);
  }
  if(action==='rtl'||action==='ltr')rows[r][c]=rows[r][c].replace(/^<td dir="\w+">/,'<td dir="'+action+'">');
  const value=source.slice(0,start)+render()+source.slice(close+8);
  const offset=rows.slice(0,r).reduce((n,row)=>n+9+row.join('').length,0)+4+rows[r].slice(0,c).join('').length;
  return value.length<=MAX_SOURCE?{value,start:start+prefix.length+offset+rows[r][c].indexOf('>')+1}:null;
}


export function formatQuestionSelection(source:string,start:number,end:number,format:TextFormat) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start<0 || end<=start ||
      end>source.length || source.length>MAX_SOURCE) return null;
  if (markupRanges(source).some(r=>start<r.end && end>r.start)) return null;
  if (formulaSpans(source).some(r=>(start>r.start && start<r.end) || (end>r.start && end<r.end))) return null;
  const [open,close]=textFormats[format];
  const left=source.slice(0,start), right=source.slice(end), selected=source.slice(start,end);
  if (!selected.trim()) return null;
  const existing=Object.values(textFormats).find(([a,b])=>left.endsWith(a) && right.startsWith(b));
  const toggle=existing?.[0]===open;
  const replace=existing && (toggle || (close==='</span>' && existing[1]===close));
  const before=(replace?left.slice(0,-existing[0].length):left)+(toggle?'':open);
  const after=(toggle?'':close)+(replace?right.slice(existing[1].length):right);
  const value=before+selected+after;
  return value.length>MAX_SOURCE ? null : {value,start:before.length,end:before.length+selected.length};
}
