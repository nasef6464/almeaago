import { UnifiedFileInput } from '../../../shared/components/UnifiedFileInput';
import { UPLOAD_POLICIES } from '../../../shared/upload/unifiedUpload';
import { FileText, Loader2, Plus, Save, Trash2, Upload } from 'lucide-react';
import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';

import { courseFileURL } from '../../learning/courseFileURL';
import { uploadMediaFile } from '../api/media-upload-client';

export type CourseFileEntry = {
  id: string;
  title: string;
  size: string;
  url?: string;
  assetId?: string;
  access: 'free_preview' | 'enrolled_paid';
};

type Props = {
  courseId: string;
  canMutate: boolean;
  mutating: boolean;
  getCsrfToken: () => Promise<string>;
  courseFiles: CourseFileEntry[];
  setCourseFiles: Dispatch<SetStateAction<CourseFileEntry[]>>;
  setError: (value: string) => void;
  setNotice: (value: string) => void;
  onSaveSettings: (event: FormEvent) => void;
};

/**
 * Course downloadable files and R2 PDF upload tab for CourseEditorPanel.
 */
export function CourseFilesTab({
  courseId,
  canMutate,
  mutating,
  getCsrfToken,
  courseFiles,
  setCourseFiles,
  setError,
  setNotice,
  onSaveSettings,
}: Props) {
  const [newFileTitle, setNewFileTitle] = useState('');
  const [newFileSize, setNewFileSize] = useState('');
  const [newFileURL, setNewFileURL] = useState('');
  const [newFileAccess, setNewFileAccess] = useState<'free_preview' | 'enrolled_paid'>('free_preview');
  const [uploadingFile, setUploadingFile] = useState(false);
  const [fileUploadProgress, setFileUploadProgress] = useState(0);

  return (
    <form id="course-settings-form" onSubmit={onSaveSettings} className="space-y-5 bg-gray-50 p-4 sm:p-6">
      <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-black text-gray-900">ملفات ومذكرات الدورة (Course Files)</h2>
          <p className="mt-1 text-xs text-gray-500 font-medium">
            أضف مذكرات الشرح وحقائب التدريب القابلة للتحميل من قِبل الطلاب.
          </p>
        </div>

        {/* Add file form */}
        <div className="p-4 rounded-2xl border border-dashed border-gray-200 bg-slate-50/70 grid gap-3 sm:grid-cols-[1fr_120px_160px_auto] sm:items-end">
          <label className="space-y-1">
            <span className="text-xs font-black text-gray-700">اسم الملف / المذكرة *</span>
            <input
              value={newFileTitle}
              onChange={(e) => setNewFileTitle(e.target.value)}
              placeholder="مثال: الحقيبة التدريبية الشاملة.pdf"
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-black text-gray-700">رابط الملف *</span>
            <input
              type="url"
              value={newFileURL}
              onChange={(e) => setNewFileURL(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-black text-gray-700">الحجم</span>
            <input
              value={newFileSize}
              onChange={(e) => setNewFileSize(e.target.value)}
              placeholder="4.5 ميجابايت"
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold"
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-black text-gray-700">صلاحية الوصول</span>
            <select
              value={newFileAccess}
              onChange={(e) => setNewFileAccess(e.target.value as 'free_preview' | 'enrolled_paid')}
              className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-xs font-bold"
            >
              <option value="free_preview">مفتوح للجميع</option>
              <option value="enrolled_paid">ضمن شراء الدورة</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => {
              const t = newFileTitle.trim();
              if (!t || !courseFileURL(newFileURL)) {
                setError('اكتب اسم الملف ورابطًا صالحًا يبدأ بـ http أو https.');
                return;
              }
              setError('');
              setCourseFiles((prev) => [
                ...prev,
                {
                  id: `file-${Date.now()}`,
                  title: t,
                  size: newFileSize.trim(),
                  url: courseFileURL(newFileURL),
                  access: newFileAccess,
                },
              ]);
              setNewFileTitle('');
              setNewFileSize('');
              setNewFileURL('');
            }}
            className="rounded-xl bg-slate-800 text-white px-4 py-2 text-xs font-black hover:bg-slate-900 cursor-pointer h-9 flex items-center justify-center gap-1"
          >
            <Plus size={15} />
            إضافة ملف
          </button>
        </div>

        {/* Upload PDF directly to R2 */}
        <div className="p-4 rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-black text-indigo-900">رفع ملف PDF مباشر إلى R2 (محمي حسب الصلاحية)</div>
            <div className="text-[11px] font-medium text-indigo-700">
              يستخدم صلاحية الوصول المختارة أدناه ويحفظ مرجع الملف دون تمرير البايتات عبر Go.
            </div>
          </div>
          <label
            className={`inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-black text-white cursor-pointer hover:bg-indigo-700 ${!canMutate || uploadingFile ? 'opacity-50 pointer-events-none' : ''}`}
          >
            {uploadingFile ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
            {uploadingFile ? `جاري الرفع (${fileUploadProgress}%)...` : 'رفع ملف PDF للدورة'}
            <UnifiedFileInput
              policy={UPLOAD_POLICIES.courseDocument}
              disabled={!canMutate || uploadingFile}
              className="hidden"
              onError={setError}
              hideInlineError
              onFile={async ({ file }) => {
                setError('');
                setFileUploadProgress(0);
                setUploadingFile(true);
                try {
                  const uploaded = await uploadMediaFile({
                    file,
                    kind: 'course_document',
                    code: `CRS-${courseId}`,
                    getCsrfToken,
                    onProgress: setFileUploadProgress,
                  });
                  const mb = (file.size / (1024 * 1024)).toFixed(2);
                  setCourseFiles((prev) => [
                    ...prev,
                    {
                      id: `file-${Date.now()}`,
                      title: newFileTitle.trim() || file.name,
                      size: `${mb} ميجابايت`,
                      assetId: uploaded.assetId,
                      access: newFileAccess,
                    },
                  ]);
                  setNewFileTitle('');
                  setNotice(`تم رفع الملف (${file.name}) وإضافته لقائمة ملفات الدورة. احفظ التغييرات لتثبيته.`);
                } catch (cause: unknown) {
                  setError(cause instanceof Error ? cause.message : 'تعذر رفع ملف الدورة.');
                } finally {
                  setUploadingFile(false);
                }
              }}
            />
          </label>
        </div>

        {/* Files List */}
        <div className="space-y-2 pt-2">
          {courseFiles.length === 0 ? (
            <div className="p-8 text-center text-xs font-bold text-gray-400 border border-gray-100 rounded-2xl bg-white">
              لم تتم إضافة ملفات بعد. يمكنك إضافة المذكرات والحقائب أعلاه.
            </div>
          ) : (
            courseFiles.map((file, idx) => (
              <div
                key={file.id}
                className="flex items-center justify-between p-3.5 rounded-xl border border-gray-200 bg-white shadow-xs"
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-gray-400 w-5 text-center">{idx + 1}</span>
                  <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                    <FileText size={18} />
                  </div>
                  <div>
                    <p className="text-sm font-black text-gray-900">{file.title}</p>
                    <p className="text-xs text-gray-500">
                      {file.size} • {file.access === 'free_preview' ? 'مفتوح للجميع' : 'ضمن شراء الدورة'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCourseFiles((prev) => prev.filter((f) => f.id !== file.id))}
                  className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                  title="حذف الملف"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={!canMutate || mutating}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50 cursor-pointer"
        >
          {mutating ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
          حفظ الملفات
        </button>
      </div>
    </form>
  );
}
