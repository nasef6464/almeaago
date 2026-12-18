import { CheckCircle2, HelpCircle, Layers, PenTool, Play, Send, Square } from 'lucide-react';
import type {
  TeacherWorkspace,
  TeacherWorkspaceAssignment,
  TeacherWorkspaceSchool,
} from '../../../organizations/api/organizations-client';
import type { ClassroomPresentation, ClassroomSession } from '../../api/classroom-types';
import { ClassroomJoinQR } from '../ClassroomJoinQR';

interface Scope {
  school: TeacherWorkspaceSchool;
  assignment: TeacherWorkspaceAssignment;
}

interface ClassroomTeacherSidebarProps {
  workspace: TeacherWorkspace | null;
  scope: Scope | null;
  subjectNames: Record<string, string>;
  session: ClassroomSession | null;
  pin: string;
  busy: string;
  activeQuestion: ClassroomPresentation['questions'][number] | undefined;
  showWhiteboard: boolean;
  onChooseScope: (school: TeacherWorkspaceSchool, assignment: TeacherWorkspaceAssignment) => void;
  onStart: () => void;
  onPublishFirst: () => void;
  onReveal: () => void;
  onEndBatch: () => void;
  onOpenPushDrawer: () => void;
  onToggleWhiteboard: () => void;
  onOpenPollModal: () => void;
  onEndSession: () => void;
}

export function ClassroomTeacherSidebar({
  workspace,
  scope,
  subjectNames,
  session,
  pin,
  busy,
  activeQuestion,
  showWhiteboard,
  onChooseScope,
  onStart,
  onPublishFirst,
  onReveal,
  onEndBatch,
  onOpenPushDrawer,
  onToggleWhiteboard,
  onOpenPollModal,
  onEndSession,
}: ClassroomTeacherSidebarProps) {
  return (
    <aside className="space-y-4">
      <div className="rounded-3xl border bg-white p-4 shadow-sm">
        <h2 className="font-black">نطاق التدريس</h2>
        <div className="mt-3 space-y-2">
          {workspace?.schools.flatMap((s) =>
            s.assignments.map((a) => (
              <button
                key={a.assignmentId}
                type="button"
                onClick={() => onChooseScope(s, a)}
                className={
                  'w-full rounded-2xl border p-3 text-right ' +
                  (scope?.assignment.assignmentId === a.assignmentId
                    ? 'border-indigo-500 bg-indigo-50'
                    : 'bg-white')
                }
              >
                <div className="font-black">
                  {s.schoolName} · {a.className}
                </div>
                <div className="mt-1 text-xs font-bold text-gray-500">
                  {subjectNames[a.subjectId] || a.subjectId} · {a.studentCount} طالب
                </div>
              </button>
            )),
          )}
        </div>
      </div>

      {session ? (
        <div className="rounded-3xl border bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="font-black">الحصة الحالية</h2>
            <span className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-black text-cyan-800">
              {session.status}
            </span>
          </div>
          {pin ? (
            <div className="mt-4 grid place-items-center gap-3 rounded-2xl bg-slate-950 p-4 text-center text-white">
              <ClassroomJoinQR pin={pin} size={132} />
              <div>
                <div className="text-xs font-bold text-slate-400">PIN بديل للـQR</div>
                <div className="mt-1 text-4xl font-black tracking-[.25em]" dir="ltr">
                  {pin}
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-3 rounded-xl bg-amber-50 p-3 text-xs font-bold text-amber-800">
              PIN لا يُخزن كنص صريح على الخادم؛ عند استعادة جلسة قديمة يبقى الانضمام من رابط/رمز محفوظ لدى المعلم فقط.
            </div>
          )}

          <div className="mt-3 grid gap-2">
            {session.status === 'draft' ? (
              <button
                type="button"
                onClick={onStart}
                disabled={busy !== ''}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 font-black text-white"
              >
                <Play size={17} />
                بدء الحصة
              </button>
            ) : null}

            {session.status === 'live' && session.activeQuestionOrdinal === null ? (
              <button
                type="button"
                onClick={onPublishFirst}
                disabled={busy !== ''}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 font-black text-white"
              >
                <Send size={17} />
                نشر السؤال الأول
              </button>
            ) : null}

            {session.status === 'live' && session.activeQuestionOrdinal !== null ? (
              <button
                type="button"
                onClick={onReveal}
                disabled={busy !== '' || Boolean(activeQuestion?.revealed)}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 font-black text-white disabled:opacity-40"
              >
                <CheckCircle2 size={17} />
                إظهار الحل
              </button>
            ) : null}

            {session.status === 'live' && session.activeBatchId ? (
              <button
                type="button"
                onClick={onEndBatch}
                disabled={busy !== ''}
                className="inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 font-black"
              >
                <Square size={16} />
                إنهاء الدفعة
              </button>
            ) : null}

            {session.status === 'live' ? (
              <button
                type="button"
                onClick={onOpenPushDrawer}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 font-black text-slate-800"
              >
                <Layers size={16} />
                إرسال دفعة أسئلة
              </button>
            ) : null}

            {session.status === 'live' ? (
              <button
                type="button"
                onClick={onToggleWhiteboard}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 font-black text-indigo-800"
              >
                <PenTool size={16} />
                {showWhiteboard ? 'إخفاء السبورة الذكية' : 'فتح السبورة الذكية'}
              </button>
            ) : null}

            {session.status === 'live' ? (
              <button
                type="button"
                onClick={onOpenPollModal}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 font-black text-amber-800"
              >
                <HelpCircle size={16} />
                تصويت سريع
              </button>
            ) : null}

            {session.status === 'live' ? (
              <button
                type="button"
                onClick={onEndSession}
                disabled={busy !== ''}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 font-black text-white"
              >
                <Square size={16} />
                إنهاء الحصة وحفظ التقرير
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </aside>
  );
}
