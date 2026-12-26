import React from 'react';
import { CheckCircle, CheckCircle2, Download, FileText, Lock } from 'lucide-react';
import { courseFileURL } from '../../courseFileURL';
import { CourseAssessmentList } from '../CourseAssessmentList';
import type {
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
          {description || 'لم يضف المدرب وصفًا لهذه الدورة بعد.'}
        </p>
      </div>

      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/50 p-6">
        <h4 className="text-base font-black text-indigo-950 mb-4 flex items-center gap-2">
          <CheckCircle size={20} className="text-indigo-600" />
          ماذا ستتعلم في هذه الدورة؟
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {objectives.length === 0 && <p className="text-sm text-slate-600">لم يحدد المدرب أهداف الدورة بعد.</p>}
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
          {features.length === 0 && <p className="text-sm text-slate-600">لم يضف المدرب مميزات لهذه الدورة بعد.</p>}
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

export function CourseOverviewTestsTab({ course }: { course: CourseOverviewData }) {
  // Legacy presentation cards are descriptive only. Only an authoritative
  // course placement can expose a start action and its access policy.
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4">
        <h3 className="text-sm font-black text-indigo-950">اختبارات الدورة التدريبية</h3>
        <p className="mt-1 text-xs font-bold text-indigo-800/80">تظهر هنا الاختبارات المرتبطة بالدورة حسب صلاحية الوصول.</p>
      </div>
      <CourseAssessmentList
        courseId={course.id}
        pathId={course.pathId || ''}
        subjectId={course.subjectId || ''}
        returnTo={`/course/${encodeURIComponent(course.id)}?tab=tests`}
      />
    </div>
  );
}

export function CourseOverviewFilesTab({
  courseId,
  filesList,
  hasAccess,
  hasUser,
}: {
  courseId: string;
  filesList: CourseOverviewFile[];
  hasAccess: boolean;
  hasUser: boolean;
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
                    {file.size || 'الحجم غير محدد'} • {isLocked ? 'ضمن شراء الدورة' : file.access === 'free_preview' ? 'معاينة مجانية' : 'متاح بصلاحية الدورة'}
                  </p>
                </div>
              </div>

              {isLocked ? (
                <span className="rounded-xl bg-amber-100 p-2 text-xs font-bold text-amber-800">ضمن شراء الدورة</span>
              ) : file.assetId && !hasUser ? (
                <span className="text-xs font-bold text-gray-500">سجّل الدخول لتحميل الملف</span>
              ) : file.assetId ? (
                <a href={`/api/v1/learning-spaces/courses/${encodeURIComponent(courseId)}/files/${encodeURIComponent(file.assetId)}/download`} target="_blank" rel="noopener noreferrer" download aria-label={`تحميل ${file.title}`} className="rounded-xl border border-gray-200 p-2.5 text-indigo-700"><Download size={18} /></a>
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
