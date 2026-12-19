import React, { useMemo, useState } from 'react';
import { Award, Filter, LayoutGrid, ListFilter, RotateCcw, Search, Target, X, Zap } from 'lucide-react';
import type { LearningEvidenceReport } from '../../../learning/api/learning-client';
import {
  buildTeacherSkills,
  filterTeacherSkills,
  type TeacherSkillRow,
} from '../../utils/teacherSkillsHelpers';

export interface TeacherSkillsRadarTabProps {
  evidenceReport: LearningEvidenceReport | null;
  evidenceSubjectId: string;
  evidenceSubjects: Array<[string, string]>;
  evidenceClassId: string;
  teacherClasses: Array<{ id: string; name: string }>;
  assignments: Array<{ classId: string; className: string }>;
  teacherStudents: Array<{ id: string; name: string; className: string }>;
  onCreateRemedialQuiz: (title: string, className: string) => void;
  onOpenCreateAssessmentModal: () => void;
}

export const TeacherSkillsRadarTab: React.FC<TeacherSkillsRadarTabProps> = ({
  evidenceReport,
  evidenceSubjectId,
  evidenceSubjects,
  evidenceClassId,
  teacherClasses,
  assignments,
  teacherStudents,
  onCreateRemedialQuiz,
  onOpenCreateAssessmentModal,
}) => {
  const [skillLevelFilter, setSkillLevelFilter] = useState<'all' | 'critical' | 'watch' | 'mastered'>('all');
  const [skillPathFilter, setSkillPathFilter] = useState<string>('all');
  const [skillSubjectFilter, setSkillSubjectFilter] = useState<string>('all');
  const [skillClassFilter, setSkillClassFilter] = useState<string>('all');
  const [skillGradeFilter, setSkillGradeFilter] = useState<string>('all');
  const [skillStudentFilter, setSkillStudentFilter] = useState<string>('all');
  const [skillSearchQuery, setSkillSearchQuery] = useState<string>('');
  const [skillsViewMode, setSkillsViewMode] = useState<'cards' | 'matrix'>('cards');
  const [activeSkillForDrawer, setActiveSkillForDrawer] = useState<TeacherSkillRow | null>(null);

  const teacherSkills = useMemo(
    () => buildTeacherSkills(evidenceReport, evidenceSubjectId, evidenceSubjects, evidenceClassId, teacherClasses),
    [evidenceReport, evidenceSubjectId, evidenceSubjects, evidenceClassId, teacherClasses],
  );

  const filteredSkillsList = useMemo(
    () =>
      filterTeacherSkills(teacherSkills, {
        level: skillLevelFilter,
        pathId: skillPathFilter,
        subjectName: skillSubjectFilter,
        classId: skillClassFilter,
        gradeName: skillGradeFilter,
        studentId: skillStudentFilter,
        searchQuery: skillSearchQuery,
      }),
    [
      teacherSkills,
      skillLevelFilter,
      skillPathFilter,
      skillSubjectFilter,
      skillClassFilter,
      skillGradeFilter,
      skillStudentFilter,
      skillSearchQuery,
    ],
  );

  const teacherSkillsCount = teacherSkills.length;
  const hasActiveSkillFilters =
    skillLevelFilter !== 'all' ||
    skillPathFilter !== 'all' ||
    skillSubjectFilter !== 'all' ||
    skillClassFilter !== 'all' ||
    skillGradeFilter !== 'all' ||
    skillStudentFilter !== 'all' ||
    skillSearchQuery.trim() !== '';

  const resetSkillFilters = () => {
    setSkillLevelFilter('all');
    setSkillPathFilter('all');
    setSkillSubjectFilter('all');
    setSkillClassFilter('all');
    setSkillGradeFilter('all');
    setSkillStudentFilter('all');
    setSkillSearchQuery('');
  };

  return (
  <div className="space-y-6 animate-fade-in" data-testid="teacher-skills-radar">
    <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 pb-5">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
            <Award className="text-indigo-600" size={22} /> رادار فجوات الفصول وتحليل الإتقان
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            فلترة دقيقة للمهارات حسب المسارات والمواد والمراحل والفصول والطلاب · تصنيف القوة والضعف والتدخل الفوري.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center rounded-2xl border border-slate-200 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setSkillsViewMode('cards')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-black transition-all cursor-pointer ${
                skillsViewMode === 'cards' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid size={14} />
              <span>بطاقات المهارات</span>
            </button>
            <button
              type="button"
              onClick={() => setSkillsViewMode('matrix')}
              className={`flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-black transition-all cursor-pointer ${
                skillsViewMode === 'matrix' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ListFilter size={14} />
              <span>مصفوفة الفصول</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenCreateAssessmentModal}
            className="flex items-center gap-1.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-black text-white shadow-sm transition-all"
          >
            <Zap size={14} /> إنشاء تدريب علاجي للمهارات الضعيفة
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-slate-50/50 p-4 sm:p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200/70 pb-3 text-xs font-black text-slate-700">
          <span className="flex items-center gap-1.5 text-indigo-700">
            <Filter size={15} /> فلترة منظومة المهارات الشاملة (منع التكدس)
          </span>
          <span className="text-slate-500 font-bold">
            عرض <span className="text-indigo-600 font-black">{filteredSkillsList.length}</span> من أصل{' '}
            <span className="text-slate-900">{teacherSkillsCount}</span> مهارة
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div>
            <label className="text-[11px] font-black text-slate-600 mb-1 block">مستوى التمكن</label>
            <select
              value={skillLevelFilter}
              onChange={(e) => { const value = e.target.value; if (value === 'all' || value === 'critical' || value === 'watch' || value === 'mastered') setSkillLevelFilter(value); }}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المستويات</option>
              <option value="critical">مهارات حرجة (&lt; 60%)</option>
              <option value="watch">قيد التعزيز (60% - 74%)</option>
              <option value="mastered">مهارات متقنة (≥ 75%)</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-black text-slate-600 mb-1 block">المسار التعليمي</label>
            <select
              value={skillPathFilter}
              onChange={(e) => setSkillPathFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المسارات</option>
              <option value="qudrat">القدرات العامة</option>
              <option value="tahsili">التحصيلي العلمي</option>
              <option value="nafes">نافس الوطني</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-black text-slate-600 mb-1 block">المادة الدراسية</label>
            <select
              value={skillSubjectFilter}
              onChange={(e) => setSkillSubjectFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المواد</option>
              <option value="القدرات الكمي">القدرات الكمي</option>
              <option value="القدرات اللفظي">القدرات اللفظي</option>
              <option value="رياضيات">رياضيات التحصيلي</option>
              <option value="فيزياء">فيزياء التحصيلي</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-black text-slate-600 mb-1 block">الفصل المسند</label>
            <select
              value={skillClassFilter}
              onChange={(e) => setSkillClassFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل فصولي المسندة</option>
              {assignments.map((c) => (
                <option key={c.classId} value={c.classId}>{c.className}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-black text-slate-600 mb-1 block">المرحلة الدراسية</label>
            <select
              value={skillGradeFilter}
              onChange={(e) => setSkillGradeFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المراحل</option>
              <option value="الثالث الثانوي">الصف الثالث الثانوي</option>
              <option value="الثاني الثانوي">الصف الثاني الثانوي</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-black text-slate-600 mb-1 block">تحديد الطالب</label>
            <select
              value={skillStudentFilter}
              onChange={(e) => setSkillStudentFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل الطلاب</option>
              {teacherStudents.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.className})</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
          <div className="relative flex-1">
            <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={skillSearchQuery}
              onChange={(e) => setSkillSearchQuery(e.target.value)}
              placeholder="بحث باسم المهارة أو المادة أو الفصل..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-10 pl-4 text-xs font-medium focus:border-indigo-500 focus:outline-none transition-all"
            />
            {skillSearchQuery && (
              <button
                type="button"
                onClick={() => setSkillSearchQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {hasActiveSkillFilters && (
            <button
              type="button"
              onClick={resetSkillFilters}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw size={13} />
              <span>إعادة ضبط فلاتر المهارات</span>
            </button>
          )}
        </div>

        {hasActiveSkillFilters && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/60 text-xs">
            <span className="font-bold text-slate-500 ml-1">تصفية المهارات النشطة:</span>
            {skillLevelFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                المستوى: {skillLevelFilter === 'critical' ? 'حرجة' : skillLevelFilter === 'watch' ? 'قيد التعزيز' : 'متقنة'}
                <button type="button" onClick={() => setSkillLevelFilter('all')}><X size={11} /></button>
              </span>
            )}
            {skillPathFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                المسار: {skillPathFilter === 'qudrat' ? 'القدرات العامة' : skillPathFilter === 'tahsili' ? 'التحصيلي العلمي' : 'نافس الوطني'}
                <button type="button" onClick={() => setSkillPathFilter('all')}><X size={11} /></button>
              </span>
            )}
            {skillSubjectFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                المادة: {skillSubjectFilter}
                <button type="button" onClick={() => setSkillSubjectFilter('all')}><X size={11} /></button>
              </span>
            )}
            {skillClassFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                الفصل: {assignments.find((c) => c.classId === skillClassFilter)?.className || skillClassFilter}
                <button type="button" onClick={() => setSkillClassFilter('all')}><X size={11} /></button>
              </span>
            )}
            {skillStudentFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-purple-50 border border-purple-200 px-2 py-0.5 text-[11px] font-bold text-purple-700">
                الطالب: {teacherStudents.find((s) => s.id === skillStudentFilter)?.name || skillStudentFilter}
                <button type="button" onClick={() => setSkillStudentFilter('all')}><X size={11} /></button>
              </span>
            )}
          </div>
        )}
      </div>

      {skillsViewMode === 'cards' ? (
        filteredSkillsList.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white py-16 text-center shadow-xs">
            <Target size={40} className="mx-auto text-slate-300 mb-3" />
            <p className="text-sm font-black text-slate-700">لا توجد مهارات تطابق هذه التصفية</p>
            <p className="text-xs text-slate-400 mt-1">جرّب إلغاء بعض الفلاتر لاستعراض باقي المهارات الأكاديمية لفصولك.</p>
            <button
              type="button"
              onClick={resetSkillFilters}
              className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700"
            >
              عرض جميع مهارات فصولي
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredSkillsList.map((sk) => {
              const isCritical = sk.mastery < 60;
              const isWatch = sk.mastery >= 60 && sk.mastery < 75;
              const cardBg = isCritical ? 'border-rose-200 bg-rose-50/20' : isWatch ? 'border-amber-200 bg-amber-50/20' : 'border-emerald-200 bg-emerald-50/20';
              const badgeColor = isCritical ? 'bg-rose-50 text-rose-700 border-rose-200' : isWatch ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200';
              const barColor = isCritical ? 'bg-rose-500' : isWatch ? 'bg-amber-500' : 'bg-emerald-500';

              return (
                <div
                  key={sk.id}
                  className={`rounded-2xl border p-4.5 shadow-xs hover:shadow-md transition-all bg-white flex flex-col justify-between ${cardBg}`}
                >
                  <div>
                    <div className="flex justify-between items-start gap-2">
                      <h4 className="text-sm font-black text-slate-900 leading-snug">{sk.skill}</h4>
                      <span className={`rounded-lg px-2 py-0.5 text-xs font-black border shrink-0 ${badgeColor}`}>
                        {sk.mastery}%
                      </span>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-bold text-slate-500">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5">{sk.pathName}</span>
                      <span className="rounded-md bg-indigo-50 text-indigo-700 px-2 py-0.5">{sk.subjectName}</span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5">{sk.className}</span>
                    </div>

                    <div className="mt-3">
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div className={`h-full ${barColor} rounded-full transition-all duration-700`} style={{ width: `${Math.max(6, sk.mastery)}%` }} />
                      </div>
                    </div>

                    <div className="mt-3 flex justify-between items-center text-[11px] text-slate-500 font-bold">
                      <span>{sk.attempts} محاولة قياس</span>
                      {sk.atRiskStudents.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setActiveSkillForDrawer(sk)}
                          className="rounded-lg bg-rose-50 px-2 py-0.5 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-colors font-black cursor-pointer"
                        >
                          {sk.atRiskStudents.length} طلاب بحاجة دعم ←
                        </button>
                      ) : (
                        <span className="text-emerald-600 font-black">متقنة بالكامل ✓</span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100/80 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onCreateRemedialQuiz(`تدريب علاجي: ${sk.skill}`, sk.className)}
                      className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200/80 px-3 py-2 text-xs font-black transition-colors cursor-pointer"
                    >
                      <Zap size={13} /> تدريب علاجي فوري
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-500 font-black border-b border-slate-200">
              <tr>
                <th className="p-3.5">المهارة الأكاديمية</th>
                <th className="p-3.5">المادة والمسار</th>
                <th className="p-3.5">الفصل</th>
                <th className="p-3.5 text-center">نسبة الإتقان</th>
                <th className="p-3.5 text-center">الطلاب المتعثرون</th>
                <th className="p-3.5 text-center">الإجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-bold text-slate-700">
              {filteredSkillsList.map((sk) => (
                <tr key={sk.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="p-3.5 font-black text-slate-900">{sk.skill}</td>
                  <td className="p-3.5 text-slate-500">{sk.subjectName} · {sk.pathName}</td>
                  <td className="p-3.5 text-slate-600">{sk.className}</td>
                  <td className="p-3.5 text-center">
                    <span className={`inline-block rounded-lg px-2 py-0.5 font-black border text-xs ${
                      sk.mastery < 60 ? 'bg-rose-50 text-rose-700 border-rose-200' : sk.mastery < 75 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}>
                      {sk.mastery}%
                    </span>
                  </td>
                  <td className="p-3.5 text-center">
                    {sk.atRiskStudents.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setActiveSkillForDrawer(sk)}
                        className="text-xs font-black text-rose-600 hover:underline cursor-pointer"
                      >
                        {sk.atRiskStudents.length} طلاب
                      </button>
                    ) : (
                      <span className="text-emerald-600 font-bold">لا يوجد</span>
                    )}
                  </td>
                  <td className="p-3.5 text-center">
                    <button
                      type="button"
                      onClick={() => onCreateRemedialQuiz(`تدريب علاجي: ${sk.skill}`, sk.className)}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-white font-black hover:bg-indigo-700 active:scale-95 transition-all cursor-pointer"
                    >
                      تدريب ⚡
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>

    {activeSkillForDrawer && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs" dir="rtl">
        <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4 animate-scale-in">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <span className="text-[11px] font-black text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-100">
                تحليل فجوة الطلاب
              </span>
              <h3 className="text-base font-black text-slate-900 mt-1">{activeSkillForDrawer.skill}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeSkillForDrawer.subjectName} · {activeSkillForDrawer.className} · متوسط الإتقان: {activeSkillForDrawer.mastery}%
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveSkillForDrawer(null)}
              className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {activeSkillForDrawer.atRiskStudents.length === 0 ? (
              <div className="py-8 text-center text-xs font-bold text-slate-400">
                جميع طلاب هذا الفصل أتقنوا هذه المهارة بنجاح! 🌟
              </div>
            ) : (
              activeSkillForDrawer.atRiskStudents.map((st) => (
                <div
                  key={st.id}
                  className="flex items-center justify-between p-3 rounded-2xl border border-slate-100 bg-slate-50/70 hover:bg-slate-50 transition-all"
                >
                  <div>
                    <h4 className="text-xs font-black text-slate-900">{st.name}</h4>
                    <p className="text-[10px] text-slate-500 mt-0.5">{st.class}</p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className={`rounded-lg px-2 py-0.5 text-xs font-black border ${
                      st.score < 60 ? 'bg-rose-50 text-rose-700 border-rose-200' : 'bg-amber-50 text-amber-700 border-amber-200'
                    }`}>
                      {st.score}% ({st.status})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onCreateRemedialQuiz(`تدريب علاجي مخصص: ${activeSkillForDrawer.skill} - ${st.name}`, activeSkillForDrawer.className);
                        setActiveSkillForDrawer(null);
                      }}
                      className="rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-[11px] font-black text-white shadow-2xs active:scale-95 transition-all cursor-pointer"
                    >
                      توجيه تدريب ⚡
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3">
            <span className="text-xs font-bold text-slate-500">
              إجمالي المحتاجين للدعم: {activeSkillForDrawer.atRiskStudents.length} طلاب
            </span>
            <button
              type="button"
              onClick={() => {
                onCreateRemedialQuiz(`تدريب علاجي: ${activeSkillForDrawer.skill}`, activeSkillForDrawer.className);
                setActiveSkillForDrawer(null);
              }}
              className="rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 px-4 py-2 text-xs font-black text-white shadow-xs cursor-pointer"
            >
              إنشاء تدريب جماعي لهذا الفصل 🚀
            </button>
          </div>
        </div>
      </div>
    )}
  </div>
  );
};
