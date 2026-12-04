import React, { useEffect, useState } from 'react';
import { Brain, CheckCircle2, FileText, Loader2, Target, Video } from 'lucide-react';
import { Link } from 'react-router-dom';
import { learningClient, type SkillProgress } from '../../api/learning-client';
import { SmartPathGoalParticipation } from '../../components/SmartPathGoalParticipation';
import { useAuth } from '../../../auth/state/AuthProvider';
import { contentClient } from '../../../content/api/content-client';
import type { TaxonomyCore } from '../../../content/api/content-types';


type ScopedProgress =
  | { key: string; status: 'loaded'; items: SkillProgress[] }
  | { key: string; status: 'failed' };

export const SmartPathTab: React.FC = () => {
  const { user, getCsrfToken } = useAuth();
  const [taxonomy, setTaxonomy] = useState<TaxonomyCore>({ paths: [], subjects: [] });
  const [taxonomyStatus, setTaxonomyStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const [taxonomyRetry, setTaxonomyRetry] = useState(0);
  const [selectedPathId, setSelectedPathId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [progress, setProgress] = useState<ScopedProgress | null>(null);
  const [progressRetry, setProgressRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    contentClient.taxonomyCore(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setTaxonomy(result);
      setSelectedPathId(current => current || result.paths[0]?.id || '');
      setTaxonomyStatus('loaded');
    }).catch(() => {
      if (!controller.signal.aborted) setTaxonomyStatus('failed');
    });
    return () => controller.abort();
  }, [taxonomyRetry]);

  const subjects = taxonomy.subjects.filter(subject => subject.pathId === selectedPathId);
  const progressKey = user?.id && selectedPathId
    ? JSON.stringify([user.id, selectedPathId, selectedSubjectId, progressRetry])
    : '';
  const currentProgress = progress?.key === progressKey ? progress : null;
  useEffect(() => {
    if (!progressKey) return;
    const controller = new AbortController();
    learningClient.progress(selectedPathId, selectedSubjectId, 1, 50, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      // Go serializes an empty progress slice as null.
      const items = result.items === null ? [] : result.items;
      if (!Array.isArray(items) || items.some(item =>
        item.pathId !== selectedPathId || (selectedSubjectId && item.subjectId !== selectedSubjectId))) {
        setProgress({ key: progressKey, status: 'failed' });
        return;
      }
      setProgress({ key: progressKey, status: 'loaded', items });
    }).catch(() => {
      if (!controller.signal.aborted) setProgress({ key: progressKey, status: 'failed' });
    });
    return () => controller.abort();
  }, [progressKey, selectedPathId, selectedSubjectId]);

  const skills = currentProgress?.status === 'loaded' ? currentProgress.items : [];
  const weakSkills = skills.filter(skill => Math.round(skill.mastery) < 60);
  const masteredSkills = skills.filter(skill => Math.round(skill.mastery) >= 60);
  const progressLoading = progressKey && !currentProgress;

  return (
    <div className="space-y-6 animate-fade-in pb-16 w-full min-w-0" dir="rtl">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between bg-white dark:bg-slate-900 p-5 rounded-3xl border border-gray-100 dark:border-slate-800 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-black">
            <Brain size={24} />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-black text-gray-900 dark:text-white">المسار الذكي التكيفي</h2>
            <p className="text-xs sm:text-sm font-bold text-gray-500 dark:text-slate-400 mt-0.5">
              ترتيب ذكي للمهارات يركز على نقاط الضعف ويوجهك فوراً لدروس التأسيس والتدريب.
            </p>
          </div>
        </div>

        {/* Dropdown Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="اختيار المسار"
            value={selectedPathId}
            onChange={(e) => {
              setSelectedPathId(e.target.value);
              setSelectedSubjectId('');
              setProgress(null);
            }}
            className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-bold text-gray-700 dark:text-slate-200"
          >
            <option value="">اختر المسار</option>
            {taxonomy.paths.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            aria-label="اختيار المادة"
            value={selectedSubjectId}
            disabled={!selectedPathId}
            onChange={(e) => {
              setSelectedSubjectId(e.target.value);
              setProgress(null);
            }}
            className="rounded-xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs sm:text-sm font-bold text-gray-700 dark:text-slate-200"
          >
            <option value="">كل المواد</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {user?.id && <SmartPathGoalParticipation key={user.id} pathId={selectedPathId} learnerId={user.id} getCsrfToken={getCsrfToken} />}

      {(taxonomyStatus === 'loading' || progressLoading) && (
        <div role="status" className="flex items-center justify-center gap-2 rounded-3xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 font-bold text-gray-600 dark:text-slate-300">
          <Loader2 size={20} className="animate-spin text-emerald-600" aria-hidden="true" />
          {taxonomyStatus === 'loading' ? 'جارٍ تحميل المسارات…' : 'جارٍ تحميل تقدم المهارات…'}
        </div>
      )}
      {taxonomyStatus === 'failed' && (
        <div role="alert" className="rounded-2xl border border-slate-200 p-4 text-sm font-bold dark:border-slate-700">
          <p>تعذر تحميل المسارات.</p>
          <button type="button" className="mt-2 text-indigo-700 underline dark:text-indigo-300" onClick={() => {
            setTaxonomyStatus('loading');
            setTaxonomyRetry(value => value + 1);
          }}>إعادة تحميل المسارات</button>
        </div>
      )}
      {taxonomyStatus === 'loaded' && !selectedPathId && (
        <p role="status" className="rounded-2xl border border-slate-200 p-4 text-sm font-bold dark:border-slate-700">
          {taxonomy.paths.length ? 'اختر مسارًا لعرض تقدم المهارات.' : 'لا توجد مسارات متاحة حاليًا.'}
        </p>
      )}
      {currentProgress?.status === 'failed' && (
        <div role="alert" className="rounded-2xl border border-slate-200 p-4 text-sm font-bold dark:border-slate-700">
          <p>تعذر تحميل تقدم المهارات لهذا النطاق.</p>
          <button type="button" className="mt-2 text-indigo-700 underline dark:text-indigo-300" onClick={() => setProgressRetry(value => value + 1)}>
            إعادة تحميل تقدم المهارات
          </button>
        </div>
      )}
      {currentProgress?.status === 'loaded' && skills.length === 0 && (
        <p role="status" className="rounded-2xl border border-slate-200 p-4 text-sm font-bold dark:border-slate-700">
          لا توجد أدلة قياس للمهارات في هذا النطاق.
        </p>
      )}
      {skills.length > 0 && (
        <div className="space-y-6">
          {/* Weak Skills Section - Top Priority */}
          {weakSkills.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-rose-700 dark:text-rose-400 font-black text-sm sm:text-base">
                <Target size={18} />
                <span>مهارات تحتاج تركيزاً عاجلاً (المهارات الأقل إتقاناً)</span>
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                {weakSkills.map((sk) => {
                  const sId = sk.skillId;
                  const linkPath = sk.pathId || selectedPathId;
                  const linkSubject = sk.subjectId || selectedSubjectId;
                  const baseLink = `/category/${encodeURIComponent(linkPath)}?subject=${encodeURIComponent(linkSubject)}&tab=skills&topic=${encodeURIComponent(sk.topicId || '')}`;
                  const foundationUrl = sk.topicId ? `${baseLink}&content=lessons` : '';
                  const quizUrl = sk.topicId ? `${baseLink}&content=quizzes` : '';

                  return (
                    <article
                      key={sId}
                      className="flex flex-col justify-between rounded-2xl border border-rose-200/80 dark:border-rose-900/60 bg-gradient-to-br from-rose-50/50 via-white to-white dark:from-rose-950/20 dark:via-slate-900 dark:to-slate-900 p-4 sm:p-5 shadow-xs transition hover:border-rose-300"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-[11px] font-bold text-gray-400 dark:text-slate-500">تأسيس وتدريب</span>
                          <span className="rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 px-2.5 py-0.5 text-xs font-black">
                            {Math.round(sk.mastery)}% إتقان
                          </span>
                        </div>

                        <h4 className="text-base font-black text-gray-900 dark:text-white leading-snug">{sk.skillTitle || sk.topicTitle || 'مهارة دراسية'}</h4>

                        <div className="mt-2.5 w-full bg-gray-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                          <div
                            className="bg-rose-500 h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.round(sk.mastery)}%` }}
                          />
                        </div>
                      </div>

                      {/* Direct Links: Foundation Video & Practice Test */}
                      <div className="mt-4 pt-3 border-t border-rose-100 dark:border-slate-800 grid grid-cols-2 gap-2">
                        {foundationUrl ? (
                        <Link
                          to={foundationUrl}
                          className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 py-2 px-2.5 text-xs font-black transition text-center"
                        >
                          <Video size={14} className="shrink-0" />
                          <span>شرح التأسيس</span>
                        </Link>
                        ) : (
                          <span className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 py-2 px-2.5 text-xs font-black text-center" title="لم يُرتبط موضوع تأسيس بهذه المهارة بعد">
                            <Video size={14} className="shrink-0" />
                            <span>شرح التأسيس</span>
                          </span>
                        )}

                        {quizUrl ? (
                        <Link
                          to={quizUrl}
                          className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 hover:bg-amber-100 text-amber-700 dark:text-amber-300 py-2 px-2.5 text-xs font-black transition text-center"
                        >
                          <FileText size={14} className="shrink-0" />
                          <span>تدريب المهارة</span>
                        </Link>
                        ) : (
                          <span className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 py-2 px-2.5 text-xs font-black text-center" title="لم يُرتبط تدريب بهذه المهارة بعد">
                            <FileText size={14} className="shrink-0" />
                            <span>تدريب المهارة</span>
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Mastered Skills Section */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-black text-sm sm:text-base">
              <CheckCircle2 size={18} />
              <span>مهاراتك المتقنة والمثبتة</span>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              {masteredSkills.map((sk) => {
                const sId = sk.skillId;
                return (
                <article
                  key={sId}
                  className="flex flex-col justify-between rounded-2xl border border-gray-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] font-bold text-gray-400 dark:text-slate-500">تأسيس وتدريب</span>
                      <span className="rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 text-xs font-black">
                        {Math.round(sk.mastery)}% متقن
                      </span>
                    </div>

                    <h4 className="text-base font-black text-gray-900 dark:text-white leading-snug">{sk.skillTitle || sk.topicTitle || 'مهارة دراسية'}</h4>

                    <div className="mt-2.5 w-full bg-gray-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                        style={{ width: `${Math.round(sk.mastery)}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-gray-100 dark:border-slate-800 flex items-center justify-between text-xs font-bold text-gray-500 dark:text-slate-400">
                    <span>عدد الأدلة: {sk.evidenceCount} محاولة</span>
                    <Link
                      to={sk.topicId ? `/learning?path=${encodeURIComponent(sk.pathId || selectedPathId)}&subject=${encodeURIComponent(sk.subjectId || selectedSubjectId)}&tab=questions&topic=${encodeURIComponent(sk.topicId)}` : '/dashboard?tab=assessments'}
                      className="text-indigo-600 dark:text-indigo-400 hover:underline font-black"
                    >
                      تثبيت باختبار ←
                    </Link>
                  </div>
                </article>
                );
              })}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
