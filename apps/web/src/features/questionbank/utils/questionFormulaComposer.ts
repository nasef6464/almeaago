import { splitMathSegments, type QuestionMathDirection } from '../../../lib/questionMath.ts';
import { lintQuestionMathText } from '../../../lib/questionMathAuthoring.ts';

export type QuestionFormulaField = 'text' | 'passage' | 'explanation' | 'hint' | 'solvingStrategy' | `option-${number}`;
export type FormulaTemplate = 'expression' | 'fraction' | 'squareRoot' | 'indexedRoot' | 'power' | 'subscript' | 'group' | 'comparison' | 'matrix2' | 'matrix3' | 'vector' | 'mean' | 'rate';
type Delimiters = readonly [string, string];
export type FormulaRange = { source: string; start: number; end: number; initialLatex: string; delimiters: Delimiters };

const MAX_FORMULA = 512;
const MAX_SOURCE = 20_000;
const FORBIDDEN_COMMAND = /\\(?:href|url|includegraphics|htmlClass|htmlId|htmlStyle|htmlData|def|gdef|newcommand|renewcommand|let|futurelet|csname|write|input|include)(?![A-Za-z])/i;

function formulaSpans(source:string) {
  let offset=0;
  return splitMathSegments(source).flatMap(segment=>{
    const start=offset;
    offset += segment.kind==='math' ? segment.raw.length : segment.value.length;
    return segment.kind==='math' ? [{start,end:offset,raw:segment.raw,latex:segment.value}] : [];
  });
}

