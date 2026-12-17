import { aiClient } from '../../ai/api/ai-client';
import {
  fileOrDataUrlToBase64,
  parseExtractedQuestionJson,
  type ExtractedQuestionDraft,
} from './imageOcrParse';

export type { ExtractedQuestionDraft };

const OCR_PROMPT = `اقرأ السؤال الظاهر في الصورة بدقة عالية وأرجع النتيجة بصيغة JSON فقط بدون أي شرح إضافي أو علامات خارج JSON:
{
  "text": "نص السؤال كاملًا مع كتابة أي معادلات أو كسور أو جذور أو أسس بصيغة LaTeX محصورة بين $...$ والحفاظ على الأرقام والرموز العربية أو الإنجليزية كما هي في الصورة",
  "options": ["الخيار الأول", "الخيار الثاني", "الخيار الثالث", "الخيار الرابع"],
  "correctOptionIndex": 0,
  "explanation": "شرح الحل باختصار إن كان ظاهرًا أو معروفًا بوضوح، وإلا اتركه فارغًا",
  "solvingStrategy": "استراتيجية الحل السريع إن وجدت، وإلا اتركها فارغة"
}
ملاحظات:
- إذا كان السؤال بدون خيارات (مقالي) اجعل options مصفوفة فارغة [].
- إذا لم تكن الإجابة الصحيحة محددة في الصورة، اجعل correctOptionIndex يساوي null.
- التزم بإرجاع JSON صالح فقط.`;

export async function extractQuestionFromImage(
  file: File | null,
  previewUrl: string,
  csrf: string,
  context?: { pathId?: string },
): Promise<ExtractedQuestionDraft> {
  const image = await fileOrDataUrlToBase64(file, previewUrl);
  const result = await aiClient.chat(
    {
      message: OCR_PROMPT,
      image,
      ...(context?.pathId ? { context: { pathId: context.pathId } } : {}),
    },
    csrf,
  );
  const parsed = parseExtractedQuestionJson(result.reply || result.text || '');
  if (!parsed) {
    throw new Error('لم يتمكن المساعد الذكي من استخراج صيغة واضحة من الصورة.');
  }
  return parsed;
}
