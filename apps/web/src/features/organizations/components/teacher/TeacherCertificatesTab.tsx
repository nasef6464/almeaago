import React from 'react';
import { Trophy } from 'lucide-react';

export const TeacherCertificatesTab: React.FC<{ onOpenModal: () => void }> = ({ onOpenModal }) => (
  <div className="space-y-6 animate-fade-in">
    <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-5">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-black text-slate-900">
            <Trophy className="text-amber-500" size={22} /> شهادات التقدير والتحفيز الصفي
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            إصدار شهادات شكر وتقدير رسمية للطلاب المتميزين في الحصص الذكية وسرعة التحديات.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenModal}
          className="flex items-center gap-2 rounded-2xl bg-amber-500 hover:bg-amber-600 px-5 py-3 text-xs sm:text-sm font-black text-white shadow-md active:scale-95 transition-all"
        >
          <Trophy size={16} /> فتح مولد الشهادات الرسمي 🏆
        </button>
      </div>

      <div className="mt-6 rounded-2xl border border-amber-100 bg-amber-50/30 p-8 text-center max-w-2xl mx-auto">
        <Trophy size={42} className="mx-auto text-amber-500 mb-3" />
        <h3 className="text-base font-black text-amber-950">تحفيز أبطال الحصص الذكية والمسابقات</h3>
        <p className="mt-2 text-xs text-amber-800 leading-6 font-medium">
          يمكنك تخصيص اسم الطالب، الفصل الدراسي، نوع الإنجاز (الفائز بتحدي السرعة ⚡، الأكثر تفاعلاً 🌟، التميز الأكاديمي 🏆)، مع توقيع المعلم الرسمي، وختم إدارة المدرسة، وإمكانية التحميل والطباعة والمشاركة الفورية عبر واتساب لولي الأمر.
        </p>
        <button
          type="button"
          onClick={onOpenModal}
          className="mt-5 rounded-xl bg-amber-500 hover:bg-amber-600 px-6 py-2.5 text-xs font-black text-white shadow-xs"
        >
          إنشاء شهادة تقدير الآن 📜
        </button>
      </div>
    </div>
  </div>
);
