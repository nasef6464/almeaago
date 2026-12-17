import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Archive,
  ArrowRight,
  Award,
  BookOpen,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  FileQuestion,
  GraduationCap,
  Layers,
  LayoutGrid,
  Library,
  Loader2,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  RefreshCcw,
  Save,
  Search,
  Settings,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';

import { useAuth } from '../../auth/state/AuthProvider';
import {
  taxonomyAdminClient,
  type AdminTaxonomyBootstrap,
  type AdminTaxonomyLevel,
  type AdminTaxonomyPath,
  type AdminTaxonomySkill,
  type AdminTaxonomySubject,
  type TaxonomyStatus,
} from '../api/taxonomy-admin-client';
import { commerceClient } from '../../commerce/api/commerce-client';
import type {
  CommerceContentType,
  CommercePackageItem,
  CommerceProduct,
} from '../../commerce/api/commerce-types';
import { contentClient } from '../../content/api/content-client';
import type { CourseSummary, FoundationTopicSummary, LibrarySummary } from '../../content/api/content-types';
import { FoundationEditorPanel } from '../../content/components/FoundationEditorPanel';
import { FoundationCardAccess } from '../../content/components/FoundationCardAccess';
import { SubjectAssessmentCards } from '../../assessment/components/SubjectAssessmentCards';
import { assessmentClient } from '../../assessment/api/assessment-client';
import type { AssessmentSummary } from '../../assessment/api/assessment-types';
import { AdminBreadcrumbHeader } from '../components/AdminBreadcrumbHeader';
import { TaxonomyPathModal } from '../components/TaxonomyPathModal';
import { TaxonomyLevelModal } from '../components/TaxonomyLevelModal';
import { TaxonomySubjectModal } from '../components/TaxonomySubjectModal';
import { TaxonomySkillModal } from '../components/TaxonomySkillModal';
import { TaxonomyPackageModal } from '../components/TaxonomyPackageModal';
import { TaxonomyMockModal } from '../components/TaxonomyMockModal';
import { TaxonomyLibraryModal } from '../components/TaxonomyLibraryModal';
import { TaxonomyDeleteModal } from '../components/TaxonomyDeleteModal';
import { packageAppliesToPath } from '../components/packageScope';
import {
  getPathIcon,
  getSubjectIcon,
  getLevelIcon,
  resolveColor,
  resolvePathDisplaySettings,
} from '../components/pathDisplayPresentation';
import {
  type PathsManagerPathTab,
  type PathsManagerSubjectTab,
  replacePathsManagerUrlState,
  resolvePathsManagerUrlState,
} from '../components/pathsManagerUrlState';
import { buildPathReadinessSummary } from '../components/pathReadiness';

const EMPTY: AdminTaxonomyBootstrap = { paths: [], levels: [], subjects: [], skills: [] };
export const statusLabels: Record<TaxonomyStatus, string> = {
  active: 'نشط',
  inactive: 'غير نشط',
  archived: 'مؤرشف',
};

export function taxonomyDeleteTypeLabel(type: 'path' | 'level' | 'subject' | 'skill') {
  return type === 'path' ? 'المسار' : type === 'level' ? 'المرحلة' : type === 'subject' ? 'المادة' : 'المهارة';
}


