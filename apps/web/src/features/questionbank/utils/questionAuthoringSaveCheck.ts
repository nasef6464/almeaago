import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation.ts';
import { inspectAuthoringMath, authoringMathWarningLabel } from './questionAuthoringMathWarnings.ts';

interface DuplicateStemInput {pathId:string;subjectId:string;text:string;excludeQuestionId?:string}
interface DuplicateStemResult {warnings:Array<{index:number;existing:boolean;withinBatch:boolean}>;warningsUnavailable?:boolean}

interface AuthoringSaveCheck {
  version: {pathId:string;subjectId:string;text:string;explanation?:unknown;hint?:unknown;solvingStrategy?:unknown;sourceMeta?:unknown;options?:unknown};
  presentation?:LearnerQuestionPresentation;
  csrf:string;
  excludeQuestionId?:string;
  checkStem?:boolean;
  isCurrent:()=>boolean;
  lookup:(items:DuplicateStemInput[],csrf:string,signal:AbortSignal)=>Promise<DuplicateStemResult>;
  confirm:(message:string)=>boolean|Promise<boolean>;
}
const STALE = 'تغيّر السؤال أثناء الفحص؛ أعد مراجعة المدخلات ثم احفظ.';
const UNAVAILABLE = 'لم يكتمل فحص تكرار نص السؤال؛ يلزم التحقق منه أثناء المراجعة.';

/** Server byte limits (version_input.go): Arabic text is 2 bytes per
 * character, so a character count that looks fine can still be rejected.
 * Checked here so the author gets a specific message before saving. */
export function authoringByteLimitError(version:AuthoringSaveCheck['version']):string{
  const bytes=(value:unknown)=>typeof value==='string'?new TextEncoder().encode(value).length:0;
  const fields:[string,unknown,number][]=[
    ['نص السؤال',version.text,20000],['الشرح',version.explanation,30000],
    ['التلميح',version.hint,10000],['استراتيجية الحل',version.solvingStrategy,20000],
  ];
  if(Array.isArray(version.options))version.options.forEach((option,i)=>{
    const text=option&&typeof option==='object'?(option as Record<string,unknown>).text:undefined;
    fields.push([`الخيار ${i+1}`,text,20000]);
  });
  for(const [label,value,max] of fields){
    if(bytes(value)>max)return `${label} أطول من الحد المسموح (${max} بايت؛ النص العربي يُحسب بايتين للحرف). اختصره قبل الحفظ.`;
  }
  return '';
}

/** One bounded, scoped lookup per save intent, never per keystroke.
 * Only advisory warnings, no auto-deduplication or modification of content. */
export async function checkQuestionAuthoringSave(input:AuthoringSaveCheck):Promise<{accepted:boolean;notice:string}> {
  if(!input.isCurrent())return {accepted:false,notice:STALE};
  const byteError=authoringByteLimitError(input.version);
  if(byteError)return {accepted:false,notice:byteError};
  const math=inspectAuthoringMath([input.version],input.presentation);
  let duplicate=false,incomplete=false;
  const {pathId,subjectId,text}=input.version;
  if(input.checkStem!==false&&text.trim()){
    try{
      const response=await input.lookup([{pathId,subjectId,text,...(input.excludeQuestionId?{excludeQuestionId:input.excludeQuestionId}:{})}],input.csrf,AbortSignal.timeout(5000));
      if(!Array.isArray(response.warnings))throw Error('Invalid duplicate warning response');
      duplicate=response.warnings.some(item=>item.index===0&&item.existing===true);
      incomplete=response.warningsUnavailable===true;
    }catch{incomplete=true;}
  }
  if(!input.isCurrent())return {accepted:false,notice:STALE};
  const warnings=math.slice(0,5).map(authoringMathWarningLabel);
  if(hasDuplicateVisibleOptions(input.version.options))warnings.unshift('فيه اختياران ظاهران متطابقان؛ إن كانا كذلك في المصدر أبقهما كما هما، وإلا صححهما قبل الحفظ.');
  if(math.length>5)warnings.push(`و${math.length-5} تنبيهات رياضية أخرى.`);
  if(duplicate)warnings.unshift('نص السؤال متكرر في سؤال آخر ضمن النطاق المسموح؛ قد تكون الخيارات أو الرسومات مختلفة.');
  if(warnings.length&&!(await input.confirm(`تنبيهات قبل الحفظ:\n${warnings.join('\n')}\n\nهل تريد المتابعة وحفظ المسودة للمراجعة؟`)))return {accepted:false,notice:'تم إلغاء الحفظ للمراجعة.'};
  if(!input.isCurrent())return {accepted:false,notice:STALE};
  return {accepted:true,notice:incomplete?UNAVAILABLE:''};
}

/** Advisory only (book exception): identical visible choices warn, never block. */
export function hasDuplicateVisibleOptions(options:unknown):boolean{
  if(!Array.isArray(options))return false;
  const seen=new Set<string>();
  for(const option of options){
    if(!option||typeof option!=='object')continue;
    const record=option as Record<string,unknown>;
    const text=typeof record.text==='string'?record.text.trim():'';
    const asset=typeof record.assetId==='string'?record.assetId.trim().toLowerCase():'';
    if(!text&&!asset)continue;
    const key=`${text}\u0000${asset}`;
    if(seen.has(key))return true;
    seen.add(key);
  }
  return false;
}

/** Keep option positions and media aligned when editing an existing question. */
export function prepareRevisionOptions({
  isEssay, embedded, removeStem, text, options, optionAssetIds, originalOptions, previewPresentation,
}: {
  isEssay: boolean;
  embedded: boolean;
  removeStem: boolean;
  text: string;
  options: readonly string[];
  optionAssetIds: readonly (string | null | undefined)[];
  originalOptions: readonly { index: number }[];
  previewPresentation?: LearnerQuestionPresentation | null;
}) {
  const nextOptions = (isEssay ? [] : options.map((option, index) => ({ text: option, assetId: optionAssetIds[index] ?? '' })))
    .filter(option => originalOptions.length || option.text.trim() || option.assetId);
  if (!embedded && !(previewPresentation?.showOptionLabels && previewPresentation?.showOptionText === false) && nextOptions.some(option => !option.text.trim() && !option.assetId)) {
    return {error: 'أضف نصاً أو صورة لكل خيار قبل الحفظ.'} as const;
  }
  if (removeStem && (embedded || !text.trim())) {
    return {error: 'اكتب نص السؤال قبل إزالة الصورة. لا يمكن إزالة صورة الخيارات المضمنة.'} as const;
  }

  if (originalOptions.some((option, index) => option.index !== index)) {
    return {error: 'تعذر الحفظ لأن ترتيب الخيارات الحالي لا يمكن الاحتفاظ به.'} as const;
  }
  if (!isEssay && !embedded && nextOptions.length < 2) {
    return {error: 'يلزم خياران على الأقل.'} as const;
  }
  return {nextOptions};
}
