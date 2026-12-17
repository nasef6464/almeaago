import React from 'react';
import { Bookmark, Presentation, Zap } from 'lucide-react';
import type { TeacherWorkspaceSchool } from '../../api/organizations-client';

interface TeacherSmartClassroomTabProps {
  selectedSchool: TeacherWorkspaceSchool | undefined;
  onOpenScheduler: (classId?: string) => void;
  onOpenPreparedQuestions: () => void;
}

/**
 * Smart classroom launcher tab for quick challenge or prepared question packs.
 */
export function TeacherSmartClassroomTab({
  selectedSchool,
  onOpenScheduler,
  onOpenPreparedQuestions,
}: TeacherSmartClassroomTabProps) {
  return (
    <div className="space-y-6 animate-fade-in">
      <div className="rounded-3xl border border-indigo-100 bg-gradient-to-l from-indigo-50/90 via-white to-white p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white font-bold">
                <Presentation size={20} />
              </span>
              <h2 className="text-xl font-black text-slate-900">مركز إدارة وإطلاق الحصص الذكية</h2>
            </div>
            <p className="mt-2 text-xs sm:text-sm text-slate-600 max-w-xl leading-6 font-medium">
              يتيح لك النظام نمطين متكاملين: بث <b>سؤال تحدي فردي سريع ⚡</b> أو <b>حزمة أسئلة متكاملة 📚</b> مع إمكانية التبديل اللحظي وعرض شاشة البروجكتور الذكية.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onOpenScheduler()}
            className="flex items-center gap-2 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-6 py-3 text-xs sm:text-sm font-black text-white shadow-md active:scale-95 transition-all"
          >
            <Zap size={16} /> إطلاق حصة الآن (تحديد اليوم والحصة) 🚀
          </button>
        </div>
      </div>

      {/* Mode Options Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 font-black text-sm text-amber-950 mb-2">
              <Zap size={18} className="text-amber-600" /> النمط الأول: سؤال تحدي سريع فردي ⚡
            </div>
            <p className="text-xs text-amber-900/80 leading-5 font-medium">
              بث فوري لسؤال واحد سريع بمهلة 30 أو 45 أو 60 ثانية مع نقاط مضاعفة ورادار استجابات لحظي لكشف الفهم وكسر رتابة الحصة.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenScheduler()}
            className="mt-4 inline-flex items-center gap-1 text-xs font-black text-amber-700 hover:text-amber-900"
          >
            إطلاق تحدي سريع الآن ←
          </button>
        </div>

        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 font-black text-sm text-indigo-950 mb-2">
              <Bookmark size={18} className="text-indigo-600" /> النمط الثاني: حزمة أسئلة صفية متتابعة 📚
            </div>
            <p className="text-xs text-indigo-900/80 leading-5 font-medium">
              إطلاق جلسة تدريب صفي متتابعة من 2 إلى 10 أسئلة مجهزة مسبقاً، مع رابط السبورة التفاعلية للبروجكتور وكشف الأسئلة سؤالاً بعد سؤال.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPreparedQuestions}
            className="mt-4 inline-flex items-center gap-1 text-xs font-black text-indigo-700 hover:text-indigo-900"
          >
            تحضير وتجهيز الحزم مسبقاً ←
          </button>
        </div>
      </div>

      {/* Direct Class Launcher Grid */}
      <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs">
        <h3 className="text-sm font-black text-slate-900 mb-4">اختر الفصل الدراسي لبدء الحصة التفاعلية</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(selectedSchool?.assignments || []).map((assignment) => (
            <div
              key={assignment.assignmentId}
              className="rounded-2xl border border-slate-100 p-4 bg-slate-50/50 hover:bg-white hover:border-indigo-200 transition-all flex flex-col justify-between"
            >
              <div>
                <p className="font-black text-slate-900 text-sm">{assignment.className}</p>
                <p className="text-xs text-slate-500 mt-1">القدرات العامة · {assignment.studentCount || 0} طلاب</p>
              </div>
              <button
                type="button"
                onClick={() => onOpenScheduler(assignment.classId)}
                className="mt-4 flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-black text-white hover:bg-indigo-700 active:scale-95 transition-all"
              >
                <Presentation size={13} /> إطلاق الحصة
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