export function useTaxonomyAdminState() {
  const { user, loading: authLoading, getCsrfToken } = useAuth();
  const [data, setData] = useState<AdminTaxonomyBootstrap>(EMPTY);
  const [busy, setBusy] = useState(true);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  // URL state management
  const initialUrlState = resolvePathsManagerUrlState();
  const [selectedPathId, setSelectedPathId] = useState<string | null>(initialUrlState.selectedPathId);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(initialUrlState.selectedSubjectId);
  const [pathTab, setPathTab] = useState<PathsManagerPathTab>(initialUrlState.pathTab);
  const [subjectTab, setSubjectTab] = useState<PathsManagerSubjectTab>(initialUrlState.subjectTab);

  // Modals state
  const [isPathModalOpen, setIsPathModalOpen] = useState(false);
  const [editingPath, setEditingPath] = useState<AdminTaxonomyPath | null>(null);
  const [pathForm, setPathForm] = useState({
    code: '',
    name: '',
    parentPathId: '',
    description: '',
    sortOrder: 0,
    color: 'indigo',
    icon: '📚',
    iconUrl: '',
    iconStyle: 'default',
    showInHome: true,
    showInNavbar: true,
    showSubjectCards: true,
    showMockExamCard: true,
    showPackageCard: true,
    stageLabel: 'اختر المرحلة الدراسية',
    stageSelection: 'optional',
  });

  const [isLevelModalOpen, setIsLevelModalOpen] = useState(false);
  const [editingLevel, setEditingLevel] = useState<AdminTaxonomyLevel | null>(null);
  const [levelForm, setLevelForm] = useState({
    code: '',
    name: '',
    sortOrder: 0,
    icon: '🎓',
    iconUrl: '',
  });

  const [isSubjectModalOpen, setIsSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<AdminTaxonomySubject | null>(null);
  const [subjectForm, setSubjectForm] = useState({
    code: '',
    name: '',
    levelId: '',
    sortOrder: 0,
    color: 'indigo',
    icon: '📖',
    iconUrl: '',
    iconStyle: 'default',
  });

  const [isPackageModalOpen, setIsPackageModalOpen] = useState(false);
  const [pkgForm, setPkgForm] = useState({
    code: '',
    name: '',
    priceMinor: 9900,
    subjectId: '',
    contentTypes: ['all'] as CommerceContentType[],
  });

  // Skills Modal State
  const [isSkillModalOpen, setIsSkillModalOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<AdminTaxonomySkill | null>(null);
  const [skillForm, setSkillForm] = useState({
    code: '',
    name: '',
    parentSkillId: '',
    description: '',
    kind: 'main' as 'main' | 'sub',
    sortOrder: 1,
  });

  // Additional data for readiness & tabs
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [packages, setPackages] = useState<CommerceProduct[]>([]);
  const [assessments, setAssessments] = useState<AssessmentSummary[]>([]);
  const [libraryItems, setLibraryItems] = useState<LibrarySummary[]>([]);
  const [mockExamSearch, setMockExamSearch] = useState('');
  const [isMockModalOpen, setIsMockModalOpen] = useState(false);
  const [mockForm, setMockForm] = useState({ title: '', code: '', durationMinutes: 120, passingScore: 60 });
  const [librarySearch, setLibrarySearch] = useState('');
  const [isLibraryModalOpen, setIsLibraryModalOpen] = useState(false);
  const [libraryForm, setLibraryForm] = useState({ title: '', url: '', description: '' });
  const [deleteConfirm, setDeleteConfirm] = useState<{ open: boolean; type: 'path' | 'level' | 'subject' | 'skill'; id: string; name: string; action?: 'delete' } | null>(null);

  // Search & Filter State
  const [pathSearch, setPathSearch] = useState('');
  const [pathStatusFilter, setPathStatusFilter] = useState<'all' | 'active' | 'inactive' | 'archived'>('all');
  const [subjectSearch, setSubjectSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [skillSearch, setSkillSearch] = useState('');
  const [skillKindFilter, setSkillKindFilter] = useState<'all' | 'main' | 'sub'>('all');

  // Foundation Topics Workspace State
  const [foundationTopics, setFoundationTopics] = useState<FoundationTopicSummary[]>([]);
  const [foundationLoading, setFoundationLoading] = useState(false);
  const [foundationSearch, setFoundationSearch] = useState('');
  const [editingFoundationTopicId, setEditingFoundationTopicId] = useState<string | null>(null);
  const [isCreatingFoundationTopic, setIsCreatingFoundationTopic] = useState(false);
  const [foundationParentTopicId, setFoundationParentTopicId] = useState('');
  const [expandedFoundationTopics, setExpandedFoundationTopics] = useState<Set<string>>(new Set());
  const foundationRequest = useRef<AbortController | null>(null);
  const taxonomyConfirmInFlight = useRef(false);
  const foundationScope = useRef('');
  foundationScope.current = JSON.stringify([selectedPathId, selectedSubjectId]);

  const loadSubjectFoundation = useCallback((subjectId: string, pathId: string) => {
    const scope = JSON.stringify([pathId, subjectId]);
    if (foundationScope.current !== scope) return;
    foundationRequest.current?.abort();
    const controller = new AbortController();
    foundationRequest.current = controller;
    setFoundationLoading(true);
    setFoundationTopics([]);
    const isCurrent = () => !controller.signal.aborted && foundationScope.current === scope;
    contentClient.foundation({ pathId, subjectId, limit: 100 }, controller.signal)
      .then((res) => {
        if (!isCurrent()) return;
        setFoundationTopics(res.items || []);
        const mainIds = (res.items || []).filter((t) => !t.parentTopicId).map((t) => t.id);
        setExpandedFoundationTopics(new Set(mainIds));
      })
      .catch(() => { if (isCurrent()) setFoundationTopics([]); })
      .finally(() => { if (isCurrent()) setFoundationLoading(false); });
  }, []);

  useEffect(() => {
    setIsCreatingFoundationTopic(false);
    setEditingFoundationTopicId(null);
    setFoundationParentTopicId('');
    setFoundationTopics([]);
    setExpandedFoundationTopics(new Set());
  }, [selectedSubjectId, selectedPathId]);

  useEffect(() => {
    if (selectedSubjectId && selectedPathId && (subjectTab === 'foundation' || subjectTab === 'skills')) {
      loadSubjectFoundation(selectedSubjectId, selectedPathId);
    }
    return () => foundationRequest.current?.abort();
  }, [selectedSubjectId, selectedPathId, subjectTab, loadSubjectFoundation]);

  const isAdmin = user?.roles.includes('admin') ?? false;

  // Sync with URL State
  useEffect(() => {
    replacePathsManagerUrlState({
      selectedPathId,
      selectedSubjectId,
      pathTab,
      subjectTab,
    });
  }, [pathTab, selectedPathId, selectedSubjectId, subjectTab]);

  // Load Bootstrap Data
  useEffect(() => {
    if (authLoading || !user || !isAdmin) return;
    const c = new AbortController();
    setBusy(true);
    setError('');

    Promise.all([
      taxonomyAdminClient.bootstrap(c.signal),
      contentClient.courses({ limit: 100 }, c.signal).catch(() => ({ items: [] as CourseSummary[], page: 1, limit: 100, hasMore: false })),
      commerceClient.products(1, 100, 'package', '', c.signal).catch(() => ({ items: [] as CommerceProduct[], page: 1, limit: 100, hasMore: false })),
      assessmentClient.list({ limit: 100 }, c.signal).catch(() => ({ items: [] as AssessmentSummary[], page: 1, limit: 100, hasMore: false })),
      contentClient.library({ limit: 100 }, c.signal).catch(() => ({ items: [] as LibrarySummary[], page: 1, limit: 100, hasMore: false })),
    ])
      .then(([nextTaxonomy, coursesRes, commerceRes, assessmentsRes, libraryRes]) => {
        setData(nextTaxonomy);
        setCourses(coursesRes.items || []);
        setPackages(commerceRes.items || []);
        setAssessments(assessmentsRes.items || []);
        setLibraryItems(libraryRes.items || []);

        setSelectedPathId((current) => {
          if (current && nextTaxonomy.paths.some((x: AdminTaxonomyPath) => x.id === current)) return current;
          return nextTaxonomy.paths[0]?.id || null;
        });
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'تعذر تحميل التصنيف');
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });

    return () => c.abort();
  }, [authLoading, isAdmin, reload, user]);

  const selectedPath = useMemo(
    () => data.paths.find((x) => x.id === selectedPathId) || null,
    [data.paths, selectedPathId]
  );
  const levels = useMemo(
    () => data.levels.filter((x) => x.pathId === selectedPathId),
    [data.levels, selectedPathId]
  );
  const subjects = useMemo(
    () => data.subjects.filter((x) => x.pathId === selectedPathId),
    [data.subjects, selectedPathId]
  );
  const selectedSubject = useMemo(
    () => subjects.find((x) => x.id === selectedSubjectId) || null,
    [subjects, selectedSubjectId]
  );
  const subjectSkills = useMemo(
    () => data.skills.filter((x) => x.subjectId === selectedSubjectId),
    [data.skills, selectedSubjectId]
  );

  const filteredPaths = useMemo(() => {
    return data.paths.filter((p) => {
      const q = pathSearch.trim().toLowerCase();
      const matchesSearch = !q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q);
      const matchesStatus = pathStatusFilter === 'all' || p.status === pathStatusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [data.paths, pathSearch, pathStatusFilter]);

  const filteredSubjects = useMemo(() => {
    return subjects.filter((s) => {
      const q = subjectSearch.trim().toLowerCase();
      const matchesSearch = !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase().includes(q);
      const matchesLevel = levelFilter === 'all' || (levelFilter === 'none' ? !s.levelId : s.levelId === levelFilter);
      return matchesSearch && matchesLevel;
    });
  }, [subjects, subjectSearch, levelFilter]);

  const filteredSkills = useMemo(() => {
    return subjectSkills.filter((sk) => {
      const q = skillSearch.trim().toLowerCase();
      const matchesSearch = !q || sk.name.toLowerCase().includes(q) || sk.code.toLowerCase().includes(q);
      const matchesKind = skillKindFilter === 'all' || sk.kind === skillKindFilter;
      return matchesSearch && matchesKind;
    });
  }, [subjectSkills, skillSearch, skillKindFilter]);

  const readinessSummary = useMemo(() => {
    if (!selectedPath) return null;
    return buildPathReadinessSummary({
      pathId: selectedPath.id,
      subjects,
      courses,
    });
  }, [courses, selectedPath, subjects]);

  async function run(key: string, action: (csrf: string) => Promise<void>, success: string) {
    setPending(key);
    setError('');
    setNotice('');
    try {
      const csrf = await getCsrfToken();
      await action(csrf);
      setNotice(success);
      setReload((x) => x + 1);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تنفيذ عملية التصنيف');
      return false;
    } finally {
      setPending('');
    }
  }

  // --- Path Actions ---
  const openCreatePath = () => {
    setEditingPath(null);
    setPathForm({
      code: '',
      name: '',
      parentPathId: '',
      description: '',
      sortOrder: (data.paths.length + 1) * 10,
      color: 'indigo',
      icon: '📚',
      iconUrl: '',
      iconStyle: 'default',
      showInHome: true,
      showInNavbar: true,
      showSubjectCards: true,
      showMockExamCard: true,
      showPackageCard: true,
      stageLabel: 'اختر المرحلة الدراسية',
      stageSelection: 'optional',
    });
    setIsPathModalOpen(true);
  };

  const openEditPath = (path: AdminTaxonomyPath) => {
    setEditingPath(path);
    setPathForm({
      code: path.code,
      name: path.name,
      parentPathId: path.parentPathId || '',
      description: path.description || '',
      sortOrder: path.sortOrder || 0,
      color: path.color || 'indigo',
      icon: path.icon || '📚',
      iconUrl: path.iconUrl || '',
      iconStyle: path.iconStyle || 'default',
      showInHome: path.showInHome !== false,
      showInNavbar: path.showInNavbar !== false,
      showSubjectCards: path.showSubjectCards !== false,
      showMockExamCard: path.showMockExamCard !== false,
      showPackageCard: path.showPackageCard !== false,
      stageLabel: path.settings?.stageLabel || 'اختر المرحلة الدراسية',
      stageSelection: path.settings?.stageSelection || 'optional',
    });
    setIsPathModalOpen(true);
  };

  const savePath = async () => {
    if (!pathForm.code.trim() || !pathForm.name.trim()) {
      return setError('أدخل كود واسم المسار.');
    }
    const { stageLabel, stageSelection, ...pathFields } = pathForm;
    const payload = {
      ...pathFields,
      code: pathForm.code.trim(),
      name: pathForm.name.trim(),
      showInHome: pathForm.showInHome,
      showInNavbar: pathForm.showInNavbar,
      settings: {
        stageLabel,
        stageSelection,
      },
    };

    let saved: boolean;
    if (editingPath) {
      const { code: _code, ...patch } = payload;
      saved = await run(
        'update-path',
        (csrf) => taxonomyAdminClient.updatePath(editingPath.id, patch, csrf).then(() => undefined),
        'تم حفظ تعديلات المسار بنجاح.'
      );
    } else {
      saved = await run(
        'create-path',
        (csrf) => taxonomyAdminClient.createPath(payload, csrf).then(() => undefined),
        'تم إنشاء المسار.'
      );
    }
    if (saved) setIsPathModalOpen(false);
  };

  // --- Level Actions ---
  const openCreateLevel = () => {
    setEditingLevel(null);
    setLevelForm({
      code: '',
      name: '',
      sortOrder: (levels.length + 1) * 10,
      icon: '🎓',
      iconUrl: '',
    });
    setIsLevelModalOpen(true);
  };

  const openEditLevel = (lvl: AdminTaxonomyLevel) => {
    setEditingLevel(lvl);
    setLevelForm({
      code: lvl.code,
      name: lvl.name,
      sortOrder: lvl.sortOrder || 0,
      icon: lvl.icon || '🎓',
      iconUrl: lvl.iconUrl || '',
    });
    setIsLevelModalOpen(true);
  };

  const saveLevel = async () => {
    if (!selectedPath || !levelForm.code.trim() || !levelForm.name.trim()) {
      return setError('أدخل كود واسم المرحلة.');
    }
    let saved: boolean;
    if (editingLevel) {
      const { code: _code, ...patch } = levelForm;
      saved = await run(
        'update-level',
        (csrf) => taxonomyAdminClient.updateLevel(editingLevel.id, patch, csrf).then(() => undefined),
        'تم حفظ تعديلات المرحلة بنجاح.'
      );
    } else {
      saved = await run(
        'create-level',
        (csrf) =>
          taxonomyAdminClient.createLevel({ pathId: selectedPath.id, ...levelForm }, csrf).then(() => undefined),
        'تم إنشاء المرحلة بنجاح.'
      );
    }
    if (saved) setIsLevelModalOpen(false);
  };

  // --- Subject Actions ---
  const openCreateSubject = () => {
    setEditingSubject(null);
    setSubjectForm({
      code: '',
      name: '',
      levelId: levels[0]?.id || '',
      sortOrder: (subjects.length + 1) * 10,
      color: selectedPath?.color || 'indigo',
      icon: '📖',
      iconUrl: '',
      iconStyle: 'default',
    });
    setIsSubjectModalOpen(true);
  };

  const openEditSubject = (sub: AdminTaxonomySubject) => {
    setEditingSubject(sub);
    setSubjectForm({
      code: sub.code,
      name: sub.name,
      levelId: sub.levelId || '',
      sortOrder: sub.sortOrder || 0,
      color: sub.color || 'indigo',
      icon: sub.icon || '📖',
      iconUrl: sub.iconUrl || '',
      iconStyle: sub.iconStyle || 'default',
    });
    setIsSubjectModalOpen(true);
  };

  const saveSubject = async () => {
    if (!selectedPath || !subjectForm.code.trim() || !subjectForm.name.trim()) {
      return setError('أدخل كود واسم المادة.');
    }
    let saved: boolean;
    if (editingSubject) {
      const { code: _code, ...patch } = subjectForm;
      saved = await run(
        'update-subject',
        (csrf) => taxonomyAdminClient.updateSubject(editingSubject.id, patch, csrf).then(() => undefined),
        'تم حفظ تعديلات المادة بنجاح.'
      );
    } else {
      saved = await run(
        'create-subject',
        (csrf) =>
          taxonomyAdminClient.createSubject({ pathId: selectedPath.id, ...subjectForm }, csrf).then(() => undefined),
        'تم إنشاء المادة بنجاح.'
      );
    }
    if (saved) setIsSubjectModalOpen(false);
  };

  // --- Skill Actions ---
  const openCreateSkill = () => {
    setEditingSkill(null);
    setSkillForm({
      code: '',
      name: '',
      parentSkillId: '',
      description: '',
      kind: 'main',
      sortOrder: (subjectSkills.length + 1) * 10,
    });
    setIsSkillModalOpen(true);
  };

  const openEditSkill = (sk: AdminTaxonomySkill) => {
    setEditingSkill(sk);
    setSkillForm({
      code: sk.code,
      name: sk.name,
      parentSkillId: sk.parentSkillId || '',
      description: sk.description || '',
      kind: sk.kind || 'main',
      sortOrder: sk.sortOrder || 1,
    });
    setIsSkillModalOpen(true);
  };

  const saveSkill = async () => {
    if (!selectedSubject || !skillForm.code.trim() || !skillForm.name.trim()) {
      return setError('أدخل كود واسم المهارة.');
    }
    let saved: boolean;
    if (editingSkill) {
      const patch: {
        name: string;
        description: string;
        sortOrder: number;
        parentSkillId?: string;
      } = {
        name: skillForm.name.trim(),
        description: skillForm.description.trim(),
        sortOrder: skillForm.sortOrder,
      };
      if (skillForm.parentSkillId && skillForm.parentSkillId.trim()) {
        patch.parentSkillId = skillForm.parentSkillId.trim();
      }
      saved = await run(
        'update-skill',
        (csrf) =>
          taxonomyAdminClient
            .updateSkill(editingSkill.id, patch, csrf)
            .then(() => undefined),
        'تم حفظ تعديلات المهارة بنجاح.'
      );
    } else {
      saved = await run(
        'create-skill',
        (csrf) =>
          taxonomyAdminClient
            .createSkill(
              {
                subjectId: selectedSubject.id,
                code: skillForm.code.trim().toUpperCase(),
                name: skillForm.name.trim(),
                parentSkillId: skillForm.parentSkillId ? skillForm.parentSkillId.trim() : undefined,
                description: skillForm.description.trim(),
                kind: skillForm.kind,
                sortOrder: skillForm.sortOrder,
              },
              csrf,
            )
            .then(() => undefined),
        'تم إنشاء المهارة بنجاح.'
      );
    }
    if (saved) setIsSkillModalOpen(false);
  };

  // --- Package Actions ---
  const createPathPackage = async () => {
    if (!selectedPath || !pkgForm.code.trim() || !pkgForm.name.trim()) {
      return setError('أدخل كود واسم الباقة.');
    }
    if (pkgForm.contentTypes.length === 0) return setError('اختر نوع محتوى واحدًا على الأقل.');
    const saved = await run(
      'create-package',
      (csrf) =>
        commerceClient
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
                items: pkgForm.contentTypes.map((contentType) => (
                  {
                    scopeType: pkgForm.subjectId ? 'subject' : 'path',
                    courseId: '',
                    pathId: pkgForm.subjectId ? '' : selectedPath.id,
                    subjectId: pkgForm.subjectId,
                    contentType: contentType === 'all' ? '' : contentType,
                  }
                )),
              },
            },
            csrf
          )
          .then(() => undefined),
      'تم إنشاء باقة المسار بنجاح.'
    );
    if (saved) setIsPackageModalOpen(false);
  };

  const togglePackageVisibility = async (pkg: CommerceProduct) => {
    await run(`package-visibility-${pkg.id}`, async (csrf) => {
      const { product } = await commerceClient.product(pkg.id);
      if (!product.package?.items?.length) throw new Error('تعذر تحميل نطاق الباقة؛ لم يتم تغييرها.');
      await commerceClient.updateProduct(product, {
        code: product.code, productType: product.productType, name: product.name,
        description: product.description, status: product.status, accessMode: product.accessMode,
        priceMinor: product.priceMinor, currency: product.currency, courseId: product.courseId,
        isVisible: !product.isVisible,
        package: { packageKind: product.package.packageKind, seatCapacity: product.package.seatCapacity,
          validityDays: product.package.validityDays, items: product.package.items },
      }, csrf);
    }, pkg.isVisible ? 'تم إخفاء الباقة من العرض مع بقاء وصول المشتركين.' : 'تم إظهار الباقة للطلاب.');
  };

  // --- Status Patch ---
  async function patchStatus(type: 'path' | 'level' | 'subject' | 'skill', id: string, status: TaxonomyStatus) {
    const method =
      type === 'path'
        ? taxonomyAdminClient.updatePath
        : type === 'level'
          ? taxonomyAdminClient.updateLevel
          : type === 'subject'
            ? taxonomyAdminClient.updateSubject
            : taxonomyAdminClient.updateSkill;
    return await run(
      `status-${type}-${id}`,
      (csrf) => method(id, { status } as never, csrf).then(() => undefined),
      `تم تحديث الحالة إلى «${statusLabels[status]}».`
    );
  }

  function requestStatus(type: 'path' | 'level' | 'subject' | 'skill', id: string, name: string, status: TaxonomyStatus) {
    if (status === 'archived') {
      setError('');
      setDeleteConfirm({ open: true, type, id, name });
      return;
    }
    void patchStatus(type, id, status);
  }

  async function toggleVisibility(type: 'path' | 'level' | 'subject', id: string, isVisible?: boolean) {
    const method = type === 'path' ? taxonomyAdminClient.updatePath : type === 'level' ? taxonomyAdminClient.updateLevel : taxonomyAdminClient.updateSubject;
    const next = isVisible === false;
    await run(`visibility-${type}-${id}`, csrf => method(id, {isVisible: next}, csrf).then(() => undefined), next ? 'تم تفعيل الظهور؛ يشترط أن يكون العنصر والعناصر الأعلى منه نشطة وظاهرة.' : 'تم إخفاء العنصر من الموقع.');
  }

  // Quick Toggle Path Presentation
  async function togglePathSetting(
    key: 'showInNavbar' | 'showSubjectCards' | 'showMockExamCard' | 'showPackageCard',
    currentVal?: boolean
  ) {
    if (!selectedPath) return;
    const nextVal = currentVal === false;
    await run(
      `toggle-${key}`,
      (csrf) => taxonomyAdminClient.updatePath(selectedPath.id, { [key]: nextVal }, csrf).then(() => undefined),
      'تم تحديث إعدادات المسار.'
    );
  }

  async function createMockExam() {
    if (!selectedPath) return;
    try {
      setBusy(true);
      const csrf = await getCsrfToken();
      await assessmentClient.create({
        code: mockForm.code || `${selectedPath.code}-MOCK-${Date.now().toString().slice(-4)}`,
        ownerType: 'platform',
        ownerUserId: user?.id || '',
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
      }, csrf);
      setIsMockModalOpen(false);
      setNotice('تم إنشاء الاختبار المحاكي بنجاح');
      setReload((r) => r + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إنشاء الاختبار المحاكي');
    } finally {
      setBusy(false);
    }
  }

  async function createLibraryItem() {
    if (!selectedPath || !selectedSubject) return;
    try {
      setBusy(true);
      const csrf = await getCsrfToken();
      await contentClient.createLibraryItem({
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
      }, csrf);
      setIsLibraryModalOpen(false);
      setNotice('تمت إضافة الملف إلى مكتبة المادة بنجاح');
      setReload((r) => r + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر إضافة الملف للمكتبة');
    } finally {
      setBusy(false);
    }
  }

  async function archiveDeleteTarget() {
    if (!deleteConfirm) return;
    const typeLabel = taxonomyDeleteTypeLabel(deleteConfirm.type);
    if (taxonomyConfirmInFlight.current) return;
    taxonomyConfirmInFlight.current = true;
    try {
      const target = deleteConfirm;
      const saved = await patchStatus(target.type, target.id, 'archived');
      if (saved) {
        setDeleteConfirm(null);
        setNotice(`تمت أرشفة ${typeLabel} بنجاح`);
      }
    } finally {
      taxonomyConfirmInFlight.current = false;
    }
  }

  async function confirmDeleteTarget() {
    if (!deleteConfirm) return;
    const typeLabel = taxonomyDeleteTypeLabel(deleteConfirm.type);
    if (taxonomyConfirmInFlight.current) return;
    taxonomyConfirmInFlight.current = true;
    try {
    const target = deleteConfirm;
    if (target.action === 'delete') {
      const saved = await run(`delete-${target.type}-${target.id}`, (csrf) => taxonomyAdminClient.deleteRecord(target.type as 'path' | 'level' | 'subject' | 'skill', target.id, csrf).then(() => undefined), `تم حذف ${typeLabel} نهائيًا.`);
      if (saved) {
        setDeleteConfirm(null);
        if (target.type === 'subject') setSelectedSubjectId(null);
      }
      return;
    }
    const saved = await patchStatus(target.type, target.id, 'archived');
    if (saved) {
      setDeleteConfirm(null);
      setNotice(`تمت أرشفة ${typeLabel} بنجاح`);
    }
    } finally {
      taxonomyConfirmInFlight.current = false;
    }
  }

  function cancelDeleteDialog() {
    setError('');
    setDeleteConfirm(null);
  }

  return {
    data,
    setData,
    busy,
    setBusy,
    pending,
    setPending,
    error,
    setError,
    notice,
    setNotice,
    reload,
    setReload,
    selectedPathId,
    setSelectedPathId,
    selectedSubjectId,
    setSelectedSubjectId,
    pathTab,
    setPathTab,
    subjectTab,
    setSubjectTab,
    isPathModalOpen,
    setIsPathModalOpen,
    editingPath,
    setEditingPath,
    pathForm,
    setPathForm,
    isLevelModalOpen,
    setIsLevelModalOpen,
    editingLevel,
    setEditingLevel,
    levelForm,
    setLevelForm,
    isSubjectModalOpen,
    setIsSubjectModalOpen,
    editingSubject,
    setEditingSubject,
    subjectForm,
    setSubjectForm,
    isPackageModalOpen,
    setIsPackageModalOpen,
    pkgForm,
    setPkgForm,
    isSkillModalOpen,
    setIsSkillModalOpen,
    editingSkill,
    setEditingSkill,
    skillForm,
    setSkillForm,
    courses,
    setCourses,
    packages,
    setPackages,
    assessments,
    setAssessments,
    libraryItems,
    setLibraryItems,
    mockExamSearch,
    setMockExamSearch,
    isMockModalOpen,
    setIsMockModalOpen,
    mockForm,
    setMockForm,
    librarySearch,
    setLibrarySearch,
    isLibraryModalOpen,
    setIsLibraryModalOpen,
    libraryForm,
    setLibraryForm,
    deleteConfirm,
    setDeleteConfirm,
    pathSearch,
    setPathSearch,
    pathStatusFilter,
    setPathStatusFilter,
    subjectSearch,
    setSubjectSearch,
    levelFilter,
    setLevelFilter,
    skillSearch,
    setSkillSearch,
    skillKindFilter,
    setSkillKindFilter,
    foundationTopics,
    setFoundationTopics,
    foundationLoading,
    setFoundationLoading,
    foundationSearch,
    setFoundationSearch,
    editingFoundationTopicId,
    setEditingFoundationTopicId,
    isCreatingFoundationTopic,
    setIsCreatingFoundationTopic,
    foundationParentTopicId,
    setFoundationParentTopicId,
    expandedFoundationTopics,
    setExpandedFoundationTopics,
    initialUrlState,
    foundationRequest,
    taxonomyConfirmInFlight,
    foundationScope,
    loadSubjectFoundation,
    isAdmin,
    selectedPath,
    levels,
    subjects,
    selectedSubject,
    subjectSkills,
    filteredPaths,
    filteredSubjects,
    filteredSkills,
    readinessSummary,
    openCreatePath,
    openEditPath,
    savePath,
    openCreateLevel,
    openEditLevel,
    saveLevel,
    openCreateSubject,
    openEditSubject,
    saveSubject,
    openCreateSkill,
    openEditSkill,
    saveSkill,
    createPathPackage,
    togglePackageVisibility,
    run,
    patchStatus,
    requestStatus,
    toggleVisibility,
    togglePathSetting,
    createMockExam,
    createLibraryItem,
    archiveDeleteTarget,
    confirmDeleteTarget,
    cancelDeleteDialog,
    user,
    authLoading,
    getCsrfToken
  };
}
