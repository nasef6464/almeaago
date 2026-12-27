import { useCallback, useLayoutEffect, useReducer, useRef, type SetStateAction } from 'react';

import { assessmentClient } from '../../../assessment/api/assessment-client';
import { commerceClient } from '../../../commerce/api/commerce-client';
import type { CommerceContentType, CommerceProduct } from '../../../commerce/api/commerce-types';
import { contentClient } from '../../../content/api/content-client';
import type { AdminTaxonomyPath, AdminTaxonomySubject } from '../../api/taxonomy-admin-client';
import { resolveSetStateAction } from './taxonomyStateUtils';
import type { TaxonomyRunFn } from './taxonomyStatusActionExecutor';

export interface PackageFormState {
  code: string;
  name: string;
  priceMinor: number;
  subjectId: string;
  contentTypes: CommerceContentType[];
}

export interface MockFormState {
  title: string;
  code: string;
  durationMinutes: number;
  passingScore: number;
}

export interface LibraryFormState {
  title: string;
  url: string;
  description: string;
}

interface LinkedResourcesState {
  isPackageModalOpen: boolean;
  pkgForm: PackageFormState;
  mockExamSearch: string;
  isMockModalOpen: boolean;
  mockForm: MockFormState;
  librarySearch: string;
  isLibraryModalOpen: boolean;
  libraryForm: LibraryFormState;
}

const initialState: LinkedResourcesState = {
  isPackageModalOpen: false,
  pkgForm: { code: '', name: '', priceMinor: 9900, subjectId: '', contentTypes: ['all'] },
  mockExamSearch: '',
  isMockModalOpen: false,
  mockForm: { title: '', code: '', durationMinutes: 120, passingScore: 60 },
  librarySearch: '',
  isLibraryModalOpen: false,
  libraryForm: { title: '', url: '', description: '' },
};

type LinkedResourcesAction = (prev: LinkedResourcesState) => Partial<LinkedResourcesState>;

function reducer(state: LinkedResourcesState, patch: LinkedResourcesAction): LinkedResourcesState {
  return { ...state, ...patch(state) };
}

interface UseTaxonomyLinkedResourcesOptions {
  selectedPath: AdminTaxonomyPath | null;
  selectedSubject: AdminTaxonomySubject | null;
  subjects: AdminTaxonomySubject[];
  userId: string;
  getCsrfToken: () => Promise<string>;
  run: TaxonomyRunFn;
  setBusy: (value: boolean) => void;
  setError: (message: string) => void;
  setNotice: (message: string) => void;
  setReload: (action: SetStateAction<number>) => void;
  commerce?: Pick<typeof commerceClient, 'createProduct' | 'product' | 'updateProduct'>;
  assessments?: Pick<typeof assessmentClient, 'create'>;
  content?: Pick<typeof contentClient, 'createLibraryItem'>;
}

