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
  confirm:(message:string)=>boolean;
}
const STALE = 'تغيّر السؤال أثناء الفحص؛ أعد مراجعة المدخلات ثم احفظ.';
const UNAVAILABLE = 'لم يكتمل فحص تكرار نص السؤال؛ يلزم التحقق منه أثناء المراجعة.';

/** One bounded, scoped lookup per save intent, never per keystroke.
 * Only advisory warnings, no auto-deduplication or modification of content. */
export async function checkQuestionAuthoringSave(input:AuthoringSaveCheck):Promise<{accepted:boolean;notice:string}> {
  if(!input.isCurrent())return {accepted:false,notice:STALE};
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
  if(math.length>5)warnings.push(`و${math.length-5} تنبيهات رياضية أخرى.`);
  if(duplicate)warnings.unshift('نص السؤال متكرر في سؤال آخر ضمن النطاق المسموح؛ قد تكون الخيارات أو الرسومات مختلفة.');
  if(warnings.length&&!input.confirm(`تنبيهات قبل الحفظ:\n${warnings.join('\n')}\n\nهل تريد المتابعة وحفظ المسودة للمراجعة؟`))return {accepted:false,notice:'تم إلغاء الحفظ للمراجعة.'};
  if(!input.isCurrent())return {accepted:false,notice:STALE};
  return {accepted:true,notice:incomplete?UNAVAILABLE:''};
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
