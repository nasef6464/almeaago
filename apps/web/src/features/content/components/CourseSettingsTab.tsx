import { UnifiedFileInput } from '../../../shared/components/UnifiedFileInput';
import { UPLOAD_POLICIES } from '../../../shared/upload/unifiedUpload';
import { Loader2, Save, Upload } from 'lucide-react';
import { useState, type Dispatch, type FormEvent, type SetStateAction } from 'react';

import type { CourseLevel, TaxonomyFull } from '../api/content-types';
import { uploadMediaFile } from '../api/media-upload-client';

const LEVEL_OPTIONS: Array<{ value: CourseLevel; label: string }> = [
  { value: 'beginner', label: 'مبتدئ' },
  { value: 'intermediate', label: 'متوسط' },
  { value: 'advanced', label: 'متقدم' },
];

type Props = {
  courseId: string;
  canMutate: boolean;
  mutating: boolean;
  lockScope: boolean;
  getCsrfToken: () => Promise<string>;
  taxonomy: TaxonomyFull;
  subjects: Array<{ id: string; name: string }>;
  skills: Array<{ id: string; name: string }>;
  title: string;
  setTitle: (value: string) => void;
  pathId: string;
  setPathId: (value: string) => void;
  subjectId: string;
  setSubjectId: (value: string) => void;
  instructorName: string;
  setInstructorName: (value: string) => void;
  level: CourseLevel;
  setLevel: (value: CourseLevel) => void;
  durationMinutes: number;
  setDurationMinutes: (value: number) => void;
  description: string;
  setDescription: (value: string) => void;
  thumbnailAssetId: string;
  setThumbnailAssetId: (value: string) => void;
  skillIds: string[];
  setSkillIds: Dispatch<SetStateAction<string[]>>;
  isVisible: boolean;
  setIsVisible: (value: boolean) => void;
  dripContentEnabled: boolean;
  setDripContentEnabled: (value: boolean) => void;
  certificateEnabled: boolean;
  setCertificateEnabled: (value: boolean) => void;
  setError: (value: string) => void;
  setNotice: (value: string) => void;
  onSaveSettings: (event: FormEvent) => void;
};

/**
 * Course metadata, R2 thumbnail upload, skills mapping, and visibility settings tab.
 */
