import type { LessonType } from '../api/content-types';
import type { LearnerQuestionPresentation } from '../../../shared/questionPresentation';

export interface InteractiveVideoQuestion {
  id: string;
  sourceQuestionId?: string;
  sourceQuestionVersion?: number;
  timestamp: number;
  rewatchTimestamp: number;
  actionOnFail: 'continue' | 'rewatch';
  mustPass: boolean;
  inlineQuestion: {
    text: string;
    pathCode?: string;
    imageAlt?: string;
    options: string[];
    correctOptionIndex?: number;
    imageAssetId?: string;
    optionsEmbeddedInImage?: boolean;
    optionAssetIds?: string[];
    passage?: string;
    imageUrl?: string;
    learnerPresentation?: LearnerQuestionPresentation;
  };
}

export const lessonTypes: Array<{ value: LessonType; label: string }> = [
  { value: 'video', label: 'فيديو' },
  { value: 'text', label: 'نص / مقال' },
  { value: 'assignment', label: 'تكليف' },
  { value: 'file', label: 'ملف' },
  { value: 'live_youtube', label: 'بث يوتيوب مباشر' },
  { value: 'zoom', label: 'Zoom' },
  { value: 'google_meet', label: 'Google Meet' },
  { value: 'teams', label: 'Microsoft Teams' },
];

export const lessonTemplates: Array<{ id: string; label: string; body: string }> = [
  {
    id: 'concept',
    label: 'قالب شرح مفهوم',
    body: '## الفكرة الأساسية\nاشرح المفهوم الأساسي بعبارة واضحة ومباشرة.\n\n## القاعدة أو القانون\nاكتب القاعدة الرياضية أو اللفظية هنا.\n\n## مثال محلول\n- المعطيات:\n- خطوات الحل:\n- النتيجة النهائية:\n\n## تنبيه شائع\nأبرز خطأ شائع يقع فيه الطلاب وكيف يتجنبونه.',
  },
  {
    id: 'problem_solving',
    label: 'قالب خطوات حل مسألة',
    body: '## نص المسألة النموذجية\nاكتب المسألة هنا.\n\n## الخطوة 1: تحديد المعطيات والمطلوب\n...\n\n## الخطوة 2: اختيار الاستراتيجية المناسبة\n...\n\n## الخطوة 3: التحقق من الحل\n...',
  },
  {
    id: 'assignment',
    label: 'قالب واجب تطبيقي',
    body: '## هدف التكليف\nتطبيق المهارة على مسائل متدرجة.\n\n## المطلوب من الطالب\n1. حل التدريب الأول مع توضيح الخطوات.\n2. حل التدريب الثاني ومقارنة الناتج.\n\n## معايير التقييم\n- وضوح الخطوات.\n- صحة الناتج النهائي.',
  },
  {
    id: 'summary',
    label: 'قالب ملخص قاعدة',
    body: '## خلاصة القاعدة\n...\n\n## حالات خاصة\n- الحالة الأولى:\n- الحالة الثانية:\n\n## تذكير سريع قبل التدريب\n...',
  },
];

export function toLocalDateTime(value: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}
