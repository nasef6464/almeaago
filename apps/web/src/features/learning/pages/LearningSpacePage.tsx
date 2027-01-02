import { BookOpen, ChevronRight, Target } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BankFilters } from '../../questionbank/components/BankFilters';
import { FoundationTopicDialog } from '../components/FoundationTopicDialog';
import { LearningSpaceCoursesTab } from '../components/LearningSpaceCoursesTab';
import { LearningSpaceExamsTab } from '../components/LearningSpaceExamsTab';
import { LearningSpaceFoundationTab } from '../components/LearningSpaceFoundationTab';
import {
  LearningSpaceHeader,
  LearningSpaceScopeFilters,
  subjectHeaderColor,
} from '../components/LearningSpaceHeader';
import { LearningSpaceLibraryTab } from '../components/LearningSpaceLibraryTab';
import { LearningSpaceTrainingTab } from '../components/LearningSpaceTrainingTab';
import { SubjectAccessGuide } from '../components/SubjectAccessGuide';
import { useLearningSpace } from './useLearningSpace';
import { pathCardVisible } from '../../../shared/pathCardVisibility';

export function LearningSpacePage() {
  const vm = useLearningSpace();

  if (vm.authLoading) {
    return <main className="p-10 text-center font-black">جاري تحميل مساحة التعلم...</main>;
  }

  const bankBar = (
    <BankFilters
      banks={vm.bankCatalog}
      value={vm.bankID}
      onChange={(id) => vm.setBankSelection({ key: vm.bankKey, id })}
    />
  );

  const foundationMore = vm.foundationHasMore ? (
    <div className="mt-4 text-center">
      {vm.extra?.error && <p role="alert" className="mb-2 text-sm font-bold text-rose-700">{vm.extra.error}</p>}
      <button
        type="button"
        disabled={vm.extra?.loading}
        onClick={() => void vm.loadMoreFoundation()}
        className="rounded-xl border border-indigo-200 bg-white px-4 py-2 text-sm font-bold text-indigo-700 disabled:opacity-50"
      >
        {vm.extra?.loading
          ? 'جاري تحميل الموضوعات...'
          : vm.extra?.error
          ? 'إعادة تحميل الموضوعات'
          : 'عرض المزيد من موضوعات التأسيس'}
      </button>
    </div>
  ) : null;

  return (
    <main dir="rtl" data-testid="legacy-learning-space" className="min-h-screen bg-gray-50 pb-20 font-sans overflow-x-clip">
      <LearningSpaceHeader
        isLoggedIn={Boolean(vm.user)}
        legacySubjectScreen={vm.legacySubjectScreen}
        pathId={vm.pathId}
        subjectId={vm.subjectId}
        effectivePathId={vm.effectivePathId}
        selectedLevelId={vm.selectedLevelId}
        currentPath={vm.currentPath}
        currentSubject={vm.currentSubject}
        currentLevel={vm.currentLevel}
        onNavigateBack={vm.navigate}
      />

      <div className="mx-auto mt-7 max-w-7xl px-4 sm:px-6 lg:px-8">
        {!vm.legacySubjectScreen && (
          <LearningSpaceScopeFilters
            pathId={vm.pathId}
            subjectId={vm.subjectId}
            paths={vm.taxonomy.paths}
            subjects={vm.subjects}
            onChangePath={vm.changePath}
            onChangeSubject={vm.changeSubject}
          />
        )}

        {vm.legacySubjectScreen && vm.tabs.length > 0 && (
          <SubjectAccessGuide pathId={vm.effectivePathId} subjectId={vm.effectiveSubjectId} visibleTypes={vm.tabs.map(([id])=>id==='questions'?'banks':id==='exams'?'tests':id)} />
        )}

        {vm.tabs.length > 0 && <section
          className={`mb-10 mt-7 flex max-w-full gap-2 overflow-x-auto rounded-2xl border border-slate-200/90 bg-white/95 p-1.5 shadow-sm ${
            vm.legacySubjectScreen ? 'mx-auto w-fit' : ''
          }`}
        >
          {vm.tabs.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => vm.changeTab(id)}
              style={
                vm.legacySubjectScreen && vm.tab === id
                  ? { backgroundColor: subjectHeaderColor(vm.currentSubject?.color || vm.currentPath?.color) }
                  : undefined
              }
              className={`flex shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition-all sm:px-5 ${
                vm.tab === id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-indigo-50 hover:text-indigo-700'
              }`}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}
        </section>}

        {(vm.user?.roles?.includes('admin') || vm.user?.roles?.includes('teacher')) &&
        vm.pathId &&
        vm.subjectId ? (
          <section
            aria-label="شريط الإدارة السريعة"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50/70 px-4 py-2.5 text-xs font-black text-indigo-900"
          >
            <span>إدارة سريعة لمحتوى هذه المادة:</span>
            <div className="flex flex-wrap items-center gap-2">
              <Link to="/admin-dashboard/content?tab=courses" className="rounded-lg bg-white px-3 py-1.5 text-indigo-700 shadow-xs hover:bg-indigo-100">
                الدورات والدروس والتأسيس والمكتبة
              </Link>
              <Link to="/admin-dashboard?tab=skills" className="rounded-lg bg-white px-3 py-1.5 text-indigo-700 shadow-xs hover:bg-indigo-100">
                المهارات
              </Link>
              <Link to="/admin-dashboard/questions" className="rounded-lg bg-white px-3 py-1.5 text-indigo-700 shadow-xs hover:bg-indigo-100">
                بنك الأسئلة
              </Link>
              <Link to="/admin-dashboard/assessments" className="rounded-lg bg-white px-3 py-1.5 text-indigo-700 shadow-xs hover:bg-indigo-100">
                الاختبارات والتدريبات
              </Link>
            </div>
          </section>
        ) : null}

        {!vm.pathId ? (
          <section className="space-y-6">
            <div className="rounded-3xl border border-gray-100 bg-white p-8 text-center shadow-sm">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 mb-3">
                <Target size={28} />
              </div>
              <h2 className="text-xl font-black text-gray-800">اختر المسار التعليمي للبدء</h2>
              <p className="mx-auto mt-2 max-w-xl text-sm font-bold text-gray-500">
                اختر المسار المناسب لك لاستعراض كامل الدورات، خطة التأسيس، بنوك الأسئلة، الاختبارات المحاكية، والمكتبة الرقمية.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {vm.taxonomy.paths.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => vm.changePath(p.id)}
                  className="group flex flex-col justify-between rounded-2xl border border-gray-100 bg-white p-6 text-right shadow-sm transition hover:-translate-y-1 hover:border-indigo-200 hover:shadow-md"
                >
                  <div className="flex items-center justify-between mb-4">
                    <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                      <BookOpen size={24} />
                    </span>
                    <span className="rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-black text-gray-600">{p.code}</span>
                  </div>
                  <div>
                    <h3 className="text-lg font-black text-gray-900 group-hover:text-indigo-600 transition-colors">{p.name}</h3>
                    <p className="mt-1 line-clamp-2 text-xs font-medium text-gray-500">
                      {p.description || 'مسار تعليمي متكامل للتأسيس والتدريب والاختبارات.'}
                    </p>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-gray-50 pt-3 text-xs font-black text-indigo-600">
                    <span>استكشاف المسار</span>
                    <ChevronRight size={16} className="rotate-180 transition-transform group-hover:-translate-x-1" />
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : !vm.subjectId ? (
          <section className="space-y-6">
            <div className="rounded-3xl border border-gray-100 bg-white p-8 text-center shadow-sm">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 mb-3">
                <Target size={28} />
              </div>
              <h2 className="text-xl font-black text-gray-800">اختر المادة في {vm.currentPath?.name || 'المسار'}</h2>
              <p className="mx-auto mt-2 max-w-xl text-sm font-bold text-gray-500">
                اختر المادة لعرض مواد التأسيس، الدورات والشروحات، بنك الأسئلة والاختبارات الخاصة بها.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {vm.subjects.map((s) => {
                const desc = (s as typeof s & { description?: string }).description;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => vm.changeSubject(s.id)}
                    className="group flex flex-col justify-between rounded-2xl border border-gray-100 bg-white p-6 text-right shadow-sm transition hover:-translate-y-1 hover:border-indigo-200 hover:shadow-md"
                  >
                    <div className="flex items-center justify-between mb-4">
                      <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 group-hover:bg-indigo-600 group-hover:text-white transition-colors">
                        <Target size={24} />
                      </span>
                      <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-black text-indigo-700">{s.code}</span>
                    </div>
                    <div>
                      <h3 className="text-lg font-black text-gray-900 group-hover:text-indigo-600 transition-colors">{s.name}</h3>
                      <p className="mt-1 line-clamp-2 text-xs font-medium text-gray-500">
                        {desc || 'مادة تعليمية متخصصة تشمل شروحات وتدريبات واختبارات.'}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-gray-50 pt-3 text-xs font-black text-indigo-600">
                      <span>دخول المادة</span>
                      <ChevronRight size={16} className="rotate-180 transition-transform group-hover:-translate-x-1" />
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ) : vm.currentPath && !vm.currentSubject ? (
          <section role="status" className="rounded-2xl border bg-white p-10 text-center font-bold text-gray-500">المادة غير متاحة في المسار أو المرحلة المحددة. اختر مادة متاحة.</section>
        ) : vm.busy ? (
          <section className="rounded-2xl border bg-white p-10 text-center font-black text-gray-500">
            جاري تحميل المحتوى...
          </section>
        ) : vm.error ? (
          <section className="rounded-2xl border border-rose-100 bg-rose-50 p-5 font-bold text-rose-700">
            <p>{vm.error}</p>
            <button
              type="button"
              onClick={() => vm.setRetryNonce((value) => value + 1)}
              className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white"
            >
              إعادة المحاولة
            </button>
          </section>
        ) : vm.currentSubject && vm.tabs.length === 0 ? (
          <section role="status" className="rounded-2xl border bg-white p-10 text-center font-bold text-gray-500">لا توجد أقسام معروضة لهذه المادة حاليًا.</section>
        ) : vm.visibleSpace && vm.tabAllowed ? (
          <section className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {vm.tab === 'courses' ? (
              <LearningSpaceCoursesTab courses={vm.coursePages.items} />
            ) : vm.tab === 'foundation' ? (
              <LearningSpaceFoundationTab
                mainTopics={vm.mainTopics}
                foundationFilter={vm.foundationFilter}
                onFilterChange={vm.setFoundationFilter}
                foundationHasMore={vm.foundationHasMore}
                isTopicFree={(topic) => topic.isFree === true}
                onSelectTopic={(id) => vm.updateQuery({ tab: 'skills', topic: id, content: 'lessons' })}
                foundationMore={foundationMore}
              />
            ) : vm.tab === 'questions' ? (
              <LearningSpaceTrainingTab
                legacySubjectScreen={vm.legacySubjectScreen}
                subjectName={vm.currentSubject?.name}
                placementScope={vm.placementScope}
                loadedPlacementScope={vm.loadedPlacementScope}
                subjectProgress={vm.subjectProgress}
                onRetryProgress={() => vm.setProgressRetry((v) => v + 1)}
                bankBar={bankBar}
                bankPracticeURL={vm.bankPracticeURL}
                startError={vm.startError}
                placementsError={vm.placementsError}
                placementsLoading={vm.placementsLoading}
                placementsHasMore={vm.placementsHasMore}
                onRetryPlacements={() => vm.setPlacementsRetry((v) => v + 1)}
                trainingPlacements={vm.trainingPlacements}
                trainingFilter={vm.trainingFilter}
                onTrainingFilterChange={vm.setTrainingFilter}
                startingPlacementId={vm.startingPlacementId}
                onStartPlacement={(target) => void vm.handleStartPlacement(target)}
                assessmentHref={vm.assessmentHref('training')}
                mainTopics={vm.mainTopics}
                onSelectTopicQuizzes={(id) => vm.updateQuery({ tab: 'skills', topic: id, content: 'quizzes' })}
                foundationMore={foundationMore}
              />
            ) : (vm.tab === 'exams' || vm.tab === 'mocks') ? (
              <LearningSpaceExamsTab
                mockOnly={vm.tab === 'mocks'}
                showPathMockLink={pathCardVisible(vm.currentPath, 'showMockExamCard')}
                effectivePathId={vm.effectivePathId}
                subjectName={vm.currentSubject?.name}
                placementScope={vm.placementScope}
                loadedPlacementScope={vm.loadedPlacementScope}
                bankBar={bankBar}
                startError={vm.startError}
                placementsError={vm.placementsError}
                placementsLoading={vm.placementsLoading}
                placementsHasMore={vm.placementsHasMore}
                onRetryPlacements={() => vm.setPlacementsRetry((v) => v + 1)}
                testPlacements={vm.testPlacements}
                startingPlacementId={vm.startingPlacementId}
                onStartPlacement={(target) => void vm.handleStartPlacement(target)}
                assessmentHref={vm.assessmentHref('tests')}
              />
            ) : (
              <LearningSpaceLibraryTab
                items={vm.libraryPages.items}
                showBankBar={vm.tab === 'library' && vm.bankCatalog.length > 0}
                bankBar={bankBar}
                effectivePathId={vm.effectivePathId}
                effectiveSubjectId={vm.effectiveSubjectId}
                isLoggedIn={Boolean(vm.user)}
              />
            )}

            {(vm.tab === 'courses' || vm.tab === 'library') &&
            ((vm.tab === 'courses' ? vm.coursePages : vm.libraryPages).error ||
              (vm.tab === 'courses' ? vm.coursePages : vm.libraryPages).hasMore ||
              (vm.tab === 'library' && vm.libraryPages.loading))
              ? (() => {
                  const pages = vm.tab === 'courses' ? vm.coursePages : vm.libraryPages;
                  return (
                    <div className="col-span-full text-center">
                      {pages.error ? <p role="alert" className="mb-2 text-sm font-bold text-rose-700">{pages.error}</p> : null}
                      {pages.hasMore || pages.error ? (
                        <button
                          type="button"
                          disabled={pages.loading}
                          onClick={() => void pages.retry()}
                          className="rounded-xl border border-indigo-200 bg-white px-4 py-2 text-sm font-bold text-indigo-700 disabled:opacity-50"
                        >
                          {pages.loading ? 'جاري التحميل...' : pages.error ? 'إعادة المحاولة' : 'عرض المزيد'}
                        </button>
                      ) : pages.loading ? (
                        <p role="status" className="text-sm font-bold text-indigo-700">جاري تحميل ملفات القسم...</p>
                      ) : null}
                    </div>
                  );
                })()
              : null}

            {(vm.tab === 'courses' && !vm.coursePages.items.length && !vm.coursePages.hasMore && !vm.coursePages.loading && !vm.coursePages.error) ||
            (vm.tab === 'foundation' && !vm.mainTopics.length && !vm.foundationHasMore) ||
            (vm.tab === 'library' && !vm.libraryPages.items.length && !vm.libraryPages.hasMore && !vm.libraryPages.loading && !vm.libraryPages.error) ? (
              <div className="col-span-full rounded-2xl border bg-white p-10 text-center font-bold text-gray-500">
                لا يوجد محتوى متاح حاليًا.
              </div>
            ) : null}
          </section>
        ) : null}
      </div>

      {vm.tabAllowed && vm.topicId && !vm.selectedTopic && vm.deepTopic?.key === vm.deepTopicKey && vm.deepTopic.error ? (
        <div role="alert" className="mx-auto max-w-5xl rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-800">
          {vm.deepTopic.error}{' '}
          <button type="button" onClick={() => vm.setDeepTopicRetry((value) => value + 1)} className="underline">
            إعادة المحاولة
          </button>
        </div>
      ) : null}
      {vm.tabAllowed && vm.selectedTopic && vm.visibleSpace ? (
        <FoundationTopicDialog
          key={vm.selectedTopic.id}
          pathId={vm.effectivePathId}
          subjectId={vm.effectiveSubjectId}
          topic={vm.selectedTopic}
          topics={vm.listedTopic ? vm.foundationItems : [...vm.foundationItems, vm.selectedTopic]}
          contentTab={vm.contentTab}
          onSelectTopic={(id) => vm.updateQuery({ topic: id, content: vm.contentTab })}
          onSelectContent={(id) => vm.updateQuery({ topic: vm.selectedTopic!.id, content: id })}
          onClose={() => vm.updateQuery({ topic: null, content: null })}
        />
      ) : null}
    </main>
  );
}
