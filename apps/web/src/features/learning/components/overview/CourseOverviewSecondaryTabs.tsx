import React from 'react';
import { CheckCircle, CheckCircle2, Download, FileText, Lock } from 'lucide-react';
import { courseFileURL } from '../../courseFileURL';
import { CourseAssessmentList } from '../CourseAssessmentList';
import type {
  CourseOverviewAssessment,
  CourseOverviewData,
  CourseOverviewFile,
} from './courseOverviewTypes';

export function CourseOverviewDescriptionTab({
  description,
  objectives,
  features,
}: {
  description?: string;
  objectives: string[];
  features: string[];
}) {
  return (
    <div className="space-y-8">
      <div>
        <h3 className="text-lg font-black text-gray-900 mb-3">عن هذه الدورة</h3>
        <p className="text-sm sm:text-base text-gray-700 leading-8">
          {description || 'دورة شاملة ومصممة بأعلى معايير الجودة التعليمية لتمكين الطلاب من استيعاب كافة مهارات المنهج والتفوق في الاختبارات الوزارية والقياسية.'}
        </p>
      </div>

      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-6">
        <h4 className="text-base font-black text-indigo-950 mb-4 flex items-center gap-2">
          <CheckCircle size={20} className="text-indigo-600" />
          ماذا ستتعلم في هذه الدورة؟
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {objectives.map((obj, i) => (
            <div key={i} className="flex items-start gap-2.5 text-sm text-indigo-900 font-medium">
              <span className="text-emerald-500 font-bold shrink-0 mt-0.5">✓</span>
              <span>{obj}</span>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h4 className="text-base font-black text-gray-900 mb-4">مميزات الدورة</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {features.map((feat, i) => (
            <div key={i} className="rounded-xl border border-gray-100 bg-gray-50/70 p-4 flex items-start gap-3">
              <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700 shrink-0">
                <CheckCircle2 size={16} />
              </div>
              <p className="text-sm font-bold text-gray-800 leading-relaxed">{feat}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CourseOverviewTestsTab({
  course,
  testsList,
  hasAccess,
  onStartTest,
}: {
  course: CourseOverviewData;
  testsList: CourseOverviewAssessment[];
  hasAccess: boolean;
  onStartTest: (testId: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4">
        <h3 className="text-sm font-black text-indigo-950">تشمل الدورة حزمة اختبارات محاكية</h3>
        <p className="mt-1 text-xs font-bold text-indigo-800/80">اختبارات شاملة وتدريبات قياس متوافقة مع معايير الاختبارات الفعلية.</p>
      </div>
      {testsList.length > 0 && (
        <div className="space-y-3">
          {testsList.map((test) => {
            const isLocked = test.access === 'enrolled_paid' && !hasAccess;
            return (
              <div
                key={test.id}
                className="rounded-2xl border border-gray-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 transition-all hover:border-indigo-300 hover:shadow-xs"
              >
                <div>
                  <h4 className="font-black text-gray-900 text-sm md:text-base">{test.title}</h4>
                  <div className="flex items-center gap-3 mt-1 text-xs text-gray-500 font-medium">
                    <span>{test.questionsCount || 20} سؤال</span>
                    <span>•</span>
                    <span>{test.durationMinutes || 30} دقيقة</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onStartTest(test.id)}
                  className="rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-black text-white hover:bg-indigo-700 transition shadow-xs"
                >
                  {isLocked ? 'فتح الاختبار' : 'بدء الاختبار ←'}
                </button>
              </div>
            );
          })}
        </div>
      )}
      <CourseAssessmentList
        courseId={course.id}
        pathId={course.pathId || ''}
        subjectId={course.subjectId || ''}
        hideIfEmpty={testsList.length > 0}
        returnTo={`/course/${encodeURIComponent(course.id)}?tab=tests`}
      />
    </div>
  );
}

export function CourseOverviewFilesTab({
  filesList,
  hasAccess,
}: {
  filesList: CourseOverviewFile[];
  hasAccess: boolean;
}) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50 p-4 text-sm leading-7 text-indigo-800">
        يمكنك تحميل مذكرات الشرح والملخصات المعتمدة لمراجعتها دون الحاجة للاتصال بالإنترنت.
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filesList.length === 0 && <p className="text-sm font-bold text-gray-500">لا توجد ملفات مرفقة بهذه الدورة حاليًا.</p>}
        {filesList.map((file) => {
          const isLocked = file.access !== 'free_preview' && !hasAccess;
          return (
            <div
              key={file.id}
              className={`rounded-2xl border p-4 flex items-center justify-between gap-3 ${
                isLocked
                  ? 'bg-amber-50/40 border-amber-200'
                  : 'bg-white border-gray-200 hover:border-indigo-300 shadow-xs'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                    isLocked ? 'bg-amber-100 text-amber-700' : 'bg-red-50 text-red-600 border border-red-100'
                  }`}
                >
                  {isLocked ? <Lock size={20} /> : <FileText size={20} />}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-black text-gray-900 truncate">{file.title}</p>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                    {file.size || 'الحجم غير محدد'} • {isLocked ? 'ضمن شراء الدورة' : 'مفتوح للجميع'}
                  </p>
                </div>
              </div>

              {isLocked ? (
                <span className="rounded-xl bg-amber-100 p-2 text-xs font-bold text-amber-800">ضمن شراء الدورة</span>
              ) : courseFileURL(file.url) ? (
                <a href={courseFileURL(file.url)} target="_blank" rel="noopener noreferrer" download aria-label={`تحميل ${file.title}`} className="rounded-xl border border-gray-200 p-2.5 text-indigo-700"><Download size={18} /></a>
              ) : (
                <span className="text-xs font-bold text-gray-500">الرابط غير متاح</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