export function useTaxonomyLinkedResources({
  selectedPath,
  selectedSubject,
  subjects,
  userId,
  getCsrfToken,
  run,
  setBusy,
  setError,
  setNotice,
  setReload,
  commerce = commerceClient,
  assessments = assessmentClient,
  content = contentClient,
}: UseTaxonomyLinkedResourcesOptions) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const scopeKey = JSON.stringify([userId,selectedPath?.id,selectedSubject?.id]);
  const scopeRef=useRef({key:scopeKey,generation:0});
  if(scopeRef.current.key!==scopeKey) scopeRef.current={key:scopeKey,generation:scopeRef.current.generation+1};
  useLayoutEffect(()=>{dispatch(()=>({isPackageModalOpen:false,isMockModalOpen:false,isLibraryModalOpen:false}));return ()=>{scopeRef.current.generation++;};},[scopeKey]);


  const setIsPackageModalOpen = useCallback((next: SetStateAction<boolean>) => dispatch((p) => ({ isPackageModalOpen: resolveSetStateAction(p.isPackageModalOpen, next) })), []);
  const setPkgForm = useCallback((next: SetStateAction<PackageFormState>) => dispatch((p) => ({ pkgForm: resolveSetStateAction(p.pkgForm, next) })), []);
  const setMockExamSearch = useCallback((next: SetStateAction<string>) => dispatch((p) => ({ mockExamSearch: resolveSetStateAction(p.mockExamSearch, next) })), []);
  const setIsMockModalOpen = useCallback((next: SetStateAction<boolean>) => dispatch((p) => ({ isMockModalOpen: resolveSetStateAction(p.isMockModalOpen, next) })), []);
  const setMockForm = useCallback((next: SetStateAction<MockFormState>) => dispatch((p) => ({ mockForm: resolveSetStateAction(p.mockForm, next) })), []);
  const setLibrarySearch = useCallback((next: SetStateAction<string>) => dispatch((p) => ({ librarySearch: resolveSetStateAction(p.librarySearch, next) })), []);
  const setIsLibraryModalOpen = useCallback((next: SetStateAction<boolean>) => dispatch((p) => ({ isLibraryModalOpen: resolveSetStateAction(p.isLibraryModalOpen, next) })), []);
  const setLibraryForm = useCallback((next: SetStateAction<LibraryFormState>) => dispatch((p) => ({ libraryForm: resolveSetStateAction(p.libraryForm, next) })), []);

  const createPathPackage = async () => {
    const { pkgForm } = state;
    if (!selectedPath || !pkgForm.code.trim() || !pkgForm.name.trim()) return setError('أدخل كود واسم الباقة.');
    if (pkgForm.contentTypes.length === 0) return setError('اختر نوع محتوى واحدًا على الأقل.');
    if (!Number.isSafeInteger(pkgForm.priceMinor) || pkgForm.priceMinor<=0) return setError('أدخل سعرًا صحيحًا موجبًا بالهللة.');
    if(pkgForm.subjectId&&!subjects.some(subject=>subject.id===pkgForm.subjectId&&subject.pathId===selectedPath.id&&subject.status==='active'))return setError('اختر مادة نشطة داخل المسار الحالي.');
    const generation=scopeRef.current.generation;
    const saved = await run(
      'create-package',
      (csrf) => {
        if(scopeRef.current.generation!==generation)throw new Error('تغير نطاق المسار؛ أعد فتح النموذج.');
        return commerce
          .createProduct(
            {
              code: pkgForm.code.trim().toUpperCase(),
              productType: 'package',
              name: pkgForm.name.trim(),
              description: `باقة خاصة بمسار ${selectedPath.name}`,
              status: 'active',
              accessMode: 'paid',
              priceMinor: pkgForm.priceMinor,
              currency: 'SAR',
              courseId: '',
              isVisible: true,
              package: {
                packageKind: 'bundle',
                seatCapacity: null,
                validityDays: null,
                items: pkgForm.contentTypes.map((contentType) => ({
                  scopeType: pkgForm.subjectId ? 'subject' : 'path',
                  courseId: '',
                  pathId: pkgForm.subjectId ? '' : selectedPath.id,
                  subjectId: pkgForm.subjectId,
                  contentType: contentType === 'all' ? '' : contentType,
                })),
              },
            },
            csrf,
          )
          .then(() => undefined);
      },
      'تم إنشاء باقة المسار بنجاح.',
    );
    if (saved && scopeRef.current.generation===generation) setIsPackageModalOpen(false);
  };

  const togglePackageVisibility = async (pkg: CommerceProduct) => {
    const generation=scopeRef.current.generation;
    const targetVisible=!pkg.isVisible;
    await run(`package-visibility-${pkg.id}`, async (csrf) => {
      if(scopeRef.current.generation!==generation)throw new Error('تغير نطاق المسار.');
      const { product } = await commerce.product(pkg.id);
      if(scopeRef.current.generation!==generation)throw new Error('تغير نطاق المسار.');
      if(product.revision!==pkg.revision)throw new Error('تغيرت الباقة؛ حدّث القائمة قبل تغيير ظهورها.');
      if (!product.package?.items?.length) throw new Error('تعذر تحميل نطاق الباقة؛ لم يتم تغييرها.');
      await commerce.updateProduct(
        product,
        {
          code: product.code,
          productType: product.productType,
          name: product.name,
          description: product.description,
          status: product.status,
          accessMode: product.accessMode,
          priceMinor: product.priceMinor,
          currency: product.currency,
          courseId: product.courseId,
          isVisible: targetVisible,
          package: {
            packageKind: product.package.packageKind,
            seatCapacity: product.package.seatCapacity,
            validityDays: product.package.validityDays,
            items: product.package.items,
          },
        },
        csrf,
      );
    }, pkg.isVisible ? 'تم إخفاء الباقة من العرض مع بقاء وصول المشتركين.' : 'تم إظهار الباقة للطلاب.');
  };

  const createMockExam = async () => {
    if (!selectedPath) return;
    const { mockForm } = state;
    if(!mockForm.title.trim()||!Number.isSafeInteger(mockForm.durationMinutes)||mockForm.durationMinutes<=0||!Number.isFinite(mockForm.passingScore)||mockForm.passingScore<0||mockForm.passingScore>100)return setError('أدخل عنوانًا ومدة ودرجة صحيحة.');
    const category=/قُ?درات|QUDRAT|QDR/i.test(selectedPath.name+' '+selectedPath.code)?'qudrat':/تحصيلي|TAHSILI|TAH/i.test(selectedPath.name+' '+selectedPath.code)?'tahsili':'specialized';
    const generation=scopeRef.current.generation;
    try {
      setBusy(true);
      const csrf = await getCsrfToken();
      if(scopeRef.current.generation!==generation)throw new Error('تغير نطاق المسار؛ أعد فتح النموذج.');
      const created=await assessments.create(
        {
          code: mockForm.code || `${selectedPath.code}-MOCK-${Date.now().toString().slice(-4)}`,
          ownerType: 'platform',
          ownerUserId: '',
          ownerSchoolId: '',
          assignedTeacherId: '',
          isVisible: true,
          version: {
            version: 1,
            accessType: 'free',
            title: mockForm.title,
            description: `اختبار محاكي لمسار ${selectedPath.name}`,
            pathId: selectedPath.id,
            subjectId: '',
            kind: 'mock',
            normalMode: '',
            showExplanations: true,
            showAnswers: true,
            showResultsReport: true,
            returnToSourceOnFinish: true,
            maxAttempts: 10,
            passingScore: mockForm.passingScore,
            timeLimitSeconds: mockForm.durationMinutes * 60,
            randomizeQuestions: true,
            randomizeOptions: true,
            showProgressBar: true,
            requireAnswerBeforeNext: false,
            allowQuestionReview: true,
            optionLayout: 'auto',
            mockCategory: category,
            mockTargetScore: mockForm.passingScore,
            mockStrictSectionLock: false,
            mockPresentationMode: 'flexible',
            presentation: {},
            revisionNote: 'إنشاء أولي للاختبار المحاكي',
          },
          sections: [],
          questions: [],
        },
        csrf,
      );
      if(scopeRef.current.generation!==generation) return;
      setIsMockModalOpen(false);
      setNotice('تم إنشاء مسودة المحاكي. أكمل الأسئلة والإعدادات ثم المراجعة.');
      setReload((r) => r + 1);
      if(created.assessment?.id && scopeRef.current.generation===generation) window.location.assign(`/admin-dashboard/assessments?${new URLSearchParams({pathId:selectedPath.id,kind:'mock',editAssessment:created.assessment.id})}`);
    } catch (err) {
      if(scopeRef.current.generation===generation)setError(err instanceof Error ? err.message : 'تعذر إنشاء الاختبار المحاكي');
    } finally {
      setBusy(false);
    }
  };

  const createLibraryItem = async () => {
    if (!selectedPath || !selectedSubject) return;
    const { libraryForm } = state;
    try {
      setBusy(true);
      const csrf = await getCsrfToken();
      await content.createLibraryItem(
        {
          title: libraryForm.title,
          pathId: selectedPath.id,
          subjectId: selectedSubject.id,
          type: 'pdf',
          externalUrl: libraryForm.url,
          description: libraryForm.description,
          isVisible: true,
          isLocked: false,
          skillIds: [],
          primaryAssetId: '',
        },
        csrf,
      );
      setIsLibraryModalOpen(false);
      setNotice('تمت إضافة الملف إلى مكتبة المادة بنجاح');
      setReload((r) => r + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة الملف للمكتبة');
    } finally {
      setBusy(false);
    }
  };

  return {
    ...state,
    setIsPackageModalOpen,
    setPkgForm,
    setMockExamSearch,
    setIsMockModalOpen,
    setMockForm,
    setLibrarySearch,
    setIsLibraryModalOpen,
    setLibraryForm,
    createPathPackage,
    togglePackageVisibility,
    createMockExam,
    createLibraryItem,
  };
}
