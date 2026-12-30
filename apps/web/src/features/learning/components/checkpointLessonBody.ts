import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation.ts';

export const CHECKPOINT_DECODE_MESSAGE = 'تعذر قراءة الأسئلة التفاعلية لهذا الدرس. أعد فتح الدرس أو أبلغ إدارة المحتوى.';

export type CheckpointQuestionFields = {
  text:string; options:string[]; pathCode?:string; passage?:string; imageUrl?:string;
  imageAssetId?:string; imageAlt?:string; optionsEmbeddedInImage?:boolean;
  optionAssetIds?:string[]; learnerPresentation?:LearnerQuestionPresentation;
};
export type CheckpointDefinition = {
  id:string; timestamp:number; rewatchTimestamp:number; actionOnFail:string; mustPass:boolean;
  sourceQuestionId?:string; sourceQuestionVersion?:number; inlineQuestion:CheckpointQuestionFields;
};
export type CheckpointPlayerQuestion = CheckpointQuestionFields & {
  id:string; timestamp:number; rewatchTimestamp:number; actionOnFail?:'continue'|'rewatch'; mustPass:boolean;
};
export type CheckpointLessonBody = { text:string; questions:CheckpointDefinition[]; error:boolean };

const isRecord=(value:unknown):value is Record<string,unknown>=>Boolean(value)&&typeof value==='object'&&!Array.isArray(value);
const invalid=():never=>{throw new Error('Invalid checkpoint definition');};
function nullableRecord(value:unknown):Record<string,unknown> {
  if(value==null)return {};
  if(!isRecord(value))return invalid();
  return value;
}
function optionalString(value:unknown):string|undefined {
  if(value==null)return undefined;
  if(typeof value!=='string')return invalid();
  return value;
}
function optionalBoolean(value:unknown):boolean|undefined {
  if(value==null)return undefined;
  if(typeof value!=='boolean')return invalid();
  return value;
}
function optionalInteger(value:unknown):number|undefined {
  if(value==null)return undefined;
  if(typeof value!=='number'||!Number.isSafeInteger(value))return invalid();
  return value;
}
function optionalStrings(value:unknown):string[]|undefined {
  if(value==null)return undefined;
  if(!Array.isArray(value))return invalid();
  // Go applies its zero string value to null members of []string.
  return value.map(item=>optionalString(item)??'');
}
function enumValue<T extends string>(value:unknown,allowed:readonly T[]):T|undefined {
  const text=optionalString(value);
  if(!text)return undefined;
  const member=allowed.find(item=>item===text);
  if(!member)return invalid();
  return member;
}
function presentation(value:unknown):LearnerQuestionPresentation|undefined {
  if(value==null)return undefined;
  const row=nullableRecord(value);
  return {
    questionNumber:optionalString(row.questionNumber),
    showQuestionNumber:optionalBoolean(row.showQuestionNumber),
    showOptionLabels:optionalBoolean(row.showOptionLabels),
    showOptionText:optionalBoolean(row.showOptionText),
    optionLabelStyle:enumValue(row.optionLabelStyle,['arabic','latin']),
    optionLabels:optionalStrings(row.optionLabels),
    mathDirection:enumValue(row.mathDirection,['ltr','rtl']),
    numericStyle:enumValue(row.numericStyle,['context','preserve','arabic-indic','western']),
  };
}
function displayQuestion(value:unknown):CheckpointQuestionFields {
  const row=nullableRecord(value);
  return {
    text:optionalString(row.text)??'', options:optionalStrings(row.options)??[],
    pathCode:optionalString(row.pathCode), passage:optionalString(row.passage),
    imageUrl:optionalString(row.imageUrl), imageAssetId:optionalString(row.imageAssetId),
    imageAlt:optionalString(row.imageAlt), optionsEmbeddedInImage:optionalBoolean(row.optionsEmbeddedInImage),
    optionAssetIds:optionalStrings(row.optionAssetIds), learnerPresentation:presentation(row.learnerPresentation),
  };
}

/** Decode only the known lesson checkpoint DTO. Do not grade, coerce arbitrary
 * values, filter malformed rows, expose answer keys, or read other content.
 * Missing/null fields follow the Go zero values; projected required questions
 * must have choices but intentionally do not carry the private answer key. */
export function decodeCheckpointLessonBody(contentText:string):CheckpointLessonBody {
  let parsed:unknown;
  try { parsed=JSON.parse(contentText); }
  catch {
    const malformed=contentText.trimStart().startsWith('{')&&contentText.includes('interactiveQuestions');
    return {text:malformed?'':contentText,questions:[],error:malformed};
  }
  if(!isRecord(parsed))return {text:parsed===null?'':contentText,questions:[],error:false};
  const text=typeof parsed.text==='string'?parsed.text:'';
  const collection=parsed.interactiveQuestions;
  if(collection==null)return {text,questions:[],error:false};
  if(!Array.isArray(collection)||collection.length>100)return {text,questions:[],error:true};
  try {
    const ids=new Set<string>();
    const questions=collection.map((value):CheckpointDefinition=>{
      const row=nullableRecord(value);
      const id=optionalString(row.id)??'';
      // Go strings.TrimSpace uses Unicode White_Space (unlike JS trim,
      // which also strips a BOM and omits the NEL character).
      if(!id||/^\p{White_Space}|\p{White_Space}$/u.test(id)||ids.has(id))return invalid();
      ids.add(id);
      const inlineQuestion=displayQuestion(row.inlineQuestion);
      const mustPass=optionalBoolean(row.mustPass)??false;
      if(mustPass&&!inlineQuestion.options.length)return invalid();
      return {id,timestamp:optionalInteger(row.timestamp)??0,rewatchTimestamp:optionalInteger(row.rewatchTimestamp)??0,
        actionOnFail:optionalString(row.actionOnFail)??'',mustPass,
        sourceQuestionId:optionalString(row.sourceQuestionId),sourceQuestionVersion:optionalInteger(row.sourceQuestionVersion),inlineQuestion};
    });
    return {text,questions,error:false};
  }catch{return {text,questions:[],error:true};}
}

/** Same keyless render adapter for interactive players and read-only preview.
 * Go treats any non-rewatch failure action as ordinary continue; preserve
 * legacy unspecified actions without manufacturing a policy or answer. */
export function checkpointPlayerQuestions(body:CheckpointLessonBody):CheckpointPlayerQuestion[] {
  if(body.error)return [];
  return body.questions.map(({id,timestamp,rewatchTimestamp,actionOnFail,mustPass,inlineQuestion})=>({
    ...inlineQuestion,id,timestamp,rewatchTimestamp,mustPass,
    actionOnFail:actionOnFail==='continue'||actionOnFail==='rewatch'?actionOnFail:undefined,
  }));
}
