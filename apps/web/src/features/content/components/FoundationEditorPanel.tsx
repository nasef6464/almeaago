import { ArrowRight, Eye, EyeOff, FileText, Link2, Loader2, Lock, Save, Target, Trash2, Video } from 'lucide-react';
import type { FoundationTopicStatus } from '../api/content-types';

import { useFoundationEditor, type FoundationEditorPanelProps } from './useFoundationEditor';

export function FoundationEditorPanel(props: FoundationEditorPanelProps) {
  const { onCancel } = props;
  const {
    editing, topic, taxonomy, taxonomyReady,
    placements, topicOptions, lessonOptions, libraryOptions,
    assessmentOptions, practicePlacements, topicHasMore, lessonHasMore,
    libraryHasMore, assessmentHasMore, topicSearch, setTopicSearch,
    lessonSearch, setLessonSearch, librarySearch, setLibrarySearch,
    assessmentSearch, setAssessmentSearch, selectedLessonId, setSelectedLessonId,
    selectedLibraryId, setSelectedLibraryId, selectedAssessmentId, setSelectedAssessmentId,
    showStudentPreview, setShowStudentPreview, previewTab, setPreviewTab,
    loading, saving, error, errorRef,
    pathId, setPathId, subjectId, setSubjectId,
    parentTopicId, setParentTopicId, code, setCode,
    title, setTitle, description, setDescription,
    sortOrder, setSortOrder, status, setStatus,
    isVisible, setIsVisible, isLocked, setIsLocked,
    skillIds, setSkillIds, subjects, skills,
    selectedParentOutsidePage, submit, linkAssessment, unlinkAssessment,
    linkLesson, unlinkLesson, linkLibrary, unlinkLibrary,
    lessonName, libraryName,
  } = useFoundationEditor(props);
  if (loading) return <main className="min-h-[calc(100vh-5rem)] bg-gray-50 p-10 text-center font-black text-gray-500">جاري تحميل التأسيس...</main>;

  return (
    <main className="min-h-[calc(100vh-5rem)] bg-gray-50 px-3 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <form onSubmit={submit} className="space-y-5">
          <section className="flex flex-col gap-4 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 lg:flex-row lg:items-center lg:justify-between">
            <div><div className="text-xs font-black text-indigo-600">Foundation Manager</div><h1 className="mt-1 text-2xl font-black text-gray-900">{editing ? 'تعديل موضوع التأسيس' : 'إضافة موضوع تأسيس'}</h1><p className="mt-2 text-sm font-medium text-gray-500">التأسيس هيكل مستقل عن الدورات؛ الروابط إلى الدروس والمكتبة تحفظ كعلاقات فقط.</p></div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="foundation-student-preview-btn"
                onClick={() => setShowStudentPreview((current) => !current)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-black text-indigo-800"
              >
                {showStudentPreview ? <EyeOff size={18} /> : <Eye size={18} />}
                {showStudentPreview ? 'إخفاء معاينة الطالب' : 'معاينة كما يراه الطالب'}
              </button>
              <button type="button" onClick={onCancel} className="inline-flex items-center justify-center gap-2 rounded-xl border border-gray-200 px-4 py-2.5 text-sm font-black text-gray-700"><ArrowRight size={18} />رجوع</button>
            </div>
          </section>

          {error ? <div ref={errorRef} role="alert" tabIndex={-1} aria-live="assertive" className="rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800 focus:outline-none">{error}</div> : null}

          <section className="grid gap-5 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6 md:grid-cols-2">
            <label className="space-y-2"><span className="text-sm font-black text-gray-700">المسار *</span><select value={pathId} onChange={(event) => { setPathId(event.target.value); setSubjectId(''); setParentTopicId(''); setSkillIds([]); }} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold"><option value="">اختر المسار</option>{taxonomy.paths.map((path) => <option key={path.id} value={path.id}>{path.name}</option>)}</select></label>
            <label className="space-y-2"><span className="text-sm font-black text-gray-700">المادة *</span><select disabled={!pathId} value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setParentTopicId(''); setSkillIds([]); }} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold disabled:bg-gray-50"><option value="">اختر المادة</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
            <label className="space-y-2"><span className="text-sm font-black text-gray-700">الكود الثابت *</span><input disabled={editing} value={code} maxLength={80} onChange={(event) => setCode(event.target.value.toUpperCase())} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-black uppercase disabled:bg-gray-50" /></label>
            <div className="space-y-2">
              <span className="text-sm font-black text-gray-700">الموضوع الأب</span>
              <input
                value={topicSearch}
                onChange={(event) => setTopicSearch(event.target.value)}
                placeholder="ابحث عن موضوع أب..."
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"
              />
              <select value={parentTopicId} onChange={(event) => setParentTopicId(event.target.value)} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold">
                <option value="">بدون أب</option>
                {selectedParentOutsidePage ? <option value={selectedParentOutsidePage.id}>{selectedParentOutsidePage.title}</option> : null}
                {topicOptions.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
              {topicHasMore ? <p className="text-xs font-bold text-amber-700">هناك نتائج أخرى؛ ضيّق البحث للوصول إليها بدون تحميل القائمة كاملة.</p> : null}
            </div>
            <label className="space-y-2 md:col-span-2"><span className="text-sm font-black text-gray-700">العنوان *</span><input value={title} maxLength={240} onChange={(event) => setTitle(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold" /></label>
            <label className="space-y-2"><span className="text-sm font-black text-gray-700">الترتيب</span><input type="number" min={0} value={sortOrder} onChange={(event) => setSortOrder(Number(event.target.value))} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-bold" /></label>
            <label className="space-y-2"><span className="text-sm font-black text-gray-700">الحالة</span><select value={status} onChange={(event) => setStatus(event.target.value as FoundationTopicStatus)} className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm font-bold"><option value="active">نشط</option><option value="inactive">غير نشط</option><option value="archived">مؤرشف</option></select></label>
            <label className="space-y-2 md:col-span-2"><span className="text-sm font-black text-gray-700">الوصف</span><textarea rows={5} maxLength={12000} value={description} onChange={(event) => setDescription(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium leading-7" /></label>
          </section>

          <section className="rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6"><h2 className="font-black text-gray-900">المهارات *</h2><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{!subjectId ? <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 sm:col-span-2 lg:col-span-3">اختر المادة أولًا لعرض المهارات المتاحة.</p> : skills.length === 0 ? <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800 sm:col-span-2 lg:col-span-3">لا توجد مهارات مسجلة لهذه المادة؛ اختر مادة أخرى أو أضف مهارة أولًا.</p> : null}{skills.map((skill) => { const checked = skillIds.includes(skill.id); return <label key={skill.id} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${checked ? 'border-indigo-300 bg-indigo-50' : 'border-gray-200'}`}><input type="checkbox" checked={checked} onChange={() => setSkillIds((current) => checked ? current.filter((id) => id !== skill.id) : [...current, skill.id])} className="mt-1" /><span className="font-bold text-gray-800">{skill.name}</span></label>; })}</div></section>

          <section className="grid gap-3 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:grid-cols-2 sm:p-6">
            <label className="flex items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm font-black text-gray-700"><input type="checkbox" checked={isVisible} onChange={(event) => setIsVisible(event.target.checked)} />ظاهر للمتعلم</label>
            <label className="flex items-center gap-3 rounded-xl border border-gray-200 p-3 text-sm font-black text-gray-700"><input type="checkbox" checked={isLocked} onChange={(event) => setIsLocked(event.target.checked)} />مغلق حسب الوصول</label>
          </section>

          <div className="flex justify-end"><button type="submit" disabled={saving || !taxonomyReady} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white disabled:opacity-50">{saving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}{saving ? 'جارٍ الحفظ...' : 'حفظ الموضوع'}</button></div>
        </form>

        {editing && topic ? (
          <section className="space-y-4 rounded-3xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
            <div><h2 className="text-lg font-black text-gray-900">روابط التأسيس</h2><p className="mt-1 text-sm font-medium text-gray-500">Revision {topic.revision} · الروابط متاحة فقط والموضوع نشط.</p></div>
            <div className="rounded-xl bg-slate-50 p-3 text-xs font-bold leading-6 text-slate-600">
              خيارات الربط تُبحث خادميًا داخل نفس المسار والمادة وبحد أقصى 50 نتيجة لكل قائمة، بدل تحميل كل المحتوى.
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="space-y-3 rounded-2xl border border-gray-100 p-4">
                <h3 className="font-black text-gray-800">الدروس</h3>
                <input
                  value={lessonSearch}
                  onChange={(event) => setLessonSearch(event.target.value)}
                  placeholder="ابحث عن درس..."
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"
                />
                {lessonHasMore ? <p className="text-xs font-bold text-amber-700">هناك دروس أخرى؛ استخدم البحث لتضييق النتائج.</p> : null}
                {placements.lessons.map((placement) => <div key={placement.lessonId} className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 p-3"><div><div className="font-black text-gray-800">{lessonName(placement.lessonId)}</div><div className="text-xs font-bold text-gray-500">ترتيب {placement.sortOrder}</div></div><button type="button" aria-label={`إزالة الدرس: ${lessonName(placement.lessonId)}`} disabled={saving || topic.status !== 'active'} onClick={() => void unlinkLesson(placement.lessonId)} className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 disabled:opacity-50"><Trash2 size={15} /></button></div>)}
                <div className="flex gap-2"><select aria-label="اختر درسًا للربط" disabled={topic.status !== 'active'} value={selectedLessonId} onChange={(event) => setSelectedLessonId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"><option value="">اختر درسًا...</option>{lessonOptions.filter((lesson) => !placements.lessons.some((placement) => placement.lessonId === lesson.id)).map((lesson) => <option key={lesson.id} value={lesson.id}>{lesson.title}</option>)}</select><button type="button" aria-label="ربط الدرس" disabled={saving || topic.status !== 'active' || !selectedLessonId} onClick={() => void linkLesson()} className="rounded-xl bg-blue-600 px-3 py-2 text-white disabled:opacity-50"><Link2 size={17} /></button></div>
              </div>

              <div className="space-y-3 rounded-2xl border border-gray-100 p-4">
                <h3 className="font-black text-gray-800">التدريب القصير</h3>
                <input
                  value={assessmentSearch}
                  onChange={(event) => setAssessmentSearch(event.target.value)}
                  placeholder="ابحث عن اختبار معتمد..."
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"
                />
                {assessmentHasMore ? <p className="text-xs font-bold text-amber-700">هناك اختبارات أخرى؛ استخدم البحث لتضييق النتائج.</p> : null}
                {practicePlacements.map((placement) => <div key={placement.placementId} className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 p-3"><div><div className="font-black text-gray-800">{placement.title}</div><div className="text-xs font-bold text-gray-500">ترتيب {placement.sortOrder}{(!placement.isVisible || !placement.isPublished || !placement.assessmentVisible || placement.workflowStatus !== 'approved') ? ' · غير ظاهر للمتعلم' : ''}</div></div><button type="button" aria-label={`إزالة التدريب: ${placement.title}`} disabled={saving || topic.status !== 'active' || !placement.isVisible} onClick={() => void unlinkAssessment(placement)} className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 disabled:opacity-50"><Trash2 size={15} /></button></div>)}
                <div className="flex gap-2"><select aria-label="اختر تدريبًا للربط" disabled={topic.status !== 'active'} value={selectedAssessmentId} onChange={(event) => setSelectedAssessmentId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"><option value="">اختر تدريبًا...</option>{assessmentOptions.filter((item) => !practicePlacements.some((placement) => placement.assessmentId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><button type="button" aria-label="ربط التدريب" disabled={saving || topic.status !== 'active' || !selectedAssessmentId} onClick={() => void linkAssessment()} className="rounded-xl bg-blue-600 px-3 py-2 text-white disabled:opacity-50"><Link2 size={17} /></button></div>
              </div>

              <div className="space-y-3 rounded-2xl border border-gray-100 p-4">
                <h3 className="font-black text-gray-800">المكتبة</h3>
                <input
                  value={librarySearch}
                  onChange={(event) => setLibrarySearch(event.target.value)}
                  placeholder="ابحث في المكتبة..."
                  className="w-full rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"
                />
                {libraryHasMore ? <p className="text-xs font-bold text-amber-700">هناك عناصر أخرى؛ استخدم البحث لتضييق النتائج.</p> : null}
                {placements.libraryItems.map((placement) => <div key={placement.libraryItemId} className="flex items-center justify-between gap-3 rounded-xl bg-gray-50 p-3"><div><div className="font-black text-gray-800">{libraryName(placement.libraryItemId)}</div><div className="text-xs font-bold text-gray-500">ترتيب {placement.sortOrder}</div></div><button type="button" aria-label={`إزالة المكتبة: ${libraryName(placement.libraryItemId)}`} disabled={saving || topic.status !== 'active'} onClick={() => void unlinkLibrary(placement.libraryItemId)} className="rounded-lg border border-rose-200 bg-rose-50 p-2 text-rose-700 disabled:opacity-50"><Trash2 size={15} /></button></div>)}
                <div className="flex gap-2"><select aria-label="اختر عنصر مكتبة للربط" disabled={topic.status !== 'active'} value={selectedLibraryId} onChange={(event) => setSelectedLibraryId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-sm font-bold"><option value="">اختر عنصرًا...</option>{libraryOptions.filter((item) => !placements.libraryItems.some((placement) => placement.libraryItemId === item.id)).map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select><button type="button" aria-label="ربط عنصر المكتبة" disabled={saving || topic.status !== 'active' || !selectedLibraryId} onClick={() => void linkLibrary()} className="rounded-xl bg-blue-600 px-3 py-2 text-white disabled:opacity-50"><Link2 size={17} /></button></div>
              </div>
            </div>
          </section>
        ) : null}

        {showStudentPreview ? (
          <section data-testid="foundation-student-preview" dir="rtl" className="overflow-hidden rounded-3xl border border-indigo-200 bg-white shadow-sm">
            <header className="flex flex-wrap items-center justify-between gap-3 bg-gradient-to-l from-indigo-900 to-[#2e2b70] p-5 text-white">
              <div>
                <div className="text-xs font-bold text-indigo-200">معاينة الطالب · التأسيس</div>
                <h2 className="mt-1 text-xl font-black">{title.trim() || 'موضوع تأسيس بدون عنوان'}</h2>
                {description.trim() ? <p className="mt-1 text-sm text-indigo-100">{description.trim()}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-black">
                <span className={`rounded-full px-3 py-1 ${isVisible && status === 'active' ? 'bg-emerald-500/20 text-emerald-100' : 'bg-amber-500/20 text-amber-100'}`}>
                  {status !== 'active' ? 'غير نشط/مؤرشف' : isVisible ? 'ظاهر للمتعلم' : 'مخفي عن المتعلم'}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1">
                  {isLocked ? <><Lock size={13} />مغلق حسب الوصول (ضمن الباقة)</> : 'متاح مجانًا'}
                </span>
              </div>
            </header>
            <div className="space-y-4 p-5">
              {(() => {
                const visiblePractices = practicePlacements.filter(
                  (p) => p.isVisible && p.isPublished && p.assessmentVisible && p.workflowStatus === 'approved',
                );
                return (
                  <>
                    {(!placements.lessons.length || !visiblePractices.length || !placements.libraryItems.length) ? (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-900">
                        تنبيه الجاهزية:
                        {!placements.lessons.length ? ' لا توجد دروس مرتبطة بعد.' : ''}
                        {!visiblePractices.length ? ' لا توجد تدريبات قصيرة مرتبطة بعد.' : ''}
                        {!placements.libraryItems.length ? ' لا توجد ملفات مكتبة مرتبطة بعد.' : ''}
                      </div>
                    ) : null}
                    <nav className="flex gap-2 border-b border-gray-200 pb-2">
                      <button type="button" onClick={() => setPreviewTab('lessons')} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black ${previewTab === 'lessons' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}><Video size={14} />الشروحات ({placements.lessons.length})</button>
                      <button type="button" onClick={() => setPreviewTab('quizzes')} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black ${previewTab === 'quizzes' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}><Target size={14} />التدريبات القصيرة ({visiblePractices.length})</button>
                      <button type="button" onClick={() => setPreviewTab('support')} className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black ${previewTab === 'support' ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-700'}`}><FileText size={14} />ملف الدعم ({placements.libraryItems.length})</button>
                    </nav>
                    {previewTab === 'lessons' ? (
                      placements.lessons.length ? (
                        <div className="space-y-2">{placements.lessons.map((p) => <div key={p.lessonId} className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm font-bold text-gray-900">{lessonName(p.lessonId)}</div>)}</div>
                      ) : <p className="py-4 text-center text-sm font-bold text-gray-500">لا توجد شروحات لهذا الجزء بعد.</p>
                    ) : previewTab === 'quizzes' ? (
                      visiblePractices.length ? (
                        <div className="space-y-2">{visiblePractices.map((p) => <div key={p.placementId} className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm font-bold text-gray-900">{p.title}</div>)}</div>
                      ) : <p className="py-4 text-center text-sm font-bold text-gray-500">لا توجد تدريبات قصيرة لهذا الجزء بعد.</p>
                    ) : (
                      placements.libraryItems.length ? (
                        <div className="space-y-2">{placements.libraryItems.map((p) => <div key={p.libraryItemId} className="rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm font-bold text-gray-900">{libraryName(p.libraryItemId)}</div>)}</div>
                      ) : <p className="py-4 text-center text-sm font-bold text-gray-500">لا يوجد ملف دعم لهذا الجزء بعد.</p>
                    )}
                  </>
                );
              })()}
            </div>
          </section>
        ) : null}
      </div>
    </main>
  );
}
