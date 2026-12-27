import { splitMathSegments, type QuestionMathDirection } from '../../../lib/questionMath.ts';
import { lintQuestionMathText } from '../../../lib/questionMathAuthoring.ts';

export type QuestionFormulaField = 'text' | 'passage' | 'explanation' | 'hint' | 'solvingStrategy' | `option-${number}`;
export type FormulaTemplate = 'expression' | 'fraction' | 'squareRoot' | 'indexedRoot' | 'power' | 'subscript' | 'group' | 'comparison';
type Delimiters = readonly [string, string];
export type FormulaRange = { source: string; start: number; end: number; initialLatex: string; delimiters: Delimiters };

const MAX_FORMULA = 512;
const MAX_SOURCE = 20_000;
const RTL_COMMANDS = new Set(['frac','dfrac','tfrac','sqrt','text','mathrm','textbf','left','right','times','div','pm','mp','cdot','le','leq','ge','geq','neq','ne','approx','infty','degree']);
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
    case 'comparison': return values.length===3&&['=','<','>','\\le','\\ge','\\neq','\\approx'].includes(b)?`${a} ${b} ${c}`:null;
  }
}

export function validateFormulaLatex(latex:string,direction:QuestionMathDirection):string|null {
  if(!latex.trim())return 'أدخل معادلة أولًا.';
  if(latex.length>MAX_FORMULA)return 'المعادلة طويلة؛ قسّمها إلى معادلات أقصر.';
  if(/[\u0000-\u001f\u007f$]/.test(latex)||/\\[()[\]]/.test(latex)||FORBIDDEN_COMMAND.test(latex))return 'تحتوي المعادلة على صيغة غير مسموحة في المحرر.';
  if(direction==='rtl'&&[...latex.matchAll(/\\([A-Za-z]+)/g)].some(m=>!RTL_COMMANDS.has(m[1])))return 'هذه الصيغة غير مدعومة في عرض الرياضيات العربي حاليًا.';
  if(lintQuestionMathText(`$${latex}$`).length)return 'تعذر التحقق من صياغة المعادلة. راجع الأقواس والرموز.';
  return null;
}

/** Recover slots only if reserialization reproduces the original source exactly. */
export function detectFormulaTemplate(latex:string):{kind:FormulaTemplate;slots:string[]}|null {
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
