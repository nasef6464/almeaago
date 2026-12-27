import { Link } from 'react-router-dom';
import type { ResultDetail } from '../../api/attempt-client';
import { skillDiagnosticAccuracy, skillDiagnosticStatus, skillEvidenceText } from '../../resultSkillEvidence';
import { resultFoundationPath } from '../../navigation/resultFoundationPath';
import { resultFoundationResources } from '../../navigation/resultFoundationResources';
import { AssessmentFollowUpSkills } from '../AssessmentFollowUpSkills';
import { AssessmentShareScorecard } from '../AssessmentShareScorecard';

interface AssessmentSkillPlanSectionProps {
  detail: ResultDetail;
  activeContext: string;
  studentName: string;
  fullResult: boolean;
  weakestSkill?: NonNullable<ResultDetail['skillAnalysis']>['items'][number];
  practiceURL: string;
  guardianSummary: string;
  summaryStatus: string;
  onReview: () => void;
  onShareGuardianSummary: (share: boolean) => void;
  onOpenAnalysis: () => void;
}

export function AssessmentSkillPlanSection({
  detail,
  activeContext,
  studentName,
  fullResult,
  weakestSkill,
  practiceURL,
  guardianSummary,
  summaryStatus,
  onReview,
  onShareGuardianSummary,
  onOpenAnalysis,
}: AssessmentSkillPlanSectionProps) {
  const { lesson, practice, support } = resultFoundationResources(weakestSkill);
  const skillReportURL = weakestSkill ? `/reports?${new URLSearchParams({ pathId: weakestSkill.pathId, subjectId: weakestSkill.subjectId, skillId: weakestSkill.skillId })}` : '/reports';
  return (
    <>
      {detail.showResultsReport && detail.skillAnalysis ? (
        <section
          className="rounded-3xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6"
          aria-labelledby="attempt-skills-heading"
        >
          <div className="mb-5">
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-700">
              تحليل الأداء المهاري
            </span>
            <h2 id="attempt-skills-heading" className="mt-3 text-lg font-black text-gray-900">
              أين كنت قويًا؟ وأين تحتاج دعم؟
            </h2>
            <p className="mt-1 text-xs font-bold text-gray-500">مستخرج من إجابات هذه المحاولة، ولا يثبت الإتقان المستمر. نحتاج ثلاث إجابات على الأقل قبل تصنيف أداء المهارة.</p>
          </div>
          {!detail.skillAnalysis.complete ? (
            <p className="rounded-xl bg-amber-50 p-4 text-sm font-bold text-amber-900">
              تفاصيل المهارات لهذه المحاولة غير مكتملة حاليًا.
            </p>
          ) : detail.skillAnalysis.items.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-4 text-sm font-bold text-slate-600">
              لا توجد مهارات مرتبطة بأسئلة هذه المحاولة.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {(
                [
                  ['strong', 'نقاط قوة في هذه المحاولة', 'border-emerald-100 bg-emerald-50/40', 'text-emerald-800', 'bg-emerald-500'],
                  ['weak', 'نقاط تحتاج دعم (أولوية تركيز)', 'border-rose-100 bg-rose-50/40', 'text-rose-800', 'bg-rose-500'],
                  ['average', 'أداء متوسط في هذه المحاولة', 'border-amber-100 bg-amber-50/40', 'text-amber-800', 'bg-amber-500'],
                  ['insufficient', 'مهارات بأدلة غير كافية', 'border-slate-200 bg-slate-50', 'text-slate-700', 'bg-slate-300'],
                ] as const
              ).map(([status, title, panel, tone, bar]) => {
                const skills = detail.skillAnalysis!.items.filter((item) => skillDiagnosticStatus(item) === status);
                if ((status === 'average' || status === 'insufficient') && skills.length === 0) return null;
                return (
                  <div
                    key={status}
                    className={`rounded-2xl border p-4 sm:p-5 ${status === 'average' || status === 'insufficient' ? 'md:col-span-2' : ''} ${panel}`}
                  >
                    <div className={`mb-3 flex items-center justify-between gap-2 text-sm font-black ${tone}`}>
                      <h3>{title}</h3>
                      <span className="rounded-full bg-white px-2.5 py-1 text-xs">{skills.length} مهارات</span>
                    </div>
                    {skills.length === 0 ? (
                      <p className="rounded-xl bg-white p-3 text-xs font-bold text-gray-500">
                        لا توجد مهارات في هذا التصنيف.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {skills.map((skill) => (
                          <div
                            key={`${skill.pathId}:${skill.subjectId}:${skill.skillId}`}
                            className="rounded-xl bg-white p-3 shadow-sm"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-black text-gray-800">{skill.skillName}</span>
                              <span className={`text-sm font-black ${tone}`}>{skillDiagnosticAccuracy(skill) == null ? 'أدلة محدودة' : `${skillDiagnosticAccuracy(skill)}%`}</span>
                            </div>
                            <p className="mt-1 text-xs font-bold text-gray-500">{skill.subjectName}</p>
                            <p className="mt-1 text-xs font-bold text-gray-500">
                              {skillEvidenceText(skill)}
                            </p>
                            {status !== 'insufficient' && <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-100">
                              <div className={`h-full rounded-full ${bar}`} style={{ width: `${skillDiagnosticAccuracy(skill) == null ? 'أدلة محدودة' : `${skillDiagnosticAccuracy(skill)}%`}` }} />
                            </div>}
                            {(status === 'weak' || status === 'average') && skill.foundationTopics?.length ? (
                              <div className="mt-3 space-y-3">
                                {skill.foundationTopics.filter(topic => skill.pathId && skill.subjectId && (topic.hasLesson || topic.hasPractice || topic.hasSupport)).map((topic) => (
                                  <div key={topic.id} className="rounded-lg border border-slate-100 p-2">
                                    <p className="text-xs font-bold text-gray-600">{topic.title}</p>
                                    <div className="mt-2 flex flex-wrap gap-2">
                                      {topic.hasLesson && <Link
                                        to={resultFoundationPath(skill, topic.id, 'lessons')}
                                        className="rounded-lg border border-indigo-100 bg-indigo-50 px-2.5 py-1.5 text-xs font-black text-indigo-700"
                                      >
                                        شرح التأسيس{topic.isLocked ? ' 🔒' : ''}
                                      </Link>}
                                      {topic.hasPractice && <Link
                                        to={resultFoundationPath(skill, topic.id, 'quizzes')}
                                        className="rounded-lg border border-amber-100 bg-amber-50 px-2.5 py-1.5 text-xs font-black text-amber-800"
                                      >
                                        تدريبات الموضوع{topic.isLocked ? ' 🔒' : ''}
                                      </Link>}
                                      {topic.hasSupport && <Link to={resultFoundationPath(skill, topic.id, 'support')} className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1 text-xs font-black text-slate-700">ملف داعم{topic.isLocked ? ' 🔒' : ''}</Link>}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {detail.showResultsReport && weakestSkill ? (
        <section className="rounded-3xl border border-indigo-100 bg-indigo-50/40 p-5 sm:p-6">
          <span className="inline-flex rounded-full bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-700">
            الخطوة التالية الموصى بها
          </span>
          <h2 className="text-lg font-black text-gray-900">خطة تحسين لمهارة: {weakestSkill.skillName}</h2>
          <p className="mt-1 text-xs font-bold leading-relaxed text-gray-500">
            {lesson
              ? 'ابدأ بشرح قصير لهذه المهارة ثم انتقل للتدريب.'
              : practice
              ? 'ابدأ بتدريب قصير الآن ثم أعد القياس بعده.'
              : 'ابدأ بخطوة صغيرة على المهارة الأضعف ثم أعد الاختبار لاحقًا.'}
          </p>
          <div className="mt-5 rounded-3xl border border-slate-100 bg-slate-50/80 p-4 sm:p-5">
            <h3 className="mb-3 text-sm font-black text-gray-900">مسار ما بعد الاختبار</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
              <button
                type="button"
                disabled={!detail.allowQuestionReview || !detail.questions?.length}
                onClick={onReview}
                className="min-h-[104px] rounded-2xl border border-emerald-100 bg-white p-3 text-start text-emerald-800 disabled:opacity-50"
              >
                <span className="text-xs font-black">مراجعة الحلول</span>
                <span className="mt-3 block text-sm font-black text-gray-900">راجع موضع الخطأ</span>
                <span className="mt-1 block text-xs font-bold">
                  {detail.allowQuestionReview && detail.questions?.length
                    ? `${detail.questions.length} سؤال متاح للمراجعة.`
                    : 'تفاصيل الحلول غير متاحة لهذه المحاولة.'}
                </span>
              </button>
              <Link
                to={
                  lesson ? resultFoundationPath(weakestSkill, lesson.id, 'lessons') : skillReportURL
                }
                className="min-h-[104px] rounded-2xl border border-indigo-100 bg-white p-3 text-indigo-800"
              >
                <span className="text-xs font-black">
                  {lesson ? `فتح الشرح${lesson.isLocked ? ' 🔒' : ''}` : 'عرض توصيات المهارة'}
                </span>
                <span className="mt-3 block text-sm font-black text-gray-900">افهم المهارة</span>
                <span className="mt-1 block text-xs font-bold">
                  {lesson ? `ابدأ بشرح ${lesson.title}.` : 'لا يوجد شرح تأسيس مرتبط حاليًا؛ راجع تقرير المهارة.'}
                </span>
              </Link>
              <Link
                to={
                  practice ? resultFoundationPath(weakestSkill, practice.id, 'quizzes') : practiceURL || skillReportURL
                }
                className="min-h-[104px] rounded-2xl border border-amber-100 bg-white p-3 text-amber-800"
              >
                <span className="text-xs font-black">{practice ? `بدء التدريب${practice.isLocked ? ' 🔒' : ''}` : practiceURL ? 'تدريب ذاتي للمهارة' : 'عرض التقرير'}</span>
                <span className="mt-3 block text-sm font-black text-gray-900">تدرب ثم قِس</span>
                <span className="mt-1 block text-xs font-bold">{practice || practiceURL ? 'تدريب قصير على نفس المهارة.' : 'لا يوجد تدريب مرتبط حاليًا.'}</span>
              </Link>
              <Link
                to={skillReportURL}
                className="min-h-[104px] rounded-2xl border border-slate-200 bg-white p-3 text-slate-800"
              >
                <span className="text-xs font-black">فتح التقرير</span>
                <span className="mt-3 block text-sm font-black text-gray-900">تابع الخطة</span>
                <span className="mt-1 block text-xs font-bold">
                  ارجع للتقرير العام لترى هل تحسنت المهارة بعد المحاولة القادمة.
                </span>
              </Link>
              <Link
                to={`/book-session?${new URLSearchParams({
                  skillId: weakestSkill.skillId,
                  skillName: weakestSkill.skillName,
                  ...(weakestSkill.pathId ? { pathId: weakestSkill.pathId } : {}),
                  ...(weakestSkill.subjectId ? { subjectId: weakestSkill.subjectId } : {}),
                  ...(weakestSkill.subjectName ? { subjectName: weakestSkill.subjectName } : {}),
                  ...(weakestSkill.sectionName ? { sectionName: weakestSkill.sectionName } : {}),
                  source: 'quiz-result',
                }).toString()}`}
                className="min-h-[104px] rounded-2xl border border-violet-200 bg-violet-50/70 p-3 text-violet-800 hover:bg-violet-50"
              >
                <span className="text-xs font-black">حجز حصة خاصة</span>
                <span className="mt-3 block text-sm font-black text-gray-900">شرح فردي مباشر</span>
                <span className="mt-1 block text-xs font-bold">
                  احجز حصة مركزة على {weakestSkill.skillName} مع مدرب مختص.
                </span>
              </Link>
            </div>
          </div>
          {(lesson || practice || support) && (
            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
              {lesson && <Link
                to={resultFoundationPath(weakestSkill, lesson.id, 'lessons')}
                className="rounded-2xl border border-indigo-100 bg-indigo-50 p-4 text-indigo-800 hover:bg-indigo-100"
              >
                <span className="text-xs font-black">فتح الدرس{lesson.isLocked ? ' 🔒' : ''}</span>
                <span className="mt-4 block text-sm font-black">ابدأ بالشرح المرتبط</span>
                <span className="mt-2 block text-xs font-bold leading-5">
                  يفتح لك موضوع {lesson.title} مباشرة.
                </span>
              </Link>}
              {practice && <Link
                to={resultFoundationPath(weakestSkill, practice.id, 'quizzes')}
                className="rounded-2xl border border-amber-100 bg-amber-50 p-4 text-amber-800 hover:bg-amber-100"
              >
                <span className="text-xs font-black">بدء التدريب{practice.isLocked ? ' 🔒' : ''}</span>
                <span className="mt-4 block text-sm font-black">حل تدريبًا قصيرًا</span>
                <span className="mt-2 block text-xs font-bold leading-5">تدريب سريع على نفس المهارة.</span>
              </Link>}
              {support && (
                <Link
                  to={resultFoundationPath(weakestSkill, support.id, 'support')}
                  className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-slate-800 hover:bg-slate-100"
                >
                  <span className="text-xs font-black">فتح الملف{support.isLocked ? ' 🔒' : ''}</span>
                  <span className="mt-4 block text-sm font-black">راجع الملف الداعم</span>
                  <span className="mt-2 block text-xs font-bold leading-5">
                    ملف مختصر يساعدك قبل إعادة المحاولة.
                  </span>
                </Link>
              )}
            </div>
          )}
        </section>
      ) : null}

      {detail.showResultsReport && !weakestSkill && (
        <section className="rounded-3xl border border-indigo-100 bg-indigo-50/40 p-5 sm:p-6">
          <span className="inline-flex rounded-full bg-indigo-50 px-3 py-1 text-xs font-black text-indigo-700">
            الخطوة التالية الموصى بها
          </span>
          <h2 className="mt-2 text-lg font-black text-gray-900">
            خطة ما بعد الاختبار
          </h2>
          <p className="mt-1 text-xs font-bold leading-relaxed text-gray-500">
            راجع الحلول وواصل التدريب؛ نتيجة محاولة واحدة لا تكفي للحكم على الإتقان.
          </p>
          <div className="mt-5 rounded-3xl border border-slate-100 bg-slate-50/80 p-4 sm:p-5">
            <h3 className="mb-3 text-sm font-black text-gray-900">مسار ما بعد الاختبار</h3>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                disabled={!detail.allowQuestionReview || !detail.questions?.length}
                onClick={onReview}
                className="rounded-2xl border border-emerald-100 bg-white p-3 text-start text-sm font-black text-emerald-800 disabled:opacity-50"
              >
                مراجعة الحلول
              </button>
              <Link to="/reports" className="rounded-2xl border border-slate-200 bg-white p-3 text-sm font-black text-slate-800">
                التقرير الشامل
              </Link>
              <Link to="/book-session?source=quiz-result" className="rounded-2xl border border-violet-200 bg-violet-50/70 p-3 text-sm font-black text-violet-800">
                حجز حصة خاصة
              </Link>
              <Link to="/dashboard" className="rounded-2xl border border-indigo-100 bg-white p-3 text-sm font-black text-indigo-800">
                العودة لمساري
              </Link>
            </div>
          </div>
        </section>
      )}

      {detail.showResultsReport && (
        <AssessmentShareScorecard
          key={activeContext}
          result={detail.result}
          title={detail.title}
          studentName={studentName}
          isMock={detail.assessmentKind === "mock"}
        />
      )}
      {detail.showResultsReport && fullResult && (
        <>
          <section aria-labelledby="guardian-summary" className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
            <h2 id="guardian-summary" className="text-sm font-black text-indigo-900">
              ملخص سريع لولي الأمر أو المعلم
            </h2>
            <p className="mt-2 text-sm leading-7 text-indigo-800">{guardianSummary}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2 print:hidden">
              <button
                type="button"
                onClick={() => onShareGuardianSummary(false)}
                className="rounded-full bg-white px-3 py-1 text-xs font-black text-indigo-700"
              >
                نسخ الملخص
              </button>
              <button
                type="button"
                onClick={() => onShareGuardianSummary(true)}
                className="rounded-full bg-white px-3 py-1 text-xs font-black text-emerald-700"
              >
                مشاركة
              </button>
              <span role="status" className="text-xs font-bold text-indigo-900">
                {summaryStatus}
              </span>
            </div>
          </section>
          <AssessmentFollowUpSkills detail={detail} openAnalysis={onOpenAnalysis} />
        </>
      )}
    </>
  );
}
