import { useCallback, useReducer, type SetStateAction } from 'react';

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
    const saved = await run(
      'create-package',
      (csrf) =>
        commerce
          .createProduct(
            {
              code: pkgForm.code.trim().toUpperCase(),
              productType: 'package',
              name: pkgForm.name.trim(),
              description: `باقة خاصة بمسار ${selectedPath.name}`,
              status: 'active',
              accessMode: 'paid',
              priceMinor: Math.max(1, Math.trunc(pkgForm.priceMinor)),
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
          .then(() => undefined),
      'تم إنشاء باقة المسار بنجاح.',
    );
    if (saved) setIsPackageModalOpen(false);
  };

  const togglePackageVisibility = async (pkg: CommerceProduct) => {
    await run(`package-visibility-${pkg.id}`, async (csrf) => {
      const { product } = await commerce.product(pkg.id);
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
          isVisible: !product.isVisible,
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
    try {
      setBusy(true);
      const csrf = await getCsrfToken();
      await assessments.create(
        {
          code: mockForm.code || `${selectedPath.code}-MOCK-${Date.now().toString().slice(-4)}`,
          ownerType: 'platform',
          ownerUserId: userId,
          ownerSchoolId: '',
          assignedTeacherId: '',
          isVisible: true,
          version: {
            version: 1,
            accessType: 'free',
            title: mockForm.title,
            description: `اختبار محاكي معتمد لمسار ${selectedPath.name}`,
            pathId: selectedPath.id,
            subjectId: '',
            kind: 'mock',
            normalMode: 'exam',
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
            optionLayout: 'vertical',
            mockCategory: 'simulation',
            mockTargetScore: null,
            mockStrictSectionLock: null,
            mockPresentationMode: 'standard',
            presentation: {},
            revisionNote: 'إنشاء أولي للاختبار المحاكي',
          },
          sections: [],
          questions: [],
        },
        csrf,
      );
      setIsMockModalOpen(false);
      setNotice('تم إنشاء الاختبار المحاكي بنجاح');
      setReload((r) => r + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الاختبار المحاكي');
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
