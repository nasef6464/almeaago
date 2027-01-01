import { pathPresentation, type LearnerQuestionPresentation } from '../../../shared/questionPresentation.ts';

/**
 * Drill questions come from the server with no stored learnerPresentation,
 * so the label style follows the declared category: Tahsili (math/physics)
 * renders Latin A B C D, Qudurat (quantitative/verbal) stays Arabic. This
 * mirrors resolveQuestionPresentationDefaults for authored questions.
 */
export function speedDrillPresentation(
  question: Pick<SpeedDrillQuestion, 'category'>,
): LearnerQuestionPresentation {
  return pathPresentation(undefined, question.category === 'تحصيلي' ? 'TAH' : 'QDR')!;
}

/**
 * Pre-attempt drill question as served by GET /api/v1/review/speed-drill.
 * It deliberately carries no answer key and no speed trick: both arrive
 * only inside the server grade result after the whole drill is submitted.
 */
export interface SpeedDrillQuestion {
  id: string;
  question: string;
  category: 'كمي' | 'لفظي' | 'تحصيلي';
  skill: string;
  options: [string, string, string, string];
  targetSeconds: number;
}

export interface SpeedDrillDay {
  dateKey: string;
  questions: SpeedDrillQuestion[];
  /** Today's server-persisted attempt, when one exists; absent pre-attempt. */
  attempt?: SpeedDrillGradeResult | null;
}

export interface SpeedDrillGradeItem {
  questionId: string;
  selectedOptionIndex: number;
  correct: boolean;
  correctOptionIndex: number;
  speedTrick: string;
}

export interface SpeedDrillGradeResult {
  dateKey: string;
  score: number;
  totalQuestions: number;
  items: SpeedDrillGradeItem[];
  /** True only when this submission created the stored daily attempt. */
  recorded: boolean;
}

export interface DailyDrillRecord {
  dateKey: string;
  completed: boolean;
  score: number;
  totalQuestions: number;
  timeSpentSeconds: number;
  answers: number[];
  completedAt: number;
  /** Server grade detail, stored so the review screen needs no re-grade. */
  items?: SpeedDrillGradeItem[];
  /** True only for the submission that created the server attempt. */
  recorded?: boolean;
}

export const getTodayDateKey = (): string => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getDailyDrillStorageKey = (userId: string, dateKey = getTodayDateKey()): string => {
  return `almeaa_speed_drill_${userId || 'guest'}_${dateKey}`;
};

export const loadDailyDrillRecord = (userId: string, dateKey = getTodayDateKey()): DailyDrillRecord | null => {
  try {
    const raw = localStorage.getItem(getDailyDrillStorageKey(userId, dateKey));
    if (!raw) return null;
    return JSON.parse(raw) as DailyDrillRecord;
  } catch {
    return null;
  }
};

export const saveDailyDrillRecord = (
  userId: string,
  record: Omit<DailyDrillRecord, 'completedAt'>,
): DailyDrillRecord => {
  const fullRecord: DailyDrillRecord = {
    ...record,
    completedAt: Date.now(),
  };
  try {
    localStorage.setItem(getDailyDrillStorageKey(userId, record.dateKey), JSON.stringify(fullRecord));
  } catch (err) {
    console.warn('Failed to save daily drill record', err);
  }
  return fullRecord;
};