function markupRanges(source:string) {
  const blocked:Array<{start:number;end:number}>=[];
  let cursor=0;
  const rawBlocks:Array<{tag:string;start:number}>=[];
  // A complete tag is markup even when malformed TeX delimiters accidentally
  // enclose it. A bare comparison such as $a<b$ is not a complete HTML tag.
  const tagStart=/<\/?[A-Za-z][\w:-]*(?=[\t\n\f\r />])|<![A-Za-z[]|<\?/y;
  while(cursor<source.length){
    if(source[cursor]!=='<'){cursor++;continue;}
    const start=cursor;
    if(source.startsWith('<!--',start)){
      const end=source.indexOf('-->',start+4);cursor=end<0?source.length:end+3;
      blocked.push({start,end:cursor});continue;
    }
    tagStart.lastIndex=start;
    if(!tagStart.test(source)){cursor++;continue;}
    let end=tagStart.lastIndex;
    let quote='';
    let complete=false;
    while(end<source.length){
      const ch=source[end++];
      if(quote){if(ch===quote)quote='';}
      else if(ch==='"'||ch==="'")quote=ch;
      else if(ch==='>'){complete=true;break;}
      else if(ch==='<')break;
    }
    if(!complete){cursor++;continue;}
    cursor=end;
    blocked.push({start,end:cursor});
    const tagText=source.slice(start,cursor);
    const tag=/^<\s*(\/?)\s*([A-Za-z][\w-]*)/.exec(tagText);
    if(tag && /^(code|pre|textarea|math|annotation|script|style)$/i.test(tag[2])){
      const name=tag[2].toLowerCase();
      if(tag[1]){
        let last=rawBlocks.length-1;
        while(last>=0 && rawBlocks[last].tag!==name)last--;
        if(last!==-1){const [open]=rawBlocks.splice(last,1);blocked.push({start:open.start,end:cursor});}
      }else if(!/\/\s*>$/.test(tagText))rawBlocks.push({tag:name,start});
    }
  }
  for(const block of rawBlocks)blocked.push({start:block.start,end:source.length});
  return blocked;
}

function delimiters(raw:string):Delimiters {
  if(raw.startsWith('$$'))return ['$$','$$'];
  if(raw.startsWith('\\['))return ['\\[','\\]'];
  if(raw.startsWith('\\('))return ['\\(','\\)'];
  return ['$','$'];
}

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

export function captureFormulaRange(source:string,start:number,end:number):FormulaRange|null {
  if(source.length>MAX_SOURCE || !Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>source.length)return null;
  const spans=formulaSpans(source);
  const formula=spans.find(span=>(start===span.start&&end===span.end)||(start>span.start&&end<span.end));
  if(!formula&&spans.some(span=>start<span.end&&end>span.start))return null;
  const replacementStart=formula?.start??start,replacementEnd=formula?.end??end;
  // A caret at the boundary between text and a tag is allowed, but neither
  // replacement nor insertion can alter the tag or a non-rendered code block.
  if(markupRanges(source).some(range=>replacementStart<range.end&&replacementEnd>range.start))return null;
  return {source,start:replacementStart,end:replacementEnd,initialLatex:formula?.latex??source.slice(start,end).trim(),delimiters:formula?delimiters(formula.raw):['$','$']};
}

export function applyFormulaRange(target:FormulaRange,current:string,latex:string):string|null {
  if(target.source!==current || !latex.trim() || latex.length>MAX_FORMULA || /\$|\\[()[\]]/.test(latex))return null;
  const [open,close]=target.delimiters;
  return current.slice(0,target.start)+open+latex.trim()+close+current.slice(target.end);
}

export function createTemplateLatex(kind:FormulaTemplate,slots:readonly string[]):string|null {
  const values=slots.map(s=>s.trim());
  if(values.some(v=>!v)||values.some(v=>v.length>MAX_FORMULA))return null;
  const [a,b,c]=values;
  const base=a&&/^[\p{L}\p{M}\p{N}]+$/u.test(a)?a:`(${a})`;
  switch(kind){
    case 'expression': return values.length===1?a:null;
    case 'fraction': return values.length===2?`\\frac{${a}}{${b}}`:null;
    case 'squareRoot': return values.length===1?`\\sqrt{${a}}`:null;
    case 'indexedRoot': return values.length===2?`\\sqrt[${b}]{${a}}`:null;
    case 'power': return values.length===2?`${base}^{${b}}`:null;
    case 'subscript': return values.length===2?`${base}_{${b}}`:null;
    case 'group': return values.length===1?`(${a})`:null;
    case 'matrix2':
    case 'matrix3': {
      const n=kind==='matrix2'?2:3;
      // Only standalone cells; delimiters belonging to the matrix are generated here.
      if(values.length!==n*n||values.some(v=>v.includes('&')||v.includes('\\\\')||/\\(?:begin|end)\{/.test(v)))return null;
      const rows=Array.from({length:n},(_,i)=>values.slice(i*n,(i+1)*n).join('&'));
      return '\\begin{pmatrix}'+rows.join('\\\\')+'\\end{pmatrix}';
    }
    case 'vector': return values.length===1?`\\vec{${a}}`:null;
    case 'mean': return values.length===1?`\\bar{${a}}`:null;
    case 'rate': return values.length===1?`\\dot{${a}}`:null;
    case 'comparison': return values.length===3&&['=','<','>','\\le','\\ge','\\neq','\\approx'].includes(b)?`${a} ${b} ${c}`:null;
  }
}

export function validateFormulaLatex(latex:string,direction:QuestionMathDirection,mode:'authoring'|'syntax'='authoring'):string|null {
  if(!latex.trim())return 'أدخل معادلة أولًا.';
  if(latex.length>MAX_FORMULA)return 'المعادلة طويلة؛ قسّمها إلى معادلات أقصر.';
  if(/[\u0000-\u001f\u007f$]/.test(latex)||/\\[()[\]]/.test(latex)||FORBIDDEN_COMMAND.test(latex))return 'تحتوي المعادلة على صيغة غير مسموحة في المحرر.';
  const warnings=lintQuestionMathText(`$${latex}$`,direction).filter(warning=>mode==='authoring'||warning!=='ambiguous_tex_argument');
  if(warnings.includes('unsupported_rtl'))return 'هذه الصيغة غير مدعومة في عرض الرياضيات العربي حاليًا.';
  if(warnings.includes('ambiguous_tex_argument'))return 'ضع الأقواس المعقوفة لتحديد المقصود من الأس أو الدليل السفلي أو الجذر، مثل x^{-2} أو x^{12} أو x^{1}2.';
  if(warnings.length)return 'تعذر التحقق من صياغة المعادلة. راجع الأقواس والرموز.';
  return null;
}

/** Recover slots only if reserialization reproduces the original source exactly. */
export function detectFormulaTemplate(latex:string):{kind:FormulaTemplate;slots:string[]}|null {
  if(latex.startsWith('\\begin{pmatrix}')&&latex.endsWith('\\end{pmatrix}')){
    const rows=latex.slice('\\begin{pmatrix}'.length,-'\\end{pmatrix}'.length).split('\\\\').map(row=>row.split('&'));
    const n=rows.length;
    if((n===2||n===3)&&rows.every(row=>row.length===n)){
      const kind=n===2?'matrix2':'matrix3';
      const slots=rows.flat();
      if(createTemplateLatex(kind,slots)===latex)return {kind,slots};
    }
  }
  const patterns:Array<{kind:FormulaTemplate;pattern:RegExp;reverse?:boolean}>=[
    {kind:'fraction',pattern:/^\\frac\{([^{}]+)\}\{([^{}]+)\}$/},
    {kind:'indexedRoot',pattern:/^\\sqrt\[([^\[\]{}]+)\]\{([^{}]+)\}$/,reverse:true},
    {kind:'squareRoot',pattern:/^\\sqrt\{([^{}]+)\}$/},
    {kind:'power',pattern:/^([\p{L}\p{M}\p{N}]+)\^\{([^{}]+)\}$/u},
    {kind:'subscript',pattern:/^([\p{L}\p{M}\p{N}]+)_\{([^{}]+)\}$/u},
  ];
  for(const {kind,pattern,reverse} of patterns){
    const match=pattern.exec(latex);
    if(!match)continue;
    const slots=match.slice(1);
    if(reverse)slots.reverse();
    if(createTemplateLatex(kind,slots)===latex)return {kind,slots};
  }
  return null;
}
