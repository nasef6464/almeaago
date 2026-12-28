import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { StudentProfileEvidencePanels } from './StudentProfileEvidencePanels';

interface StudentIntelligenceProfileProps {
  schoolId: string;
  studentId: string;
  modules: string[];
  name: string;
  email: string;
  schoolName: string;
  classNames: string[];
  onClose: () => void;
  onOpenTests: () => void;
}

export function StudentIntelligenceProfile({ schoolId, studentId, modules, name, email, schoolName, classNames, onClose, onOpenTests }: StudentIntelligenceProfileProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      dir="rtl"
      aria-labelledby="supervisor-student-profile-name"
      onClose={onClose}
      className="m-auto max-h-[calc(100%-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50"
    >
      <div className="flex items-start justify-between gap-3 border-b border-indigo-100 bg-indigo-50 px-5 py-4">
        <div className="min-w-0">
          <p className="text-xs font-bold text-indigo-700">ملف الطالب في نطاق الإشراف</p>
          <h2 id="supervisor-student-profile-name" className="mt-1 break-words text-xl font-black">{name}</h2>
        </div>
        <button type="button" onClick={onClose} aria-label="إغلاق ملف الطالب" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-700 hover:bg-indigo-100">
          <X size={20} />
        </button>
      </div>
      <div className="space-y-4 p-5">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <dt className="font-bold">المدرسة</dt><dd>{schoolName}</dd>
          <dt className="font-bold">الفصول في القائمة</dt><dd>{classNames.length ? classNames.join('، ') : 'لا توجد أسماء فصول متاحة في القائمة.'}</dd>
          {email ? <><dt className="font-bold">البريد الإلكتروني</dt><dd dir="ltr" className="break-all text-right">{email}</dd></> : null}
        </dl>
        <StudentProfileEvidencePanels key={`${schoolId}:${studentId}`} schoolId={schoolId} studentId={studentId} modules={modules}/>
        <button type="button" onClick={onOpenTests} className="inline-flex min-h-11 items-center rounded-xl border border-indigo-200 px-4 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-50">
          فتح قسم الاختبارات
        </button>
      </div>
    </dialog>
  );
}
