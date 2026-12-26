import { ArrowDown, ArrowUp, Award, Eye, Link2, Plus, Save, Trash2 } from 'lucide-react';
import type { Dispatch, SetStateAction } from 'react';

import type { AssessmentSummary } from '../../assessment/api/assessment-types';
import type { CourseModule, LessonSummary } from '../api/content-types';
import type { CourseLessonOptions } from '../hooks/useCourseLessonOptions';

type Props = {
  canMutate: boolean;
  isAdmin: boolean;
  mutating: boolean;
  modules: CourseModule[];
  lessonOptions: LessonSummary[];
  lessonPicker: CourseLessonOptions;
  lessonName: (lessonId: string) => string;
  selectedLessonByModule: Record<string, string>;
  setSelectedLessonByModule: Dispatch<SetStateAction<Record<string, string>>>;
  previewByModule: Record<string, boolean>;
  setPreviewByModule: Dispatch<SetStateAction<Record<string, boolean>>>;
  approvedAssessments: AssessmentSummary[];
  selectedQuizByModule: Record<string, string>;
  setSelectedQuizByModule: Dispatch<SetStateAction<Record<string, string>>>;
  onAddModule: () => Promise<void>;
  onPatchModule: (moduleId: string, patch: Partial<CourseModule>) => void;
  onSaveModule: (module: CourseModule, status?: 'active' | 'archived') => Promise<void>;
  onMoveModule: (index: number, delta: -1 | 1) => Promise<void>;
  onAttachLesson: (module: CourseModule) => Promise<void>;
  onRemoveLesson: (module: CourseModule, lessonId: string) => Promise<void>;
  onMoveLesson: (module: CourseModule, index: number, delta: -1 | 1) => Promise<void>;
  onToggleLessonPreview: (module: CourseModule, lessonId: string, currentIsPreview: boolean) => Promise<void>;
  onAttachQuizToModule: (module: CourseModule) => Promise<void>;
};

/**
 * Curriculum builder tab for managing course modules, lessons, and module quizzes.
 */
