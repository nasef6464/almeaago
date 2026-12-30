import type { SmartTeacherCardQuestion } from './SmartTeacherQuestionCard';
import type { TeachingStoryboard } from './teachingStoryboard';

export type AssistantContext =
  | 'result_review'
  | 'saved_review'
  | 'mistake_review'
  | 'mastery_review';

export type TeacherLesson = {
  text: string;
  plan: TeachingStoryboard | null;
};

export type SmartTeacherTurn = {
  id: string;
  role: 'student' | 'teacher';
  text: string;
};

export interface InteractiveSmartTeacherProps {
  isOpen: boolean;
  onClose: () => void;
  questionId: string;
  reviewCardId?: string;
  questionText?: string;
  hideQuestionTextFromDisplay?: boolean;
  imageUrl?: string;
  imageAssetId?: string;
  imageAlt?: string;
  explanation?: string;
  solvingStrategy?: string;
  options?: Array<{ index?: number; label?: string; text: string }>;
  selectedOptionIndex?: number | null;
  correctOptionIndex?: number;
  resultId?: string;
  context?: AssistantContext;
  tutorSessionId?: string;
  /** Display only; the tutor's storyboard and service inputs are unchanged. */
  displayQuestion?: SmartTeacherCardQuestion;
}

/**
 * Generates an instant, zero-delay storyboard directly from pre-approved question bank assets.
 * Renders in < 50ms without waiting for LLM network latency.
 */
export function buildInstantQuestionStoryboard(
  props: InteractiveSmartTeacherProps,
): TeachingStoryboard | null {
  const text = props.hideQuestionTextFromDisplay ? '' : (props.questionText || '').trim();
  const expl = (props.explanation || '').trim();
  const strat = (props.solvingStrategy || '').trim();

  if (!text && !expl && !strat) return null;

  const scenes: TeachingStoryboard['scenes'] = [];
  const hasWrongChoice =
    props.selectedOptionIndex !== null &&
    props.selectedOptionIndex !== undefined &&
    props.correctOptionIndex !== undefined &&
    props.selectedOptionIndex !== props.correctOptionIndex;

  const selectedLabel =
    props.selectedOptionIndex !== null && props.selectedOptionIndex !== undefined
      ? props.options?.[props.selectedOptionIndex]?.label || String(props.selectedOptionIndex + 1)
      : '';
  const correctLabel =
    props.correctOptionIndex !== undefined
      ? props.options?.[props.correctOptionIndex]?.label || String(props.correctOptionIndex + 1)
      : '';

  // Scene 1: Problem Definition & Personalized Saudi Diagnosis (0 tokens)
  scenes.push({
    id: 'scene_givens',
    narration: hasWrongChoice
      ? `أهلاً بك يا بطل! شفت إنك اخترت (${selectedLabel})، والإجابة الأدق هي (${correctLabel}). خلّنا نفهم الفكرة سوا خطوة بخطوة.`
      : 'أهلاً بك يا بطل! لنبدأ معاً بتحليل معطيات هذا السؤال للوصول إلى الحل الأسرع والأدق.',
    actions: [
      {
        type: 'write',
        id: 'act_given_1',
        kind: 'text',
        content: hasWrongChoice
          ? `تشخيص سريع: اخترت (${selectedLabel}) ← الصحيح (${correctLabel})\n${text || 'نراجع معطيات السؤال من الصورة.'}`
          : `المسألة:\n${text || 'مسألة تتطلب تطبيق القوانين المباشرة.'}`,
      },
    ],
  });

  // Scene 2: Solving Strategy / Formula (if available)
  if (strat || /س|ص|²|³|\+|-|=|\times|\/|\\frac/.test(text)) {
    scenes.push({
      id: 'scene_strategy',
      narration: strat
        ? `استراتيجية الحل المعتمدة: ${strat.slice(0, 200)}.`
        : 'نستحضر القانون والعلاقة الرياضية الأساسية التي تربط معطيات المسألة.',
      actions: [
        {
          type: 'write',
          id: 'act_strat_1',
          kind: strat && /[=+\-*/\\^]/.test(strat) ? 'formula' : 'text',
          content: strat || 'القانون: بتطبيق المتطابقة أو العلاقة الحاكمة مباشرة',
        },
        {
          type: 'highlight',
          target: 'act_strat_1',
        },
      ],
    });
  }

  // Scene 3: Step-by-Step Solution & Conclusion
  if (expl) {
    scenes.push({
      id: 'scene_solution',
      narration: `الخطوة النهائية والتعليل المعتمد: ${expl.slice(0, 250)}. وبذلك نكون قد تأكدنا من صحة الخيار.`,
      actions: [
        {
          type: 'write',
          id: 'act_sol_1',
          kind: /[=+\-*/\\^]/.test(expl) ? 'formula' : 'text',
          content: expl,
        },
        {
          type: 'box',
          target: 'act_sol_1',
        },
      ],
    });
  }

  return {
    version: 1,
    language: 'ar-SA',
    scenes,
  };
}
