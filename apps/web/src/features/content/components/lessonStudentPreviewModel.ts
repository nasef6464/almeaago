import type { StudentGradeResult } from '../../../shared/studentGrade.ts';
import type { InteractiveVideoQuestion } from './lessonEditorConstants.ts';

// Editor-only student preview model. The player questions are keyless, exactly
// like the student contract; the draft key stays in this grader closure and is
// never handed to the shared player or any student route. Completion/reveal
// semantics mirror the server checkpoint grader so the teacher sees the same
// retry/rewatch behaviour the student gets, without recording any progress.
export interface LessonPreviewPlayerQuestion {
  id: string;
  timestamp: number;
  rewatchTimestamp: number;
  actionOnFail: 'continue' | 'rewatch';
  mustPass: boolean;
  text: string;
  pathCode?: string;
  options: string[];
  imageUrl?: string;
  imageAssetId?: string;
  imageAlt?: string;
  optionsEmbeddedInImage?: boolean;
  optionAssetIds?: string[];
  passage?: string;
  learnerPresentation?: InteractiveVideoQuestion['inlineQuestion']['learnerPresentation'];
}

export function lessonPreviewPlayerQuestions(
  questions: readonly InteractiveVideoQuestion[],
): LessonPreviewPlayerQuestion[] {
  return questions.map((question) => ({
    id: question.id,
    timestamp: question.timestamp,
    rewatchTimestamp: question.rewatchTimestamp,
    actionOnFail: question.actionOnFail,
    mustPass: question.mustPass,
    text: question.inlineQuestion.text,
    pathCode: question.inlineQuestion.pathCode,
    options: [...question.inlineQuestion.options],
    imageUrl: question.inlineQuestion.imageUrl,
    imageAssetId: question.inlineQuestion.imageAssetId,
    imageAlt: question.inlineQuestion.imageAlt,
    optionsEmbeddedInImage: question.inlineQuestion.optionsEmbeddedInImage,
    optionAssetIds: question.inlineQuestion.optionAssetIds
      ? [...question.inlineQuestion.optionAssetIds]
      : undefined,
    passage: question.inlineQuestion.passage,
    learnerPresentation: question.inlineQuestion.learnerPresentation,
  }));
}

export function lessonPreviewGrader(
  questions: readonly InteractiveVideoQuestion[],
): (questionId: string, selectedOptionIndex?: number) => Promise<StudentGradeResult> {
  const byId = new Map(questions.map((question) => [question.id, question]));
  return async (questionId, selectedOptionIndex) => {
    const question = byId.get(questionId);
    if (!question) throw new Error('سؤال تفاعلي غير معروف في المعاينة.');
    const key = question.inlineQuestion.correctOptionIndex;
    if (typeof key !== 'number' || !Number.isInteger(key) ||
        key < 0 || key >= question.inlineQuestion.options.length) {
      // Bank-pinned question: the key lives on the server, so preview cannot
      // grade it. Complete it explicitly instead of trapping a mustPass
      // question in the player with no way forward.
      return {
        correct: false,
        completed: true,
        ungraded: true,
        explanation: 'معاينة فقط: هذا سؤال من بنك الأسئلة ويُصحَّح على الخادم عند الطالب.',
      };
    }
    const dismiss = selectedOptionIndex === undefined;
    const correct = !dismiss && selectedOptionIndex === key;
    const completed = correct ||
      (!question.mustPass && (dismiss || question.actionOnFail !== 'rewatch'));
    return completed
      ? { correct, completed, correctOptionIndex: key }
      : { correct, completed };
  };
}

// Owner/course preview reads a saved lesson, whose interactive questions are
// stored inside contentText. Tolerant read for preview only; the student path
// keeps using the strict checkpoint decoder.
export function lessonPreviewQuestionsFromContentText(
  contentText: string,
): InteractiveVideoQuestion[] {
  try {
    const parsed = JSON.parse(contentText) as { interactiveQuestions?: unknown };
    return Array.isArray(parsed?.interactiveQuestions)
      ? (parsed.interactiveQuestions as InteractiveVideoQuestion[])
      : [];
  } catch {
    return [];
  }
}

// Uploaded lessons store an empty canonical videoUrl; the playable URL is the
// short-lived signed preview URL issued to staff. External lessons preview
// from their canonical URL and ignore any stale signed URL.
export function lessonPreviewVideoUrl(input: {
  videoSource: string;
  videoUrl: string;
  previewVideoUrl: string;
}): string {
  if (input.videoSource === 'upload') return input.previewVideoUrl.trim();
  return input.videoUrl.trim();
}