export function CourseCurriculumTab({
  canMutate,
  isAdmin,
  mutating,
  modules,
  lessonOptions,
  lessonPicker,
  lessonName,
  selectedLessonByModule,
  setSelectedLessonByModule,
  previewByModule,
  setPreviewByModule,
  approvedAssessments,
  selectedQuizByModule,
  setSelectedQuizByModule,
  onAddModule,
  onPatchModule,
  onSaveModule,
  onMoveModule,
  onAttachLesson,
  onRemoveLesson,
  onMoveLesson,
  onToggleLessonPreview,
  onAttachQuizToModule,
}: Props) {
  return (
    <section className="space-y-4 bg-gray-50 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-black text-gray-900">باني المناهج (Curriculum Builder)</h2>
          <p className="mt-1 text-sm font-medium text-gray-500">
            قم بإضافة الأقسام والدروس. الروابط تحفظ مراجع Content الحقيقية ولا تنسخ محتوى الدرس.
          </p>
        </div>
        <button
          type="button"
          disabled={!canMutate || mutating || modules.length >= 200}
          onClick={() => void onAddModule()}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-black text-white disabled:opacity-50"
        >
          <Plus size={18} />
          إضافة قسم
        </button>
      </div>

      <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <label className="space-y-2">
          <span className="text-xs font-black text-gray-500">ابحث في دروس نفس المسار والمادة</span>
          <input
            aria-label="البحث في دروس المادة"
            value={lessonPicker.search}
            disabled={mutating}
            onChange={(event) => lessonPicker.setSearch(event.target.value)}
            placeholder="اسم درس..."
            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold"
          />
        </label>
        {lessonPicker.loading ? <p role="status" className="text-xs">جاري تحميل دروس المادة...</p> : lessonPicker.error ? (
          <p role="alert" className="text-xs text-rose-700">{lessonPicker.error} <button type="button" disabled={mutating} onClick={lessonPicker.reload} className="underline">إعادة تحميل الدروس</button></p>
        ) : <p className="text-xs text-gray-600">{lessonOptions.length} درس في هذه الصفحة</p>}
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <button type="button" disabled={mutating || lessonPicker.loading || lessonPicker.page <= 1} onClick={() => lessonPicker.setPage(lessonPicker.page - 1)} className="rounded-lg border p-2 disabled:opacity-50">الدروس السابقة</button>
          <span>صفحة الدروس {lessonPicker.page}</span>
          <button type="button" disabled={mutating || lessonPicker.loading || !lessonPicker.hasMore} onClick={() => lessonPicker.setPage(lessonPicker.page + 1)} className="rounded-lg border p-2 disabled:opacity-50">الدروس التالية</button>
        </div>
      </div>

      {modules.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gray-300 bg-white p-10 text-center text-sm font-bold text-gray-500">
          لا توجد أقسام بعد.
        </div>
      ) : (
        modules
          .slice()
          .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
          .map((module, moduleIndex, sortedModules) => (
            <article
              key={module.id}
              className={`overflow-hidden rounded-3xl border bg-white shadow-sm ${module.status === 'archived' ? 'border-gray-200 opacity-70' : 'border-gray-100'}`}
            >
              <div className="grid gap-3 border-b border-gray-100 bg-gray-50 p-4 md:grid-cols-[1fr_160px_auto] md:items-end">
                <label className="space-y-1">
                  <span className="text-xs font-black text-gray-500">اسم القسم</span>
                  <input
                    disabled={!canMutate || module.status === 'archived'}
                    value={module.title}
                    onChange={(event) => onPatchModule(module.id, { title: event.target.value })}
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-black disabled:bg-gray-100"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-black text-gray-500">الترتيب</span>
                  <input
                    disabled={!canMutate || module.status === 'archived'}
                    type="number"
                    min={0}
                    value={module.sortOrder}
                    onChange={(event) => onPatchModule(module.id, { sortOrder: Number(event.target.value) || 0 })}
                    className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm font-bold disabled:bg-gray-100"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={!canMutate || mutating || moduleIndex === 0}
                    onClick={() => void onMoveModule(moduleIndex, -1)}
                    aria-label={`نقل القسم للأعلى: ${module.title}`}
                    className="inline-flex items-center justify-center rounded-xl border border-gray-200 bg-white p-2 text-xs font-black text-gray-700 disabled:opacity-40"
                  >
                    <ArrowUp size={15} />
                  </button>
                  <button
                    type="button"
                    disabled={!canMutate || mutating || moduleIndex === sortedModules.length - 1}
                    onClick={() => void onMoveModule(moduleIndex, 1)}
                    aria-label={`نقل القسم للأسفل: ${module.title}`}
                    className="inline-flex items-center justify-center rounded-xl border border-gray-200 bg-white p-2 text-xs font-black text-gray-700 disabled:opacity-40"
                  >
                    <ArrowDown size={15} />
                  </button>
                  <button
                    type="button"
                    disabled={!canMutate || mutating || module.status === 'archived'}
                    onClick={() => void onSaveModule(module)}
                    className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-800 disabled:opacity-50"
                  >
                    <Save size={15} />
                    حفظ
                  </button>
                  {isAdmin && module.status === 'active' ? (
                    <button
                      type="button"
                      disabled={!canMutate || mutating}
                      onClick={() => void onSaveModule(module, 'archived')}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-black text-rose-800 disabled:opacity-50"
                    >
                      <Trash2 size={15} />
                      أرشفة
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="space-y-3 p-4">
                {module.lessons.length === 0 ? (
                  <div className="rounded-xl bg-gray-50 p-4 text-sm font-bold text-gray-500">
                    لا توجد دروس في هذا القسم.
                  </div>
                ) : (
                  module.lessons
                    .slice()
                    .sort((a, b) => a.sortOrder - b.sortOrder || a.lessonId.localeCompare(b.lessonId))
                    .map((placement, lessonIndex, sortedLessons) => (
                      <div
                        key={placement.lessonId}
                        className="flex flex-col gap-3 rounded-xl border border-gray-100 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <div className="font-black text-gray-800">{lessonName(placement.lessonId)}</div>
                          <div className="mt-1 flex items-center gap-2 text-xs font-bold text-gray-500">
                            <span>ترتيب {placement.sortOrder}</span>
                            <button
                              type="button"
                              disabled={!canMutate || mutating || module.status === 'archived'}
                              onClick={() =>
                                void onToggleLessonPreview(module, placement.lessonId, placement.isPreview)
                              }
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs font-black transition cursor-pointer ${
                                placement.isPreview
                                  ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                              }`}
                              title="اضغط للتبديل بين مجاني للمعاينة أو مدفوع"
                            >
                              <Eye size={12} />
                              {placement.isPreview
                                ? 'معاينة مجانية (اضغط للتحويل لمدفوع)'
                                : 'ضمن الاشتراك (اضغط للإتاحة كمعاينة)'}
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={!canMutate || mutating || module.status === 'archived' || lessonIndex === 0}
                            onClick={() => void onMoveLesson(module, lessonIndex, -1)}
                            aria-label={`نقل الدرس للأعلى: ${lessonName(placement.lessonId)}`}
                            className="inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white p-2 text-xs font-black text-gray-700 disabled:opacity-40"
                          >
                            <ArrowUp size={14} />
                          </button>
                          <button
                            type="button"
                            disabled={
                              !canMutate ||
                              mutating ||
                              module.status === 'archived' ||
                              lessonIndex === sortedLessons.length - 1
                            }
                            onClick={() => void onMoveLesson(module, lessonIndex, 1)}
                            aria-label={`نقل الدرس للأسفل: ${lessonName(placement.lessonId)}`}
                            className="inline-flex items-center justify-center rounded-lg border border-gray-200 bg-white p-2 text-xs font-black text-gray-700 disabled:opacity-40"
                          >
                            <ArrowDown size={14} />
                          </button>
                          <button
                            type="button"
                            disabled={!canMutate || mutating || module.status === 'archived'}
                            onClick={() => void onRemoveLesson(module, placement.lessonId)}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-black text-rose-800 disabled:opacity-50"
                          >
                            <Trash2 size={14} />
                            إزالة
                          </button>
                        </div>
                      </div>
                    ))
                )}

                {module.status === 'active' ? (
                  <div className="space-y-2 border-t border-gray-100 pt-3">
                    {/* Attach platform lesson */}
                    <div className="grid gap-2 md:grid-cols-[1fr_auto_auto] md:items-center">
                      <select
                        disabled={!canMutate || mutating}
                        aria-label={`استدعاء درس إلى ${module.title}`}
                        value={lessonOptions.some(lesson => lesson.id === selectedLessonByModule[module.id]) ? selectedLessonByModule[module.id] : ''}
                        onChange={(event) =>
                          setSelectedLessonByModule((current) => ({ ...current, [module.id]: event.target.value }))
                        }
                        className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
                      >
                        <option value="">استدعاء درس مرئي / نصي موجود...</option>
                        {lessonOptions
                          .filter((lesson) => !module.lessons.some((placement) => placement.lessonId === lesson.id))
                          .map((lesson) => (
                            <option key={lesson.id} value={lesson.id}>
                              {lesson.title}
                            </option>
                          ))}
                      </select>
                      <label className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-xs font-black text-gray-700">
                        <input
                          disabled={!canMutate || mutating}
                          type="checkbox"
                          checked={Boolean(previewByModule[module.id])}
                          onChange={(event) =>
                            setPreviewByModule((current) => ({ ...current, [module.id]: event.target.checked }))
                          }
                        />
                        معاينة مجانية
                      </label>
                      <button
                        type="button"
                        disabled={!canMutate || mutating || !lessonOptions.some(lesson => lesson.id === selectedLessonByModule[module.id])}
                        onClick={() => void onAttachLesson(module)}
                        className="inline-flex items-center justify-center gap-1 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-black text-white disabled:opacity-50 cursor-pointer"
                      >
                        <Link2 size={15} />
                        ربط الدرس
                      </button>
                    </div>

                    {/* Attach central assessment quiz */}
                    {approvedAssessments.some((quiz) => quiz.isPublished) ? (
                      <div className="grid gap-2 md:grid-cols-[1fr_auto_auto] md:items-center bg-amber-50/50 p-2.5 rounded-xl border border-dashed border-amber-200">
                        <select
                          disabled={!canMutate || mutating}
                          value={approvedAssessments.some(quiz => quiz.isPublished && quiz.id === selectedQuizByModule[module.id]) ? selectedQuizByModule[module.id] : ''}
                          onChange={(event) =>
                            setSelectedQuizByModule((current) => ({ ...current, [module.id]: event.target.value }))
                          }
                          className="rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs font-bold disabled:bg-gray-50 text-gray-800"
                        >
                          <option value="">إرفاق اختبار معتمد من مركز الاختبارات (Quiz / Assessment)...</option>
                          {approvedAssessments
                            .filter((quiz) => quiz.isPublished)
                            .map((quiz) => (
                              <option key={quiz.id} value={quiz.id}>
                                📝 {quiz.title} ({quiz.kind === 'mock' ? 'محاكي قياس' : 'تقييمي'} • {quiz.code})
                              </option>
                            ))}
                        </select>
                        <label className="flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3 py-1.5 text-xs font-black text-amber-800">
                          <input
                            disabled={!canMutate || mutating}
                            type="checkbox"
                            checked={Boolean(previewByModule[module.id])}
                            onChange={(event) =>
                              setPreviewByModule((current) => ({ ...current, [module.id]: event.target.checked }))
                            }
                          />
                          معاينة مجانية
                        </label>
                        <button
                          type="button"
                          disabled={!canMutate || mutating || !approvedAssessments.some(quiz => quiz.isPublished && quiz.id === selectedQuizByModule[module.id])}
                          onClick={() => void onAttachQuizToModule(module)}
                          className="inline-flex items-center justify-center gap-1 rounded-xl bg-amber-600 hover:bg-amber-700 px-4 py-2 text-xs font-black text-white disabled:opacity-50 cursor-pointer"
                        >
                          <Award size={14} />
                          إرفاق الاختبار بالقسم
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </article>
          ))
      )}
    </section>
  );
}
