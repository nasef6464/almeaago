export type BankDraftCommand = { bankName:string; forms:number; count:number; usesDefaultCount:boolean };

const fold=(text:string)=>text.normalize('NFKC').replace(/[\u064B-\u065F\u0670ـ]/g,'')
  .replace(/[إأآٱ]/g,'ا').replace(/ى/g,'ي')
  .replace(/[٠-٩۰-۹]/g,(digit)=>String('٠١٢٣٤٥٦٧٨٩'.includes(digit)?'٠١٢٣٤٥٦٧٨٩'.indexOf(digit):'۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
  .trim().replace(/\s+/g,' ');

export function normalizedBankName(name:string):string {
  return fold(name).replace(/^["«]|["»]$/g,'').trim().replace(/^(?:البنك|بنك|المجموعة|مجموعة)\s+/u,'').trim().toLowerCase();
}

export function looksLikeBankDraftCommand(text:string):boolean {
  const key=fold(text);
  return /^(?:اعمل|انشئ|جهز|حضر|سوي|كون)\s+(?:لي\s+)?(?:\d+\s+)?(?:اختبار|نموذج)/u.test(key)
    && /\sمن\s/u.test(key);
}

// A narrow grammar: no model, generated question content or execution of text.
export function parseBankDraftCommand(text:string):BankDraftCommand|null {
  if (text.length>240 || !looksLikeBankDraftCommand(text)) return null;
  const key=fold(text).replace(/[.!؟]$/u,'').trim();
  const m=/^(?:اعمل|انشئ|جهز|حضر|سوي|كون)\s+(?:لي\s+)?(?:(\d+)\s+)?(اختبار(?:ين|ان|ات)?|نموذج(?:ين|ان|ات)?)(?:\s+من\s+(\d+)\s+(?:اسئلة|س[ؤو]ال(?:ا)?))?\s+من\s+(.+?)(?:\s*[,،؛]\s*(?:كل اختبار|كل نموذج|بواقع)\s+(\d+)\s+(?:اسئلة|س[ؤو]ال(?:ا)?))?$/u.exec(key);
  if (!m || (m[3] && m[5])) return null;
  const dual=/(?:ين|ان)$/u.test(m[2]);
  if (dual && m[1] && Number(m[1])!==2) return null;
  if (/ات$/u.test(m[2]) && !m[1]) return null;
  const forms=m[1]?Number(m[1]):dual?2:1;
  const rawCount=m[3]||m[5];
  const count=rawCount?Number(rawCount):10;
  const bankName=normalizedBankName(m[4]);
  if (!bankName || bankName.length>80 || /[,،؛]/u.test(bankName) || forms<1 || forms>5 || count<1 || count>100) return null;
  return {bankName,forms,count,usesDefaultCount:!rawCount};
}
