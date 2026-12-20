import { X } from 'lucide-react';
import {
    type TeacherSkillRow
} from '../../utils/teacherSkillsHelpers';

export function TeacherSkillDrawer({ skill, onClose, onCreateRemedialQuiz }: {
  skill: TeacherSkillRow;
  onClose: () => void;
  onCreateRemedialQuiz: (title: string, className: string) => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs" dir="rtl">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4 animate-scale-in">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <span className="text-[11px] font-black text-rose-600 bg-rose-50 px-2 py-0.5 rounded-md border border-rose-100">
              تحليل فجوة الطلاب
            </span>
            <h3 className="text-base font-black text-slate-900 mt-1">{skill.skill}</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {skill.subjectName} · {skill.className} · متوسط الإتقان: {skill.mastery}%
            </p>
          </div>
          <button
            type="button"
            onClick={() => onClose()}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
          {skill.atRiskStudents.length === 0 ? (
            <div className="py-8 text-center text-xs font-bold text-slate-400">
              جميع طلاب هذا الفصل أتقنوا هذه المهارة بنجاح! 🌟
            </div>
          ) : (
            skill.atRiskStudents.map((st) => (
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
                      onCreateRemedialQuiz(`تدريب علاجي مخصص: ${skill.skill} - ${st.name}`, skill.className);
                      onClose();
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
            إجمالي المحتاجين للدعم: {skill.atRiskStudents.length} طلاب
          </span>
          <button
            type="button"
            onClick={() => {
              onCreateRemedialQuiz(`تدريب علاجي: ${skill.skill}`, skill.className);
              onClose();
            }}
            className="rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 px-4 py-2 text-xs font-black text-white shadow-xs cursor-pointer"
          >
            إنشاء تدريب جماعي لهذا الفصل 🚀
          </button>
        </div>
      </div>
    </div>
  );
}
