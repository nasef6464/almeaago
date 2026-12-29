export function normalizeQuestionDifficulty(value: unknown): 'easy' | 'medium' | 'hard' | '' {
  if(typeof value !== 'string') return '';
  const key=value.trim().toLowerCase();
  return key === 'easy' || key === 'medium' || key === 'hard' ? key : '';
}

export function questionDifficultyLabel(value: unknown): string {
  switch(normalizeQuestionDifficulty(value)){
    case 'easy':return 'سهل';
    case 'medium':return 'متوسط';
    case 'hard':return 'صعب';
    default:return 'غير محدد';
  }
}
