import { Video, X } from 'lucide-react';
import { useTrainerDashboard } from './TrainerDashboardContext';

export function TrainerScheduleModal() {
  const { submitting, taxonomy, scopedPaths, showScheduleLiveModal, setShowScheduleLiveModal, sessionPathId, setSessionPathId, sessionSubjectId, setSessionSubjectId, sessionSkillId, setSessionSkillId, sessionFormError, setSessionFormError, sessionSubjects, sessionSkills, newSessionTitle, setNewSessionTitle, newSessionType, setNewSessionType, newSessionMeetingUrl, setNewSessionMeetingUrl, newSessionMeetingAt, setNewSessionMeetingAt, newSessionDuration, setNewSessionDuration, handleScheduleLiveSession } = useTrainerDashboard();
  return (
    <>
    {showScheduleLiveModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" dir="rtl">
              <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                  <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                    <Video className="text-amber-500" size={18} /> جدولة لقاء تدريبي حي
                  </h3>
                  <button type="button" onClick={() => setShowScheduleLiveModal(false)} className="rounded-xl p-1 text-slate-400 hover:bg-slate-100">
                    <X size={18} />
                  </button>
                </div>
                <form onSubmit={handleScheduleLiveSession} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">عنوان اللقاء</label>
                    <input
                      type="text"
                      required
                      value={newSessionTitle}
                      onChange={(e) => setNewSessionTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المسار</label>
                      <select
                        value={sessionPathId}
                        onChange={(e) => {
                          setSessionPathId(e.target.value);
                          setSessionSubjectId('');
                          setSessionFormError('');
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        {scopedPaths.length === 0 ? <option value="">لا توجد مسارات متاحة</option> : null}
                        {scopedPaths.map((path) => (
                          <option key={path.id} value={path.id}>{path.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المادة</label>
                      <select
                        value={sessionSubjectId}
                        onChange={(e) => {
                          setSessionSubjectId(e.target.value);
                          setSessionSkillId('');
                          setSessionFormError('');
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        {sessionSubjects.length === 0 ? <option value="">لا توجد مواد متاحة</option> : null}
                        {sessionSubjects.map((subject) => (
                          <option key={subject.id} value={subject.id}>{subject.name}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">المهارة</label>
                    <select
                      value={sessionSkillId}
                      onChange={(e) => {
                        setSessionSkillId(e.target.value);
                        setSessionFormError('');
                      }}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                    >
                      <option value="">اختر المهارة المرتبطة باللقاء</option>
                      {sessionSkills.map((skill) => (
                        <option key={skill.id} value={skill.id}>{skill.name}</option>
                      ))}
                    </select>
                  </div>
                  {!taxonomy ? (
                    <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] font-bold text-slate-500">جارٍ تحميل المسارات والمواد...</p>
                  ) : null}
                  {sessionFormError ? (
                    <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] font-black text-rose-700">{sessionFormError}</p>
                  ) : null}
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المنصة</label>
                      <select
                        value={newSessionType}
                        onChange={(e) => setNewSessionType(e.target.value as typeof newSessionType)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      >
                        <option value="zoom">Zoom</option>
                        <option value="google_meet">Google Meet</option>
                        <option value="teams">Microsoft Teams</option>
                        <option value="live_youtube">YouTube Live</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">المدة (دقائق)</label>
                      <input
                        type="number"
                        min="15"
                        value={newSessionDuration}
                        onChange={(e) => setNewSessionDuration(Number(e.target.value))}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">الموعد</label>
                      <input
                        type="datetime-local"
                        value={newSessionMeetingAt}
                        onChange={(e) => setNewSessionMeetingAt(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">رابط البث (اختياري)</label>
                      <input
                        type="url"
                        value={newSessionMeetingUrl}
                        onChange={(e) => setNewSessionMeetingUrl(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-800"
                        dir="ltr"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button type="button" onClick={() => setShowScheduleLiveModal(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-700">
                      إلغاء
                    </button>
                    <button type="submit" disabled={submitting} className="rounded-xl bg-amber-500 px-5 py-2 text-xs font-black text-white hover:bg-amber-600 disabled:opacity-50">
                      {submitting ? 'جارٍ الحفظ...' : 'تأكيد الجدولة'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

    </>
  );
}
