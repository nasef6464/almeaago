interface LessonLiveMeetingSectionProps {
  canMutate: boolean;
  meetingUrl: string;
  setMeetingUrl: (value: string) => void;
  meetingAt: string;
  setMeetingAt: (value: string) => void;
  joinInstructions: string;
  setJoinInstructions: (value: string) => void;
  recordingUrl: string;
  setRecordingUrl: (value: string) => void;
  showRecording: boolean;
  setShowRecording: (value: boolean) => void;
}

export function LessonLiveMeetingSection({
  canMutate,
  meetingUrl,
  setMeetingUrl,
  meetingAt,
  setMeetingAt,
  joinInstructions,
  setJoinInstructions,
  recordingUrl,
  setRecordingUrl,
  showRecording,
  setShowRecording,
}: LessonLiveMeetingSectionProps) {
  return (
    <section className="grid gap-4 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 md:grid-cols-2">
      <label className="space-y-2">
        <span className="text-sm font-black text-gray-700">رابط الاجتماع *</span>
        <input
          disabled={!canMutate}
          type="url"
          maxLength={2048}
          value={meetingUrl}
          onChange={(event) => setMeetingUrl(event.target.value)}
          className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
        />
      </label>
      <label className="space-y-2">
        <span className="text-sm font-black text-gray-700">موعد الاجتماع *</span>
        <input
          disabled={!canMutate}
          type="datetime-local"
          value={meetingAt}
          onChange={(event) => setMeetingAt(event.target.value)}
          className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
        />
      </label>
      <label className="space-y-2 md:col-span-2">
        <span className="text-sm font-black text-gray-700">تعليمات الانضمام</span>
        <textarea
          disabled={!canMutate}
          rows={4}
          maxLength={10000}
          value={joinInstructions}
          onChange={(event) => setJoinInstructions(event.target.value)}
          className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium disabled:bg-gray-50"
        />
      </label>
      <label className="space-y-2">
        <span className="text-sm font-black text-gray-700">رابط التسجيل</span>
        <input
          disabled={!canMutate}
          type="url"
          maxLength={2048}
          value={recordingUrl}
          onChange={(event) => setRecordingUrl(event.target.value)}
          className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
        />
      </label>
      <label className="flex items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm font-black text-gray-700">
        <input
          disabled={!canMutate}
          type="checkbox"
          checked={showRecording}
          onChange={(event) => setShowRecording(event.target.checked)}
        />
        إظهار التسجيل بعد اللقاء
      </label>
    </section>
  );
}