export function CourseSettingsTab({
  courseId,
  canMutate,
  mutating,
  lockScope,
  getCsrfToken,
  taxonomy,
  subjects,
  skills,
  title,
  setTitle,
  pathId,
  setPathId,
  subjectId,
  setSubjectId,
  instructorName,
  setInstructorName,
  level,
  setLevel,
  durationMinutes,
  setDurationMinutes,
  description,
  setDescription,
  thumbnailAssetId,
  setThumbnailAssetId,
  skillIds,
  setSkillIds,
  isVisible,
  setIsVisible,
  dripContentEnabled,
  setDripContentEnabled,
  certificateEnabled,
  setCertificateEnabled,
  setError,
  setNotice,
  onSaveSettings,
}: Props) {
  const [uploadingThumbnail, setUploadingThumbnail] = useState(false);

  return (
    <form id="course-settings-form" onSubmit={onSaveSettings} className="space-y-5 bg-gray-50 p-4 sm:p-6">
      <section className="grid gap-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 md:grid-cols-2">
        <label className="space-y-2 md:col-span-2">
          <span className="text-sm font-black text-gray-700">اسم الدورة *</span>
          <input
            disabled={!canMutate}
            value={title}
            maxLength={240}
            onChange={(event) => setTitle(event.target.value)}
            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
          />
        </label>

        <label className="space-y-2">
          <span className="text-sm font-black text-gray-700">المسار *</span>
          <select
            disabled={!canMutate || lockScope}
            value={pathId}
            onChange={(event) => {
              setPathId(event.target.value);
              setSubjectId('');
              setSkillIds([]);
            }}
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
          >
            <option value="">اختر المسار</option>
            {taxonomy.paths.map((path) => (
              <option key={path.id} value={path.id}>
                {path.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-2">
          <span className="text-sm font-black text-gray-700">المادة *</span>
          <select
            disabled={!canMutate || lockScope || !pathId}
            value={subjectId}
            onChange={(event) => {
              setSubjectId(event.target.value);
              setSkillIds([]);
            }}
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
          >
            <option value="">اختر المادة</option>
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                {subject.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-2">
          <span className="text-sm font-black text-gray-700">اسم المدرب</span>
          <input
            disabled={!canMutate}
            value={instructorName}
            maxLength={160}
            onChange={(event) => setInstructorName(event.target.value)}
            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
          />
        </label>

        <label className="space-y-2">
          <span className="text-sm font-black text-gray-700">المستوى</span>
          <select
            disabled={!canMutate}
            value={level}
            onChange={(event) => setLevel(event.target.value as CourseLevel)}
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
          >
            {LEVEL_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-2">
          <span className="text-sm font-black text-gray-700">المدة بالدقائق</span>
          <input
            disabled={!canMutate}
            type="number"
            min={0}
            value={durationMinutes}
            onChange={(event) => setDurationMinutes(Number(event.target.value))}
            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"
          />
        </label>

        <label className="space-y-2 md:col-span-2">
          <span className="text-sm font-black text-gray-700">الوصف</span>
          <textarea
            disabled={!canMutate}
            rows={5}
            maxLength={12000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium leading-7 disabled:bg-gray-50"
          />
        </label>

        <div className="md:col-span-2 rounded-2xl border border-dashed border-gray-200 bg-slate-50 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-black text-gray-800">صورة غلاف الدورة (R2 Public Asset)</div>
            <div className="text-[11px] font-medium text-gray-500">
              {thumbnailAssetId ? `معرّف الغلاف المرتبط: ${thumbnailAssetId}` : 'لم يُرفع غلاف بعد (JPG / PNG / WebP).'}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {thumbnailAssetId && canMutate && !uploadingThumbnail ? (
              <button
                type="button"
                onClick={() => {
                  setThumbnailAssetId('');
                  setNotice('تم فك ربط غلاف الدورة. احفظ الإعدادات لتثبيت التغيير.');
                }}
                className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-black text-rose-700 hover:bg-rose-50"
              >
                فك ربط الغلاف
              </button>
            ) : null}
            <label
              className={`inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-black text-white cursor-pointer hover:bg-slate-900 ${!canMutate || uploadingThumbnail ? 'opacity-50 pointer-events-none' : ''}`}
            >
              {uploadingThumbnail ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              {uploadingThumbnail ? 'جاري رفع الغلاف...' : 'رفع صورة غلاف'}
              <UnifiedFileInput
                policy={UPLOAD_POLICIES.courseThumbnail}
                disabled={!canMutate || uploadingThumbnail}
                className="hidden"
                onError={setError}
                hideInlineError
                onFile={async ({ file }) => {
                  setError('');
                  setUploadingThumbnail(true);
                  try {
                    const uploaded = await uploadMediaFile({
                      file,
                      kind: 'course_thumbnail',
                      code: `CRS-${courseId}`,
                      getCsrfToken,
                    });
                    setThumbnailAssetId(uploaded.assetId);
                    setNotice(`تم رفع غلاف الدورة (${file.name}). احفظ الإعدادات لتثبيته.`);
                  } catch (cause: unknown) {
                    setError(cause instanceof Error ? cause.message : 'تعذر رفع غلاف الدورة.');
                  } finally {
                    setUploadingThumbnail(false);
                  }
                }}
              />
            </label>
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="font-black text-gray-900">المهارات</h2>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {skills.map((skill) => {
            const checked = skillIds.includes(skill.id);
            return (
              <label
                key={skill.id}
                className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${checked ? 'border-indigo-300 bg-indigo-50' : 'border-gray-200'}`}
              >
                <input
                  disabled={!canMutate}
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setSkillIds((current) =>
                      checked ? current.filter((id) => id !== skill.id) : [...current, skill.id],
                    )
                  }
                  className="mt-1"
                />
                <span className="font-bold text-gray-800">{skill.name}</span>
              </label>
            );
          })}
        </div>
      </section>

      <section className="grid gap-3 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:grid-cols-3 sm:p-6">
        {[
          { label: 'ظاهر على المنصة', value: isVisible, setValue: setIsVisible },
          { label: 'فتح تدريجي للمحتوى', value: dripContentEnabled, setValue: setDripContentEnabled },
          { label: 'الشهادة مفعلة', value: certificateEnabled, setValue: setCertificateEnabled },
        ].map((item) => (
          <label
            key={item.label}
            className="flex items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm font-black text-gray-700"
          >
            <input
              disabled={!canMutate}
              type="checkbox"
              checked={item.value}
              onChange={(event) => item.setValue(event.target.checked)}
            />
            {item.label}
          </label>
        ))}
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={!canMutate || mutating}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50 cursor-pointer"
        >
          {mutating ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
          حفظ الإعدادات
        </button>
      </div>
    </form>
  );
}
