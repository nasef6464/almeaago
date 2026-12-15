import React, { useEffect, useState, useMemo, useRef } from 'react';
import { AiExamGeneratorModal, type AiExamGeneratorResult } from '../../assessment/components/AiExamGeneratorModal';
import { assessmentClient } from '../../assessment/api/assessment-client';
import type { QuestionSummary as AssessmentBankQuestion } from '../../assessment/api/assessment-types';
import { useAuth } from '../../auth/state/AuthProvider';
import { contentClient } from '../../content/api/content-client';
import type { TaxonomyPath, TaxonomySkill, TaxonomySubject } from '../../content/api/content-types';
import { questionBankClient } from '../../questionbank/api/questionbank-client';
import { mapAssessmentSummary, resolveTeacherComposeScope, workflowActionFor } from './supervisorTestsManagerLogic';
import { AssessmentPrintView, type PrintVariant } from '../../assessment/components/AssessmentPrintView';
import { dedupeResultRows } from './supervisorResults';
import {
  Activity, AlertTriangle, ArrowRight, Award, BarChart, BarChart3, Bell,
  CheckCircle, CheckCircle2, ClipboardList, Clock, Copy, Download, Dumbbell,
  Edit2, Eye, FileText, HelpCircle, Layers, Loader2, PlayCircle, Plus,
  RefreshCw, Search, Sparkles, Target, Trash2, Users, X, XCircle,
  BookOpen, ChevronRight, Filter, LayoutGrid, ListFilter, RotateCcw,
  GraduationCap, Building2, SlidersHorizontal
} from 'lucide-react';

const createUuid = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

const parseEndOfDayISO = (dateStr: string): string | null => {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (match) {
    const localEnd = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999);
    if (!Number.isNaN(localEnd.getTime())) {
      return localEnd.toISOString();
    }
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

export interface AssessmentItem {
  id: string;
  code: string;
  title: string;
  pathId?: string;
  pathName?: string;
  subjectId?: string;
  subjectName?: string;
  gradeName?: string;
  className?: string;
  kind: 'normal' | 'mock' | 'drill' | string;
  workflowStatus: string;
  revision?: number;
  isPublished: boolean;
  durationMinutes?: number;
  totalQuestions?: number;
  targetClassNames?: string[];
  targetGroupIds?: string[];
  targetUserIds?: string[];
  dueDate?: string;
  stats?: {
    participantsCount: number;
    totalTargetStudents: number;
    participationRate: number;
    avgScore: number | null;
    highestScore?: number;
    lowestScore?: number;
  };
  sampleQuestions?: Array<{
    id: string;
    number: number;
    skill: string;
    text: string;
    options: string[];
    correctIndex: number;
    successRate: number;
  }>;
}

interface SupervisorTestsManagerProps {
  schoolId?: string;
  classes?: Array<{ id: string; name: string }>;
  students?: Array<{ id: string; name: string; className: string }>;
  onAssignToStudent?: (studentId: string, testId: string) => void;
  roleMode?: 'supervisor' | 'teacher' | 'director';
  // Teacher mode only: teaching assignments whose subjectId bounds every
  // path/subject option and picker request. The server still enforces scope.
  teacherAssignments?: Array<{ subjectId?: string | null }>;
}

export const SupervisorTestsManager: React.FC<SupervisorTestsManagerProps> = ({
  schoolId,
  classes = [],
  students = [],
  onAssignToStudent,
  roleMode = 'supervisor',
  teacherAssignments = [],
}) => {
  const { user } = useAuth();
  // Teacher school-list rows are metadata only: Get/workflow deny school ownership.
  const schoolListReadOnly = roleMode === 'teacher';
  const [assessments, setAssessments] = useState<AssessmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  // Multi-Dimensional Filter States
  const [tabFilter, setTabFilter] = useState<'all' | 'drill' | 'test' | 'mock'>('all');
  const [pathFilter, setPathFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [gradeFilter, setGradeFilter] = useState<string>('all');
  const [classFilter, setClassFilter] = useState<string>('all');
  const [scoreFilter, setScoreFilter] = useState<'all' | 'weak' | 'average' | 'strong'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'approved' | 'rejected'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');

  // Modals
  const [assignQuiz, setAssignQuiz] = useState<AssessmentItem | null>(null);
  const [previewQuiz, setPreviewQuiz] = useState<AssessmentItem | null>(null);
  const [printQuiz, setPrintQuiz] = useState<{ quiz: AssessmentItem; variant: PrintVariant } | null>(null);
  const [resultsQuiz, setResultsQuiz] = useState<AssessmentItem | null>(null);
  const [resultRows, setResultRows] = useState<Array<{studentId:string;studentName:string;className:string;status:string;score:number|null;passed:boolean|null;attemptCount:number;submittedAt:string|null}>>([]);
  const [resultSummary, setResultSummary] = useState<{targetCount:number;submittedCount:number;participationRate:number;averageScore:number|null}|null>(null);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsError, setResultsError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [composeModalOpen, setComposeModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);

  // Compose State
  const [taxonomyPaths, setTaxonomyPaths] = useState<TaxonomyPath[]>([]);
  const [taxonomySubjects, setTaxonomySubjects] = useState<TaxonomySubject[]>([]);
  const [taxonomySkills, setTaxonomySkills] = useState<TaxonomySkill[]>([]);
  const [taxonomyLoading, setTaxonomyLoading] = useState(false);
  const [composePathId, setComposePathId] = useState('');
  const [composeSubjectId, setComposeSubjectId] = useState('');
  const [composeCount, setComposeCount] = useState(15);
  const [composeDuration, setComposeDuration] = useState(45);
  const [composeDifficulty, setComposeDifficulty] = useState<'all' | 'easy' | 'medium' | 'hard'>('all');
  const [composeTitle, setComposeTitle] = useState(
    roleMode === 'teacher' ? 'اختبار صفي مقترح من معلم المادة' : 'اختبار تشخيصي مقترح من المشرف التربوي'
  );
  const [composeKind, setComposeKind] = useState<'normal' | 'mock' | 'drill'>('normal');
  const [composeTargetClass, setComposeTargetClass] = useState<string>('all');
  const [availableComposeQuestions, setAvailableComposeQuestions] = useState<AssessmentBankQuestion[]>([]);
  const [selectedComposeQuestionIds, setSelectedComposeQuestionIds] = useState<string[]>([]);
  const [composeQuestionsLoading, setComposeQuestionsLoading] = useState(false);
  const [composeError, setComposeError] = useState('');
  const [savingCompose, setSavingCompose] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [workflowBusyId, setWorkflowBusyId] = useState('');
  const [workflowConfirm, setWorkflowConfirm] = useState<AssessmentItem | null>(null);

  // Teacher mode: options/defaults come from the teaching assignments only,
  // never from the first taxonomy entry (which the server rightly rejects).
  const teacherScope = useMemo(
    () => resolveTeacherComposeScope(teacherAssignments, taxonomyPaths, taxonomySubjects),
    [teacherAssignments, taxonomyPaths, taxonomySubjects],
  );
  const pathOptions = roleMode === 'teacher' ? teacherScope.pathOptions : taxonomyPaths;
  const subjectOptions = roleMode === 'teacher' ? teacherScope.subjectOptions : taxonomySubjects;
  const teacherHasNoAssignment =
    roleMode === 'teacher' && taxonomySubjects.length > 0 && !teacherScope.hasAssignment;

  // Assignment Modal Form State
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState('');
  const [maxAttempts, setMaxAttempts] = useState<number>(2);
  const [message, setMessage] = useState('');
  const [savingAssign, setSavingAssign] = useState(false);
  const assigningRef = useRef(false);
  const previewControllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    previewControllerRef.current?.abort();
  }, []);

  useEffect(() => {
    if (roleMode === 'teacher' && !schoolId) {
      setAssessments([]);
      setError('');
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    const fetchAssessments = async () => {
      setLoading(true);
      setError('');
      setAssessments([]);
      try {
        const params = new URLSearchParams({ limit: '100' });
        if (roleMode === 'teacher' && schoolId) {
          params.set('ownerSchoolId', schoolId);
        } else if (roleMode !== 'teacher' && schoolId) {
          params.set('schoolId', schoolId);
        }
        const res = await fetch(`/api/v1/assessments?${params.toString()}`, {
          credentials: 'include',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('تعذر تحميل قائمة الاختبارات');
        const data = await res.json();
        if (controller.signal.aborted) return;
        const items: AssessmentItem[] = (data.items || []).map((it: any) => mapAssessmentSummary(it));
        setAssessments(items);
        // One bounded batch request fills card participation/average for the
        // whole page, scoped server-side to this role's classes.
        if (items.length > 0) {
          try {
            const summaryRes = await fetch(
              `/api/v1/assessments/result-summaries?ids=${items.map((it) => it.id).join(',')}`,
              { credentials: 'include', headers: { Accept: 'application/json' }, signal: controller.signal },
            );
            if (summaryRes.ok && !controller.signal.aborted) {
              const summaryData = await summaryRes.json();
              const byId = new Map<string, any>((summaryData.items || []).map((row: any) => [row.assessmentId, row]));
              setAssessments((prev) => prev.map((it) => {
                const row = byId.get(it.id);
                if (!row || !row.targetCount) return it;
                return {
                  ...it,
                  stats: {
                    participantsCount: row.submittedCount,
                    totalTargetStudents: row.targetCount,
                    participationRate: row.participationRate,
                    avgScore: row.averageScore ?? null,
                    highestScore: row.highestScore ?? undefined,
                    lowestScore: row.lowestScore ?? undefined,
                  },
                };
              }));
            }
          } catch {
            // Cards keep their unavailable state if summaries cannot load.
          }
        }
      } catch (err: any) {
        if (controller.signal.aborted) return;
        setAssessments([]);
        setError(err instanceof Error ? err.message : 'تعذر تحميل قائمة الاختبارات');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    void fetchAssessments();
    return () => controller.abort();
  }, [roleMode, schoolId, reloadTick]);

  useEffect(() => {
    const controller = new AbortController();
    contentClient
      .taxonomyCore(controller.signal)
      .then((core) => {
        if (controller.signal.aborted) return;
        setTaxonomyPaths(core.paths || []);
        setTaxonomySubjects(core.subjects || []);
        if (roleMode !== 'teacher') {
          setComposePathId((prev) => prev || core.paths?.[0]?.id || '');
        }
      })
      .catch(() => {
        // filter dropdowns remain usable with empty taxonomy
      });
    return () => controller.abort();
  }, [roleMode]);

  useEffect(() => {
    if (!composeModalOpen && !aiModalOpen) return;
    if (taxonomyPaths.length > 0 && taxonomySubjects.length > 0 && taxonomySkills.length > 0) return;
    const controller = new AbortController();
    setTaxonomyLoading(true);
    contentClient
      .taxonomyFull(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setTaxonomyPaths(res.paths || []);
        setTaxonomySubjects(res.subjects || []);
        setTaxonomySkills(res.skills || []);
        if (roleMode !== 'teacher' && !composePathId && res.paths?.[0]?.id) {
          setComposePathId(res.paths[0].id);
        }
      })
      .catch(async () => {
        if (controller.signal.aborted) return;
        try {
          const core = await contentClient.taxonomyCore(controller.signal);
          if (controller.signal.aborted) return;
          setTaxonomyPaths(core.paths || []);
          setTaxonomySubjects(core.subjects || []);
          if (roleMode !== 'teacher' && !composePathId && core.paths?.[0]?.id) {
            setComposePathId(core.paths[0].id);
          }
        } catch {
          // handled gracefully in compose modal
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setTaxonomyLoading(false);
      });
    return () => controller.abort();
  }, [composeModalOpen, aiModalOpen, taxonomyPaths.length, taxonomySubjects.length, taxonomySkills.length, composePathId, roleMode]);

  const composeFilteredSubjects = useMemo(
    () => subjectOptions.filter((s) => !composePathId || s.pathId === composePathId),
    [subjectOptions, composePathId],
  );

  // Teacher default is the first assignment; correct any stale selection
  // (e.g. after switching school) back inside the assigned scope.
  useEffect(() => {
    if (roleMode !== 'teacher' || !teacherScope.hasAssignment) return;
    const valid = teacherScope.subjectOptions.some(
      (subject) => subject.id === composeSubjectId && subject.pathId === composePathId,
    );
    if (!valid) {
      setComposePathId(teacherScope.defaultPathId);
      setComposeSubjectId(teacherScope.defaultSubjectId);
    }
  }, [roleMode, teacherScope, composePathId, composeSubjectId]);

  useEffect(() => {
    if (composeFilteredSubjects.length > 0 && !composeFilteredSubjects.some((s) => s.id === composeSubjectId)) {
      setComposeSubjectId(composeFilteredSubjects[0].id);
    }
  }, [composeFilteredSubjects, composeSubjectId]);

  useEffect(() => {
    if (!composeModalOpen || !composePathId || !composeSubjectId) {
      setAvailableComposeQuestions([]);
      setSelectedComposeQuestionIds([]);
      return;
    }
    if (
      roleMode === 'teacher' &&
      !teacherScope.subjectOptions.some((subject) => subject.id === composeSubjectId && subject.pathId === composePathId)
    ) {
      // Never ask the picker for a subject outside the assignment.
      setAvailableComposeQuestions([]);
      setSelectedComposeQuestionIds([]);
      return;
    }
    const controller = new AbortController();
    setComposeQuestionsLoading(true);
    setComposeError('');
    assessmentClient
      .questions(
        composePathId,
        composeSubjectId,
        '',
        composeDifficulty === 'all' ? undefined : composeDifficulty,
        50,
        controller.signal,
        1,
        undefined,
        roleMode !== 'teacher' ? schoolId : undefined,
      )
      .then((page) => {
        if (controller.signal.aborted) return;
        const items = page.items || [];
        setAvailableComposeQuestions(items);
        setSelectedComposeQuestionIds(items.slice(0, composeCount).map((q) => q.id));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setAvailableComposeQuestions([]);
        setSelectedComposeQuestionIds([]);
        setComposeError(err instanceof Error ? err.message : 'تعذر تحميل الأسئلة المعتمدة.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setComposeQuestionsLoading(false);
      });
    return () => controller.abort();
  }, [composeModalOpen, composePathId, composeSubjectId, composeDifficulty, composeCount, roleMode, schoolId, teacherScope]);

  const gradeOptions = useMemo(
    () => Array.from(new Set(assessments.map((a) => a.gradeName).filter((g): g is string => Boolean(g)))),
    [assessments],
  );

  // Comprehensive Multi-Dimensional Filtering Logic
  const filtered = useMemo(() => {
    return assessments.filter((q) => {
      // 1. Kind / Tab filter
      if (tabFilter === 'mock' && q.kind !== 'mock' && !q.title.includes('محاكي')) return false;
      if (tabFilter === 'drill' && q.kind !== 'drill' && !q.title.includes('تدريب')) return false;
      if (tabFilter === 'test' && q.kind !== 'normal' && !q.title.includes('اختبار') && (q.kind === 'mock' || q.kind === 'drill')) return false;

      // 2. Path filter
      if (pathFilter !== 'all') {
        const selectedPath = taxonomyPaths.find((p) => p.id === pathFilter);
        const matchesId = q.pathId === pathFilter;
        const matchesName = selectedPath
          ? (q.pathName || '').includes(selectedPath.name) || q.title.includes(selectedPath.name)
          : (q.pathName || '').includes(pathFilter) || q.title.includes(pathFilter);
        if (!matchesId && !matchesName) return false;
      }

      // 3. Subject filter
      if (subjectFilter !== 'all') {
        const selectedSubject = taxonomySubjects.find((s) => s.id === subjectFilter);
        const matchesId = q.subjectId === subjectFilter;
        const sName = (q.subjectName || '').toLowerCase();
        const sTitle = q.title.toLowerCase();
        const sf = (selectedSubject?.name || subjectFilter).toLowerCase();
        if (!matchesId && !sName.includes(sf) && !sTitle.includes(sf)) return false;
      }

      // 4. Grade filter
      if (gradeFilter !== 'all') {
        const gName = (q.gradeName || '').toLowerCase();
        const gTitle = q.title.toLowerCase();
        const gf = gradeFilter.toLowerCase();
        if (!gName.includes(gf) && !gTitle.includes(gf)) return false;
      }

      // 5. Class filter
      if (classFilter !== 'all') {
        const targetClass = classes.find((c) => c.id === classFilter);
        const matchById = q.targetGroupIds?.includes(classFilter);
        const matchByName = targetClass && (q.className?.includes(targetClass.name) || q.title.includes(targetClass.name));
        if (!matchById && !matchByName && q.className !== classFilter) return false;
      }

      // 6. Performance Score filter
      const avg = q.stats?.avgScore;
      if (scoreFilter !== 'all' && avg == null) return false;
      const score = avg ?? 0;
      if (scoreFilter === 'weak' && score >= 60) return false;
      if (scoreFilter === 'average' && (score < 60 || score >= 75)) return false;
      if (scoreFilter === 'strong' && score < 75) return false;

      // 7. Workflow Status filter
      if (statusFilter !== 'all' && q.workflowStatus !== statusFilter) return false;

      // 8. Search query
      if (searchQuery.trim()) {
        const query = searchQuery.trim().toLowerCase();
        const matchTitle = q.title.toLowerCase().includes(query);
        const matchCode = q.code.toLowerCase().includes(query);
        const matchSubject = (q.subjectName || '').toLowerCase().includes(query);
        const matchPath = (q.pathName || '').toLowerCase().includes(query);
        const matchClass = (q.className || '').toLowerCase().includes(query);
        const matchGrade = (q.gradeName || '').toLowerCase().includes(query);
        if (!matchTitle && !matchCode && !matchSubject && !matchPath && !matchClass && !matchGrade) return false;
      }

      return true;
    });
  }, [assessments, tabFilter, pathFilter, subjectFilter, gradeFilter, classFilter, scoreFilter, statusFilter, searchQuery, classes, taxonomyPaths, taxonomySubjects]);

  // Overall Stats
  const stats = useMemo(() => {
    const withStats = assessments.filter((a) => a.stats);
    const target = withStats.reduce((sum, a) => sum + (a.stats?.totalTargetStudents || 0), 0);
    const participants = withStats.reduce((sum, a) => sum + (a.stats?.participantsCount || 0), 0);
    const scored = withStats.filter((a) => a.stats?.avgScore != null);
    const scoredParticipants = scored.reduce((sum, a) => sum + (a.stats?.participantsCount || 0), 0);
    return {
      total: assessments.length,
      participationRate: target > 0 ? Math.round((participants * 10000) / target) / 100 : null,
      avgScore: scoredParticipants > 0
        ? Math.round((scored.reduce((sum, a) => sum + (a.stats?.avgScore || 0) * (a.stats?.participantsCount || 0), 0) * 100) / scoredParticipants) / 100
        : null,
      needsIntervention: scored.filter((a) => (a.stats?.avgScore || 0) < 65).length,
      hasStats: withStats.length > 0,
    };
  }, [assessments]);

  // Reset Filters
  const resetFilters = () => {
    setTabFilter('all');
    setPathFilter('all');
    setSubjectFilter('all');
    setGradeFilter('all');
    setClassFilter('all');
    setScoreFilter('all');
    setStatusFilter('all');
    setSearchQuery('');
  };

  const hasActiveFilters =
    tabFilter !== 'all' ||
    pathFilter !== 'all' ||
    subjectFilter !== 'all' ||
    gradeFilter !== 'all' ||
    classFilter !== 'all' ||
    scoreFilter !== 'all' ||
    statusFilter !== 'all' ||
    searchQuery.trim() !== '';

  const getCsrf = async () => {
    try {
      const res = await fetch('/api/v1/auth/csrf', { credentials: 'include' });
      if (res.ok) {
        const d = await res.json();
        return d.csrfToken || '';
      }
    } catch {}
    return '';
  };

  // Explicit, confirmed workflow step: the status badge is display-only,
  // draft/rejected only rise to pending review, and approving publishes.
  const runWorkflowAction = async (quiz: AssessmentItem) => {
    const action = workflowActionFor(quiz.workflowStatus);
    if (!action || workflowBusyId) return;
    if (schoolListReadOnly) {
      setFeedback('تعديل اعتماد اختبارات المدرسة من صلاحيات الإدارة.');
      setWorkflowConfirm(null);
      return;
    }
    setWorkflowBusyId(quiz.id);
    setFeedback('');
    try {
      const csrf = await getCsrf();
      if (!csrf) throw new Error('تعذر التحقق من الجلسة؛ حاول تسجيل الدخول مجددًا.');
      const rev = quiz.revision || 1;
      const result = await assessmentClient.workflow(
        quiz.id,
        rev,
        action.nextStatus,
        action.buttonLabel,
        csrf,
      );
      if (action.publish) {
        await assessmentClient.publication(quiz.id, result.assessment.revision || rev + 1, true, csrf);
      }
      setFeedback(`✅ ${action.successText(quiz.title)}`);
      setWorkflowConfirm(null);
      setReloadTick((t) => t + 1);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر تحديث حالة الاعتماد.');
    } finally {
      setWorkflowBusyId('');
    }
  };

  const workflowStatusBadge = (quiz: AssessmentItem) => (
    <span
      data-testid="workflow-status-badge"
      className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-black border ${
        quiz.workflowStatus === 'approved'
          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
          : quiz.workflowStatus === 'pending_review'
            ? 'bg-amber-50 text-amber-700 border-amber-200'
            : quiz.workflowStatus === 'draft'
              ? 'bg-slate-50 text-slate-700 border-slate-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
      }`}
    >
      {quiz.workflowStatus === 'approved'
        ? 'معتمد'
        : quiz.workflowStatus === 'pending_review'
          ? 'قيد المراجعة'
          : quiz.workflowStatus === 'draft'
            ? 'مسودة'
            : 'مرفوض'}
    </span>
  );

  const workflowActionButton = (quiz: AssessmentItem) => {
    const action = workflowActionFor(quiz.workflowStatus);
    if (!action || schoolListReadOnly) return null;
    return (
      <button
        type="button"
        onClick={() => setWorkflowConfirm(quiz)}
        disabled={workflowBusyId === quiz.id}
        className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[10px] font-black text-indigo-700 transition-colors hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {workflowBusyId === quiz.id ? 'جارٍ التنفيذ…' : action.buttonLabel}
      </button>
    );
  };

  const handleOpenPreview = async (quiz: AssessmentItem) => {
    if (schoolListReadOnly) {
      setFeedback('تفاصيل وأسئلة اختبار المدرسة من صلاحيات الإدارة.');
      return;
    }
    previewControllerRef.current?.abort();
    const controller = new AbortController();
    previewControllerRef.current = controller;
    setPreviewLoading(true);
    setFeedback('');
    try {
      const { assessment } = await assessmentClient.get(quiz.id, controller.signal);
      if (controller.signal.aborted) return;
      const qPlacements = assessment.questions.slice(0, 5);
      const sampleQuestions = await Promise.all(
        qPlacements.map(async (placement, idx) => {
          try {
            const { question } = await questionBankClient.get(placement.questionId, controller.signal);
            return {
              id: placement.questionId,
              number: idx + 1,
              skill: question.difficulty || 'معتمد',
              text: question.text || question.version?.text || 'سؤال مصور',
              options: question.options.map((opt) => opt.text || `خيار ${opt.index + 1}`),
              correctIndex: question.version?.correctOptionIndex ?? -1,
              successRate: 0,
            };
          } catch {
            if (controller.signal.aborted) {
              throw new DOMException('Aborted', 'AbortError');
            }
            try {
              const { question } = await questionBankClient.getApprovedQuestionPreview(placement.questionId, controller.signal);
              return {
                id: placement.questionId,
                number: idx + 1,
                skill: question.difficulty || 'معتمد',
                text: question.text || 'سؤال مصور',
                options: question.options.map((opt, optIdx) => opt.text || question.embeddedOptionTexts?.[optIdx] || `خيار ${opt.index + 1}`),
                correctIndex: -1,
                successRate: 0,
              };
            } catch {
              if (controller.signal.aborted) {
                throw new DOMException('Aborted', 'AbortError');
              }
              return {
                id: placement.questionId,
                number: idx + 1,
                skill: 'معتمد',
                text: `سؤال #${placement.questionId}`,
                options: [],
                correctIndex: -1,
                successRate: 0,
              };
            }
          }
        }),
      );
      if (controller.signal.aborted) return;
      setPreviewQuiz({
        ...quiz,
        durationMinutes:
          assessment.version?.timeLimitSeconds != null
            ? Math.ceil(assessment.version.timeLimitSeconds / 60)
            : quiz.durationMinutes,
        totalQuestions: assessment.questions.length,
        sampleQuestions,
      });
    } catch (err) {
      if (controller.signal.aborted) return;
      setFeedback(err instanceof Error ? err.message : 'تعذر تحميل تفاصيل الاختبار للمعاينة.');
    } finally {
      if (previewControllerRef.current === controller) {
        setPreviewLoading(false);
      }
    }
  };

  const handleComposeSave = async () => {
    if (savingCompose) return;
    setComposeError('');
    if (!composeTitle.trim() || composeTitle.trim().length < 2) {
      setComposeError('أدخل عنوانًا صالحًا للاختبار.');
      return;
    }
    if (roleMode !== 'teacher' && !schoolId) {
      setComposeError('يرجى تحديد المدرسة أولاً.');
      return;
    }
    if (teacherHasNoAssignment) {
      setComposeError('لا يوجد إسناد مادة لحسابك في هذه المدرسة؛ تواصل مع إدارة المدرسة لإسناد مادة إليك أولًا.');
      return;
    }
    if (!composePathId || !composeSubjectId) {
      setComposeError('اختر المسار والمادة الدراسية.');
      return;
    }
    if (
      roleMode === 'teacher' &&
      !teacherScope.subjectOptions.some((subject) => subject.id === composeSubjectId && subject.pathId === composePathId)
    ) {
      setComposeError('المادة المختارة خارج إسنادك في هذه المدرسة؛ اختر مادة مسندة إليك.');
      return;
    }
    if (selectedComposeQuestionIds.length === 0) {
      setComposeError('اختر سؤالًا معتمدًا واحدًا على الأقل من بنك الأسئلة.');
      return;
    }
    setSavingCompose(true);
    let createdId = '';
    let activeCsrf = '';
    try {
      const csrf = await getCsrf();
      if (!csrf) throw new Error('تعذر التحقق من الجلسة؛ حاول تسجيل الدخول مجددًا.');
      activeCsrf = csrf;
      const isMock = composeKind === 'mock' && roleMode !== 'teacher';
      const selectedQuestions = selectedComposeQuestionIds
        .map((id) => availableComposeQuestions.find((q) => q.id === id))
        .filter((q): q is AssessmentBankQuestion => Boolean(q));
      const sectionId = isMock ? createUuid() : '';
      const createdRes = await assessmentClient.create(
        {
          code: `${roleMode === 'teacher' ? 'TCH' : 'SUP'}-${Date.now().toString(36).toUpperCase()}`,
          ownerType: roleMode === 'teacher' ? 'teacher' : 'school',
          ownerUserId: roleMode === 'teacher' ? (user?.id || '') : '',
          ownerSchoolId: roleMode === 'teacher' ? '' : (schoolId || ''),
          assignedTeacherId: roleMode === 'teacher' ? (user?.id || '') : '',
          isVisible: roleMode !== 'teacher',
          version: {
            version: 1,
            accessType: 'private',
            title: composeTitle.trim(),
            description: '',
            pathId: composePathId,
            subjectId: isMock ? '' : composeSubjectId,
            kind: isMock ? 'mock' : 'normal',
            normalMode: isMock ? '' : composeKind === 'drill' ? 'practice' : 'exam',
            showExplanations: true,
            showAnswers: true,
            showResultsReport: true,
            returnToSourceOnFinish: true,
            maxAttempts: 2,
            passingScore: 60,
            timeLimitSeconds: composeDuration > 0 ? composeDuration * 60 : null,
            randomizeQuestions: true,
            randomizeOptions: false,
            showProgressBar: true,
            requireAnswerBeforeNext: false,
            allowQuestionReview: true,
            optionLayout: 'auto',
            mockCategory: isMock ? 'qudrat' : '',
            mockTargetScore: isMock ? 80 : null,
            mockStrictSectionLock: isMock ? false : null,
            mockPresentationMode: isMock ? 'flexible' : '',
            presentation: {},
            revisionNote: 'إنشاء من مدير الاختبارات',
          },
          sections: isMock
            ? [
                {
                  id: sectionId,
                  title: composeTitle.trim(),
                  subjectId: composeSubjectId,
                  sortOrder: 0,
                  timeLimitSeconds: composeDuration > 0 ? composeDuration * 60 : null,
                  domain: 'general',
                  strictLock: false,
                },
              ]
            : [],
          questions: selectedQuestions.map((q, idx) => ({
            questionId: q.id,
            questionVersion: q.currentVersion || 1,
            sectionId: isMock ? sectionId : '',
            sortOrder: idx,
            points: 1,
          })),
        },
        csrf,
      );

      let rev = createdRes.assessment.revision || 1;
      createdId = createdRes.assessment.id;
      if (roleMode === 'teacher') {
        await assessmentClient.workflow(createdId, rev, 'pending_review', 'رفع مسودة المعلم للمراجعة', csrf);
        setFeedback(`✅ تم حفظ "${composeTitle.trim()}" في الخادم وإرساله للمراجعة.`);
      } else {
        const pendingRes = await assessmentClient.workflow(createdId, rev, 'pending_review', 'رفع للاعتماد المدرسي', csrf);
        rev = pendingRes.assessment.revision || rev + 1;
        const approvedRes = await assessmentClient.workflow(createdId, rev, 'approved', 'اعتماد المدرسة', csrf);
        rev = approvedRes.assessment.revision || rev + 1;
        await assessmentClient.publication(createdId, rev, true, csrf);
        if (composeTargetClass !== 'all' && schoolId) {
          const assignRes = await fetch(`/api/v1/assessments/${encodeURIComponent(createdId)}/assignments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
            credentials: 'include',
            body: JSON.stringify({
              schoolId,
              classIds: [composeTargetClass],
              userIds: [],
              supervisorMessage: '',
              opensAt: new Date().toISOString(),
              closesAt: null,
              maxAttemptsOverride: 2,
            }),
          });
          if (!assignRes.ok) {
            const body = await assignRes.json().catch(() => ({}));
            throw new Error(body?.message || 'تم إنشاء الاختبار لكن تعذر توجيهه للفصل المحدد.');
          }
        }
        setFeedback(`✅ تم إنشاء واعتماد ونشر "${composeTitle.trim()}" في الخادم بنجاح.`);
      }

      setComposeModalOpen(false);
      setReloadTick((t) => t + 1);
    } catch (err) {
      if (createdId) {
        let rolledBack = false;
        if (roleMode === 'teacher' && activeCsrf) {
          try {
            await assessmentClient.deleteAssessment(createdId, activeCsrf);
            rolledBack = true;
          } catch {
            rolledBack = false;
          }
        }
        if (!rolledBack) {
          setReloadTick((t) => t + 1);
        }
      }
      setComposeError(err instanceof Error ? err.message : 'تعذر إنشاء الاختبار في الخادم.');
    } finally {
      setSavingCompose(false);
    }
  };

  const handleAiCreated = async ({ title, targetPath, questions }: AiExamGeneratorResult) => {
    if (roleMode !== 'teacher' && !schoolId) {
      throw new Error('يرجى تحديد المدرسة قبل حفظ الاختبار.');
    }
    const csrf = await getCsrf();
    if (!csrf) throw new Error('تعذر التحقق من الجلسة؛ حاول تسجيل الدخول مجددًا.');

    let full = { paths: taxonomyPaths, subjects: taxonomySubjects, skills: taxonomySkills };
    if (full.paths.length === 0 || full.subjects.length === 0 || full.skills.length === 0) {
      full = await contentClient.taxonomyFull();
      setTaxonomyPaths(full.paths || []);
      setTaxonomySubjects(full.subjects || []);
      setTaxonomySkills(full.skills || []);
    }

    const matchedPath =
      full.paths.find(
        (p) =>
          (targetPath === 'qudrat' && (p.code.toLowerCase().includes('qud') || p.name.includes('القدرات'))) ||
          (targetPath === 'tahsili' && (p.code.toLowerCase().includes('tah') || p.name.includes('التحصيلي'))) ||
          (targetPath === 'nafis' && (p.code.toLowerCase().includes('naf') || p.name.includes('نافس'))),
      ) || full.paths[0];
    if (!matchedPath) {
      throw new Error('لا توجد مسارات تعليمية مفعلة في التصنيف لربط الأسئلة بها.');
    }
    let matchedSubject = full.subjects.find((s) => s.pathId === matchedPath.id) || full.subjects[0];
    if (roleMode === 'teacher') {
      // A teacher may only author inside an assigned subject; never fall
      // back to the first taxonomy subject (the server would reject it).
      const scope = resolveTeacherComposeScope(teacherAssignments, full.paths, full.subjects);
      if (!scope.hasAssignment) {
        throw new Error('لا يوجد إسناد مادة لحسابك في هذه المدرسة؛ تواصل مع إدارة المدرسة لإسناد مادة إليك أولًا.');
      }
      matchedSubject =
        scope.subjectOptions.find((subject) => subject.pathId === matchedPath.id) || scope.subjectOptions[0];
    }
    if (!matchedSubject) {
      throw new Error('لا توجد مواد مفعلة لربط الأسئلة بها.');
    }
    const effectivePath = full.paths.find((path) => path.id === matchedSubject.pathId) || matchedPath;
    const matchedSkill =
      full.skills.find((sk) => sk.subjectId === matchedSubject.id && sk.kind === 'main') ||
      (roleMode === 'teacher'
        ? undefined
        : full.skills.find((sk) => sk.kind === 'main') || full.skills[0]);
    if (!matchedSkill) {
      throw new Error('لا توجد مهارة رئيسية مفعلة لربط أسئلة الذكاء الاصطناعي بها.');
    }

    const createdQuestions: Array<{ questionId: string; questionVersion: number }> = [];
    for (let idx = 0; idx < questions.length; idx++) {
      const q = questions[idx];
      const opts = (q.options || []).map((t) => ({ text: (t || '').trim() || 'خيار', assetId: '' }));
      while (opts.length < 2) opts.push({ text: 'خيار', assetId: '' });
      const correctIdx = Math.min(Math.max(0, Number(q.correctAnswer ?? 0)), opts.length - 1);
      const qRes = await questionBankClient.create(
        {
          questionCode: `AI-${Date.now().toString(36).toUpperCase()}-${idx + 1}`,
          ownerType: roleMode === 'teacher' ? 'teacher' : 'school',
          ownerId: roleMode === 'teacher' ? (user?.id || '') : (schoolId || ''),
          assignedTeacherId: roleMode === 'teacher' ? (user?.id || '') : '',
          version: {
            pathId: effectivePath.id,
            subjectId: matchedSubject.id,
            type: 'mcq',
            text: q.text.trim() || `سؤال مستخرج #${idx + 1}`,
            imageAssetId: '',
            imageAlt: '',
            optionsEmbeddedInImage: false,
            correctOptionIndex: correctIdx,
            explanation: q.explanation || '',
            hint: '',
            solvingStrategy: '',
            videoUrl: '',
            sourceMeta: {},
            aiContext: {},
            voiceExplanation: {},
            difficulty: q.difficulty || 'medium',
            examType: targetPath,
            source: 'ai_exam_generator',
            year: null,
            revisionNote: 'إنشاء عبر مولد الذكاء الاصطناعي',
            options: opts,
            skillLinks: [{ skillId: matchedSkill.id, relationType: 'main' }],
          },
        },
        csrf,
      );
      if (roleMode !== 'teacher') {
        await questionBankClient.workflow(qRes.question.id, qRes.question.currentVersion || 1, 'pending_review', 'مراجعة آلية للمدرسة', csrf);
        await questionBankClient.workflow(qRes.question.id, qRes.question.currentVersion || 1, 'approved', 'اعتماد آلي للمدرسة', csrf);
      }
      createdQuestions.push({
        questionId: qRes.question.id,
        questionVersion: qRes.question.currentVersion || 1,
      });
    }

    const isMock = roleMode !== 'teacher';
    const sectionId = isMock ? createUuid() : '';
    let createdAssessmentId = '';
    try {
      const createdAssessment = await assessmentClient.create(
        {
          code: `AI-${Date.now().toString(36).toUpperCase()}`,
          ownerType: roleMode === 'teacher' ? 'teacher' : 'school',
          ownerUserId: roleMode === 'teacher' ? (user?.id || '') : '',
          ownerSchoolId: roleMode === 'teacher' ? '' : (schoolId || ''),
          assignedTeacherId: roleMode === 'teacher' ? (user?.id || '') : '',
          isVisible: roleMode !== 'teacher',
          version: {
            version: 1,
            accessType: 'private',
            title,
            description: '',
            pathId: effectivePath.id,
            subjectId: isMock ? '' : matchedSubject.id,
            kind: isMock ? 'mock' : 'normal',
            normalMode: isMock ? '' : 'exam',
            showExplanations: true,
            showAnswers: true,
            showResultsReport: true,
            returnToSourceOnFinish: true,
            maxAttempts: 2,
            passingScore: 60,
            timeLimitSeconds: Math.max(15, questions.length * 2) * 60,
            randomizeQuestions: true,
            randomizeOptions: false,
            showProgressBar: true,
            requireAnswerBeforeNext: false,
            allowQuestionReview: true,
            optionLayout: 'auto',
            mockCategory: isMock ? (targetPath === 'tahsili' ? 'tahsili' : targetPath === 'qudrat' ? 'qudrat' : 'specialized') : '',
            mockTargetScore: isMock ? 80 : null,
            mockStrictSectionLock: isMock ? false : null,
            mockPresentationMode: isMock ? 'flexible' : '',
            presentation: {},
            revisionNote: 'اختبار ذكاء اصطناعي محفوظ في الخادم',
          },
          sections: isMock
            ? [
                {
                  id: sectionId,
                  title,
                  subjectId: matchedSubject.id,
                  sortOrder: 0,
                  timeLimitSeconds: Math.max(15, questions.length * 2) * 60,
                  domain: 'general',
                  strictLock: false,
                },
              ]
            : [],
          questions: createdQuestions.map((q, idx) => ({
            questionId: q.questionId,
            questionVersion: q.questionVersion,
            sectionId: isMock ? sectionId : '',
            sortOrder: idx,
            points: 1,
          })),
        },
        csrf,
      );

      createdAssessmentId = createdAssessment.assessment.id;
      let rev = createdAssessment.assessment.revision || 1;
      if (roleMode === 'teacher') {
        await assessmentClient.workflow(createdAssessmentId, rev, 'pending_review', 'رفع للمراجعة', csrf);
        setFeedback(`✅ تم حفظ "${title}" في الخادم وإرساله للمراجعة.`);
      } else {
        const pendingRes = await assessmentClient.workflow(createdAssessmentId, rev, 'pending_review', 'رفع للاعتماد', csrf);
        rev = pendingRes.assessment.revision || rev + 1;
        const approvedRes = await assessmentClient.workflow(createdAssessmentId, rev, 'approved', 'اعتماد الاختبار', csrf);
        rev = approvedRes.assessment.revision || rev + 1;
        await assessmentClient.publication(createdAssessmentId, rev, true, csrf);
        setFeedback(`✅ تم توليد وحفظ واعتماد "${title}" في الخادم بنجاح.`);
      }
      setReloadTick((t) => t + 1);
    } catch (err) {
      if (createdAssessmentId) {
        let rolledBack = false;
        if (roleMode === 'teacher') {
          try {
            await assessmentClient.deleteAssessment(createdAssessmentId, csrf);
            rolledBack = true;
          } catch {
            rolledBack = false;
          }
        }
        if (!rolledBack) {
          setReloadTick((t) => t + 1);
        }
      }
      throw err;
    }
  };

  const handleRemindAbsent = async (_quiz: AssessmentItem) => {
    setFeedback('تعذر إرسال التذكير: قائمة الطلاب المتأخرين غير متاحة حاليًا.');
  };

  const handleOpenAssign = (quiz: AssessmentItem) => {
    setAssignQuiz(quiz);
    setFeedback('');
    setSelectedClassIds([]);
    setSelectedStudentIds([]);
    setDueDate(quiz.dueDate || new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]);
    setMaxAttempts(2);
    setMessage('');
  };

  const handleSaveAssign = async () => {
    if (!assignQuiz || assigningRef.current) return;
    if (!schoolId || (selectedClassIds.length === 0 && selectedStudentIds.length === 0)) {
      setFeedback('اختر مدرسة وفصلًا أو طالبًا قبل حفظ التكليف.');
      return;
    }
    assigningRef.current = true;
    setSavingAssign(true);
    setFeedback('');
    try {
      const csrf = await getCsrf();
      if (!csrf) throw new Error('تعذر التحقق من الجلسة؛ حاول تسجيل الدخول مجددًا.');
      const response = await fetch(`/api/v1/assessments/${encodeURIComponent(assignQuiz.id)}/assignments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
        credentials: 'include',
        body: JSON.stringify({
          schoolId,
          classIds: selectedClassIds,
          userIds: selectedStudentIds,
          supervisorMessage: message,
          opensAt: new Date().toISOString(),
          closesAt: parseEndOfDayISO(dueDate),
          maxAttemptsOverride: maxAttempts,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body?.message || body?.error?.message || 'تعذر حفظ التكليف.');
      }
      setFeedback(`✅ تم حفظ تكليف اختبار "${assignQuiz.title}" للطلاب المحددين.`);
      setAssignQuiz(null);
    } catch (cause) {
      setFeedback(cause instanceof Error ? cause.message : 'تعذر حفظ التكليف.');
    } finally {
      assigningRef.current = false;
      setSavingAssign(false);
    }
  };

  const openResults = async (quiz: AssessmentItem) => {
    setResultsQuiz(quiz); setResultRows([]); setResultSummary(null); setResultsError(''); setResultsLoading(true);
    try {
      const [summaryRes, rowsRes] = await Promise.all([
        fetch(`/api/v1/assessments/${quiz.id}/result-summary`, { credentials: 'include', headers: { Accept: 'application/json' } }),
        fetch(`/api/v1/assessments/${quiz.id}/result-students?page=1&limit=100`, { credentials: 'include', headers: { Accept: 'application/json' } }),
      ]);
      if (!summaryRes.ok || !rowsRes.ok) throw new Error('لا توجد نتائج موجهة مرئية لنطاقك لهذا الاختبار بعد.');
      const summaryData = await summaryRes.json();
      const rowsData = await rowsRes.json();
      setResultSummary(summaryData.summary || null);
      setResultRows(dedupeResultRows(rowsData.items || []));
    } catch (err: any) {
      setResultsError(err instanceof Error ? err.message : 'تعذر تحميل النتائج.');
    } finally { setResultsLoading(false); }
  };

  const exportQuizResultsCSV = async (quiz: AssessmentItem) => {
    try {
      const res = await fetch(`/api/v1/assessments/${quiz.id}/result-students?page=1&limit=100`, { credentials: 'include', headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('لا توجد نتائج موجهة مرئية لنطاقك لتصديرها.');
      const data = await res.json();
      const statusAr: Record<string,string> = { submitted: 'سلّم', in_progress: 'بدأ ولم يسلّم', not_started: 'لم يبدأ' };
      const lines = ['الطالب,الفصل,الحالة,الدرجة,عدد المحاولات'];
      for (const r of dedupeResultRows<any>(data.items || [])) {
        lines.push([r.studentName, r.className || '', statusAr[r.status] || r.status, r.score ?? '', r.attemptCount]
          .map((v: any) => `"${String(v).replaceAll('"', '""')}"`).join(','));
      }
      const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `نتائج-${quiz.code || quiz.id}.csv`; a.click();
      URL.revokeObjectURL(url);
      if (data.hasMore) setFeedback('تم تصدير أول 100 طالب؛ القائمة أطول من صفحة واحدة.');
    } catch (err: any) {
      setFeedback(err instanceof Error ? err.message : 'تعذر تصدير النتائج.');
    }
  };

  return (
    <div className="space-y-6 animate-fade-in" data-testid="supervisor-tests-manager">
      {/* Header Banner */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-black text-gray-900">
            <ClipboardList className="text-indigo-600" /> {roleMode === 'teacher' ? 'اختباراتي وتكليفاتي الصفية' : roleMode === 'director' ? 'إدارة الاختبارات المدرسية المركزية' : 'بطاقات وإدارة الاختبارات الميدانية'}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            {roleMode === 'teacher'
              ? 'إدارة وتكليف ومتابعة الاختبارات والتدريبات الموجهة لفصولك المسندة · سهولة وبساطة العرض بدون تكدس.'
              : roleMode === 'director'
              ? 'منظومة إدارة الاختبارات المدرسية المركزية والتشخيصية ومحاكيات الوزارة لكافة الفصول والمسارات التعليمية · سهولة وبساطة العرض بدون تكدس.'
              : 'منظومة الفلترة المتقدمة للأداء حسب المسارات والمواد والمراحل والفصول · سهولة وبساطة العرض بدون تكدس.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Toggle */}
          <div className="flex items-center rounded-2xl border border-gray-200 bg-white p-1 shadow-2xs">
            <button
              onClick={() => setViewMode('cards')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition-all cursor-pointer ${
                viewMode === 'cards' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-gray-600 hover:bg-gray-100'
              }`}
              title="عرض البطاقات الذكية"
            >
              <LayoutGrid size={15} />
              <span className="hidden sm:inline">بطاقات</span>
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition-all cursor-pointer ${
                viewMode === 'table' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-gray-600 hover:bg-gray-100'
              }`}
              title="عرض الجدول المدمج لتفادي التكدس"
            >
              <ListFilter size={15} />
              <span className="hidden sm:inline">جدول منظم</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setFeedback('');
              setAiModalOpen(true);
            }}
            className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-5 py-2.5 text-xs sm:text-sm font-black text-white hover:from-violet-700 hover:to-indigo-700 shadow-md shadow-indigo-500/20 transition-all hover:scale-102 cursor-pointer"
          >
            <Sparkles size={18} /> توليد من PDF / صورة (AI)
          </button>

          <button
            type="button"
            onClick={() => {
              setFeedback('');
              setComposeError('');
              setCreateModalOpen(true);
            }}
            className="flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-5 py-2.5 text-xs sm:text-sm font-black text-white hover:bg-indigo-700 shadow-md transition-all hover:scale-102 cursor-pointer"
          >
            <Plus size={18} /> إنشاء اختبار جديد
          </button>
        </div>
      </div>

      {feedback && !assignQuiz && (
        <div className={`rounded-2xl px-5 py-3 text-xs sm:text-sm font-bold border transition-all ${
          feedback.startsWith('✅') ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : 'bg-rose-50 text-rose-800 border-rose-200'
        }`}>
          {feedback}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        <div className="rounded-2xl border border-indigo-100 bg-white p-4 shadow-xs hover:shadow-sm transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500">إجمالي الاختبارات</span>
            <div className="rounded-xl bg-indigo-50 p-2 text-indigo-600"><ClipboardList size={18} /></div>
          </div>
          <p className="mt-2 text-2xl font-black text-gray-900">{stats.total}</p>
          <span className="text-[11px] font-bold text-indigo-600">اختبارات ومحاكيات وتدريبات</span>
        </div>

        <div className="rounded-2xl border border-blue-100 bg-white p-4 shadow-xs hover:shadow-sm transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500">نسبة المشاركة المدرسية</span>
            <div className="rounded-xl bg-blue-50 p-2 text-blue-600"><Users size={18} /></div>
          </div>
          <p className="mt-2 text-2xl font-black text-gray-900">{stats.participationRate != null ? `${stats.participationRate}%` : 'غير متاح'}</p>
          <span className="text-[11px] font-bold text-blue-600">من الطلاب المستهدفين ضمن نطاقك</span>
        </div>

        <div className="rounded-2xl border border-emerald-100 bg-white p-4 shadow-xs hover:shadow-sm transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500">متوسط نتائج الاختبارات</span>
            <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600"><Target size={18} /></div>
          </div>
          <p className="mt-2 text-2xl font-black text-gray-900">{stats.avgScore != null ? `${stats.avgScore}%` : 'غير متاح'}</p>
          <span className="text-[11px] font-bold text-emerald-600">متوسط آخر محاولة مسلّمة لكل طالب</span>
        </div>

        <div className="rounded-2xl border border-rose-100 bg-white p-4 shadow-xs hover:shadow-sm transition-all">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-gray-500">اختبارات تحتاج تدخلاً</span>
            <div className="rounded-xl bg-rose-50 p-2 text-rose-600"><AlertTriangle size={18} /></div>
          </div>
          <p className="mt-2 text-2xl font-black text-gray-900">{stats.hasStats ? stats.needsIntervention : 'غير متاح'}</p>
          <span className="text-[11px] font-bold text-rose-600">متوسطها أقل من 65%</span>
        </div>
      </div>

      {/* COMPREHENSIVE FILTER SYSTEM */}
      <div className="rounded-3xl border border-gray-200/80 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        {/* Row 1: Primary Kind Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-3">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {[
              { id: 'all', label: `الكل (${assessments.length})` },
              { id: 'test', label: 'اختبارات تخصصية' },
              { id: 'mock', label: 'محاكيات قياس ونافس' },
              { id: 'drill', label: 'تدريبات علاجية' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setTabFilter(tab.id as any)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-black transition-all cursor-pointer ${
                  tabFilter === tab.id
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs font-bold text-gray-500">
            <SlidersHorizontal size={14} className="text-indigo-600" />
            <span>نظام الفلترة الشامل لمنع التكدس</span>
          </div>
        </div>

        {/* Row 2: Multi-Dimensional Dropdowns Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {/* 1. Track Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">المسار التعليمي</label>
            <select
              value={pathFilter}
              onChange={(e) => {
                setPathFilter(e.target.value);
                setSubjectFilter('all');
              }}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المسارات</option>
              {pathOptions.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

          {/* 2. Subject Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">المادة الدراسية</label>
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المواد</option>
              {subjectOptions
                .filter((s) => pathFilter === 'all' || s.pathId === pathFilter)
                .map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
            </select>
          </div>

          {/* 3. Grade / Stage Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">المرحلة الدراسية</label>
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المراحل</option>
              {gradeOptions.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>

          {/* 4. Class Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">الفصل الدراسي</label>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل الفصول</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* 5. Performance Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">مستوى التحصيل</label>
            <select
              value={scoreFilter}
              onChange={(e) => setScoreFilter(e.target.value as any)}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل المستويات</option>
              <option value="strong">متميز ومتقن (≥ 75%)</option>
              <option value="average">متوسط (60% - 74%)</option>
              <option value="weak">يحتاج تدخل علاجي (&lt; 60%)</option>
            </select>
          </div>

          {/* 6. Approval Status Filter */}
          <div>
            <label className="text-[11px] font-black text-gray-600 mb-1 block">حالة الاعتماد</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="w-full rounded-xl border border-gray-200 bg-gray-50/80 px-2.5 py-1.5 text-xs font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            >
              <option value="all">كل الحالات</option>
              <option value="approved">معتمد فقط</option>
              <option value="rejected">مرفوض / مراجعة</option>
            </select>
          </div>
        </div>

        {/* Row 3: Search Bar & Active Chips */}
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
          <div className="relative flex-1">
            <Search size={15} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث سريع بالعنوان، الكود، المادة، أو اسم الفصل..."
              className="w-full rounded-xl border border-gray-200 bg-gray-50 py-2 pr-10 pl-4 text-xs font-medium focus:border-indigo-500 focus:bg-white focus:outline-none transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              onClick={resetFilters}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw size={13} />
              <span>إعادة ضبط الفلاتر</span>
            </button>
          )}
        </div>

        {/* Row 4: Active Filter Tags & Count */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-gray-500 ml-1">الفلاتر النشطة:</span>
            {tabFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                النوع: {tabFilter === 'test' ? 'اختبار تخصصي' : tabFilter === 'mock' ? 'محاكي قياس' : 'تدريب علاجي'}
                <button onClick={() => setTabFilter('all')} className="hover:text-indigo-900"><X size={11} /></button>
              </span>
            )}
            {pathFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[11px] font-bold text-indigo-700">
                المسار: {taxonomyPaths.find((p) => p.id === pathFilter)?.name || pathFilter}
                <button onClick={() => setPathFilter('all')} className="hover:text-indigo-900"><X size={11} /></button>
              </span>
            )}
            {subjectFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 border border-blue-200 px-2 py-0.5 text-[11px] font-bold text-blue-700">
                المادة: {taxonomySubjects.find((s) => s.id === subjectFilter)?.name || subjectFilter}
                <button onClick={() => setSubjectFilter('all')} className="hover:text-blue-900"><X size={11} /></button>
              </span>
            )}
            {gradeFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-purple-50 border border-purple-200 px-2 py-0.5 text-[11px] font-bold text-purple-700">
                المرحلة: {gradeFilter}
                <button onClick={() => setGradeFilter('all')} className="hover:text-purple-900"><X size={11} /></button>
              </span>
            )}
            {classFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                الفصل: {classes.find((c) => c.id === classFilter)?.name || classFilter}
                <button onClick={() => setClassFilter('all')} className="hover:text-emerald-900"><X size={11} /></button>
              </span>
            )}
            {scoreFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-700">
                التحصيل: {scoreFilter === 'strong' ? 'متقن (≥75%)' : scoreFilter === 'average' ? 'متوسط' : 'يحتاج دعم (<60%)'}
                <button onClick={() => setScoreFilter('all')} className="hover:text-amber-900"><X size={11} /></button>
              </span>
            )}
            {statusFilter !== 'all' && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-gray-100 border border-gray-200 px-2 py-0.5 text-[11px] font-bold text-gray-700">
                الحالة: {statusFilter === 'approved' ? 'معتمد' : 'مرفوض'}
                <button onClick={() => setStatusFilter('all')} className="hover:text-gray-900"><X size={11} /></button>
              </span>
            )}
            {!hasActiveFilters && (
              <span className="text-[11px] text-gray-400">لا توجد فلاتر نشطة (عرض الكل)</span>
            )}
          </div>

          <div className="font-black text-gray-700 shrink-0">
            عرض <span className="text-indigo-600">{filtered.length}</span> من أصل <span className="text-gray-900">{assessments.length}</span> اختباراً
          </div>
        </div>
      </div>

      {/* Assessment Content: Cards View vs Compact Table View */}
      {loading ? (
        <div className="py-20 text-center text-gray-400">
          <Loader2 size={28} className="animate-spin text-indigo-600 mx-auto mb-3" />
          <p className="text-sm font-bold text-gray-600">جاري تحميل بطاقات الاختبارات المعتمدة...</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-xs font-bold text-rose-700">
          {error}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gray-200 bg-white py-16 text-center shadow-xs">
          <ClipboardList size={40} className="mx-auto text-gray-300 mb-3" />
          <p className="text-sm font-black text-gray-700">لا توجد اختبارات تطابق هذه التصفية</p>
          <p className="text-xs text-gray-400 mt-1">جرّب إلغاء بعض الفلاتر أو استخدام زر "إعادة ضبط الفلاتر".</p>
          <button
            onClick={resetFilters}
            className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700"
          >
            عرض جميع الاختبارات
          </button>
        </div>
      ) : viewMode === 'table' ? (
        /* COMPACT TABLE VIEW (عرض الجدول غير المكدس) */
        <div className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/80 font-black text-gray-700">
                  <th className="p-4">كود ونوع الاختبار</th>
                  <th className="p-4">عنوان الاختبار</th>
                  <th className="p-4">المسار والمادة</th>
                  <th className="p-4">المرحلة والفصل</th>
                  <th className="p-4">المدة والأسئلة</th>
                  <th className="p-4 text-center">المشاركة</th>
                  <th className="p-4 text-center">المتوسط</th>
                  <th className="p-4 text-center">الحالة</th>
                  <th className="p-4 text-center">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 font-medium">
                {filtered.map((quiz) => {
                  const isMock = quiz.kind === 'mock' || quiz.title.includes('محاكي');
                  const isDrill = quiz.kind === 'drill' || quiz.title.includes('تدريب');
                  const partRate = quiz.stats?.participationRate || 0;
                  const avgScore = quiz.stats?.avgScore || 0;
                  const scoreColor = !quiz.stats || quiz.stats.avgScore == null ? 'text-gray-600 bg-gray-50 border-gray-200' : avgScore >= 75 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : avgScore >= 60 ? 'text-amber-700 bg-amber-50 border-amber-200' : 'text-rose-700 bg-rose-50 border-rose-200';

                  return (
                    <tr key={quiz.id} className="hover:bg-indigo-50/30 transition-colors">
                      <td className="p-4 whitespace-nowrap">
                        <span className="font-mono text-[11px] font-bold text-gray-600 block">{quiz.code}</span>
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black mt-1 ${
                          isMock ? 'bg-violet-100 text-violet-800' : isDrill ? 'bg-emerald-100 text-emerald-800' : 'bg-indigo-100 text-indigo-800'
                        }`}>
                          {isMock ? 'محاكي' : isDrill ? 'علاجي' : 'تخصصي'}
                        </span>
                      </td>
                      <td className="p-4 max-w-xs">
                        <span className="font-black text-gray-900 line-clamp-1 block" title={quiz.title}>{quiz.title}</span>
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        <span className="font-bold text-gray-800 block">
                          {quiz.subjectName || taxonomySubjects.find((s) => s.id === quiz.subjectId)?.name || 'عام'}
                        </span>
                        <span className="text-[10px] text-gray-400 block">
                          {quiz.pathName || taxonomyPaths.find((p) => p.id === quiz.pathId)?.name || 'عام'}
                        </span>
                      </td>
                      <td className="p-4 whitespace-nowrap">
                        <span className="font-bold text-gray-700 block">{quiz.className || 'غير مستهدف لفصل'}</span>
                        <span className="text-[10px] text-gray-400 block">{quiz.gradeName || '—'}</span>
                      </td>
                      <td className="p-4 whitespace-nowrap text-gray-600">
                        <span>{quiz.durationMinutes ?? 'غير محددة'} دقيقة</span> • <span>{quiz.totalQuestions ?? 'غير متاح'} سؤالاً</span>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap font-bold">
                        <span className="text-gray-900">{quiz.stats ? `${partRate}%` : 'غير متاح'}</span>
                        <span className="text-[10px] text-gray-400 block">{quiz.stats ? `(${quiz.stats.participantsCount}/${quiz.stats.totalTargetStudents})` : ''}</span>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <span className={`rounded-lg px-2 py-0.5 text-xs font-black border ${scoreColor}`}>
                          {quiz.stats?.avgScore != null ? `${avgScore}%` : quiz.stats ? 'لا تسليم بعد' : 'غير متاح'}
                        </span>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <div className="flex flex-col items-center gap-1.5">
                          {workflowStatusBadge(quiz)}
                          {workflowActionButton(quiz)}
                        </div>
                      </td>
                      <td className="p-4 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => void handleOpenPreview(quiz)}
                            disabled={previewLoading || schoolListReadOnly}
                            className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-100 text-gray-600 cursor-pointer disabled:opacity-50"
                            title="معاينة"
                          >
                            <Eye size={13} />
                          </button>
                          <button
                            onClick={() => void openResults(quiz)}
                            className="p-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 cursor-pointer"
                            title="تحليل النتائج"
                          >
                            <BarChart3 size={13} />
                          </button>
                          <button
                            onClick={() => handleOpenAssign(quiz)}
                            className="p-1.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 cursor-pointer"
                            title="توجيه / إعدادات"
                          >
                            <RefreshCw size={13} />
                          </button>
                          <button
                            onClick={() => exportQuizResultsCSV(quiz)}
                            className="p-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                            title="تصدير Excel"
                          >
                            <Download size={13} />
                          </button>
                          <button
                            onClick={() => setPrintQuiz({ quiz, variant: 'student' })}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                            title="طباعة نسخة الطالب PDF"
                          >
                            <FileText size={13} />
                          </button>
                          <button
                            onClick={() => setPrintQuiz({ quiz, variant: 'answer-key' })}
                            className="p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                            title="طباعة مفتاح الإجابة"
                          >
                            <FileText size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* CARDS VIEW (عرض البطاقات الذكية غير المكدسة) */
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((quiz) => {
            const isMock = quiz.kind === 'mock' || quiz.title.includes('محاكي');
            const isDrill = quiz.kind === 'drill' || quiz.title.includes('تدريب');
            const partRate = quiz.stats?.participationRate || 0;
            const avgScore = quiz.stats?.avgScore || 0;
            const resolvedPathName = quiz.pathName || taxonomyPaths.find((p) => p.id === quiz.pathId)?.name || '';
            const resolvedSubjectName = quiz.subjectName || taxonomySubjects.find((s) => s.id === quiz.subjectId)?.name || '';
            const scoreColor = !quiz.stats || quiz.stats.avgScore == null ? 'text-gray-600 bg-gray-50 border-gray-200' : avgScore >= 75 ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : avgScore >= 60 ? 'text-amber-700 bg-amber-50 border-amber-200' : 'text-rose-700 bg-rose-50 border-rose-200';

            return (
              <div
                key={quiz.id}
                className="group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-gray-200/80 bg-white p-5 shadow-xs hover:border-indigo-300 hover:shadow-md transition-all duration-200"
              >
                <div>
                  {/* Top Bar: Badges & Controls */}
                  <div className="flex items-center justify-between gap-2 border-b border-gray-100 pb-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                        isMock ? 'bg-violet-100 text-violet-800' : isDrill ? 'bg-emerald-100 text-emerald-800' : 'bg-indigo-100 text-indigo-800'
                      }`}>
                        {isMock ? <Award size={12} /> : isDrill ? <Dumbbell size={12} /> : <FileText size={12} />}
                        {isMock ? 'محاكي قياس' : isDrill ? 'تدريب علاجي' : 'اختبار تخصصي'}
                      </span>
                      {resolvedPathName && (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-600">
                          {resolvedPathName}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {workflowStatusBadge(quiz)}
                      {workflowActionButton(quiz)}
                    </div>
                  </div>

                  {/* Title & Code */}
                  <div className="mt-3">
                    <h3 className="font-black text-gray-900 text-sm leading-snug line-clamp-2" title={quiz.title}>
                      {quiz.title}
                    </h3>
                    <p className="mt-1 text-[11px] font-bold text-gray-400">
                      كود الاختبار: <span className="font-mono text-gray-600">{quiz.code}</span>
                      {resolvedSubjectName ? ` · ${resolvedSubjectName}` : ''}
                    </p>
                  </div>

                  {/* Meta Badges: Grade & Class */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-gray-500">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-gray-50 border border-gray-100 px-2 py-1">
                      <Clock size={12} className="text-gray-400" />
                      {quiz.durationMinutes ?? 'غير محددة'} دقيقة
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-gray-50 border border-gray-100 px-2 py-1">
                      <Layers size={12} className="text-gray-400" />
                      {quiz.totalQuestions ?? 'غير متاح'} سؤالاً
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50/80 border border-indigo-100 px-2 py-1 text-indigo-700">
                      <Users size={12} />
                      {quiz.className || 'غير مستهدف لفصل'}
                    </span>
                    {quiz.gradeName && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-purple-50/80 border border-purple-100 px-2 py-1 text-purple-700">
                        <GraduationCap size={12} />
                        {quiz.gradeName}
                      </span>
                    )}
                  </div>

                  {/* Metrics Bar */}
                  <div className="mt-4 rounded-2xl bg-gray-50/80 border border-gray-100 p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-gray-500">نسبة الإنجاز والمشاركة</span>
                      <span className="font-black text-gray-900">{quiz.stats ? `${partRate}% (${quiz.stats.participantsCount}/${quiz.stats.totalTargetStudents} طالب)` : 'غير متاح'}</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-200">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          partRate >= 75 ? 'bg-emerald-500' : partRate >= 50 ? 'bg-indigo-500' : 'bg-rose-500'
                        }`}
                        style={{ width: `${partRate}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between pt-1 border-t border-gray-200/60 text-xs">
                      <span className="font-bold text-gray-500">المتوسط العام للدرجات:</span>
                      <span className={`rounded-lg px-2.5 py-0.5 text-xs font-black border ${scoreColor}`}>
                        {quiz.stats?.avgScore != null ? `${avgScore}%` : quiz.stats ? 'لا تسليم بعد' : 'غير متاح'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Action Buttons (Clasera-style Quick Actions) */}
                <div className="mt-4 pt-3 border-t border-gray-100 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => void handleOpenPreview(quiz)}
                      disabled={previewLoading || schoolListReadOnly}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-black text-slate-700 hover:bg-slate-50 transition-all cursor-pointer shadow-2xs disabled:opacity-50"
                    >
                      <Eye size={14} className="text-slate-500" /> معاينة
                    </button>
                    <button
                      onClick={() => void openResults(quiz)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-black text-indigo-700 hover:bg-indigo-100 transition-all cursor-pointer shadow-2xs"
                    >
                      <BarChart3 size={14} className="text-indigo-600" /> تحليل النتائج
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => handleOpenAssign(quiz)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-black text-blue-700 hover:bg-blue-100 transition-all cursor-pointer shadow-2xs"
                    >
                      <RefreshCw size={13} className="text-blue-600" /> توجيه / إعدادات
                    </button>
                    <button
                      onClick={() => exportQuizResultsCSV(quiz)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-black text-emerald-700 hover:bg-emerald-100 transition-all cursor-pointer shadow-2xs"
                    >
                      <Download size={13} className="text-emerald-600" /> تصدير Excel
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setPrintQuiz({ quiz, variant: 'student' })}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-slate-700 hover:bg-slate-50 transition-all cursor-pointer shadow-2xs"
                    >
                      <FileText size={13} className="text-slate-500" /> نسخة الطالب PDF
                    </button>
                    <button
                      onClick={() => setPrintQuiz({ quiz, variant: 'answer-key' })}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100 transition-all cursor-pointer shadow-2xs"
                    >
                      <FileText size={13} className="text-rose-600" /> مفتاح الإجابة
                    </button>
                  </div>

                  {quiz.stats && partRate < 100 && (
                    <button onClick={() => handleRemindAbsent(quiz)} className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-black text-amber-800 hover:bg-amber-100">
                      <Bell size={14} /> تذكير المتأخرين
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {printQuiz && (
        <AssessmentPrintView assessmentId={printQuiz.quiz.id} variant={printQuiz.variant} onClose={() => setPrintQuiz(null)} />
      )}
      {resultsQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`نتائج ${resultsQuiz.title}`}>
          <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto bg-white rounded-3xl shadow-2xl text-right">
            <div className="flex items-center justify-between border-b p-5">
              <div><h3 className="font-black text-slate-900">نتائج الطلاب المستهدفين</h3><p className="text-xs text-slate-500 mt-1">{resultsQuiz.title} · ضمن نطاقك فقط</p></div>
              <button onClick={() => setResultsQuiz(null)} aria-label="إغلاق النتائج" className="rounded-xl border p-2"><X size={18} /></button>
            </div>
            <div className="p-5 space-y-4">
              {resultsLoading ? <p role="status" className="text-sm">جار تحميل النتائج…</p> : null}
              {resultsError ? <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{resultsError}</p> : null}
              {resultSummary && !resultsLoading ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                  {[['المستهدفون', resultSummary.targetCount], ['سلّموا', resultSummary.submittedCount], ['المشاركة', `${resultSummary.participationRate}%`], ['المتوسط', resultSummary.averageScore == null ? 'لا تسليم بعد' : `${resultSummary.averageScore}%`]].map(([label, value]) => (
                    <div key={String(label)} className="rounded-xl bg-slate-50 border p-3"><p className="text-[11px] font-bold text-slate-500">{label}</p><p className="font-black">{value}</p></div>
                  ))}
                </div>
              ) : null}
              {!resultsLoading && !resultsError ? (
                <div className="overflow-x-auto"><table className="w-full text-sm">
                  <thead><tr className="border-b text-slate-500"><th className="p-2 text-right">الطالب</th><th className="p-2 text-right">الفصل</th><th className="p-2 text-center">الحالة</th><th className="p-2 text-center">الدرجة</th><th className="p-2 text-center">المحاولات</th></tr></thead>
                  <tbody>{resultRows.map((r) => (
                    <tr key={r.studentId} className="border-b last:border-0">
                      <td className="p-2 font-bold">{r.studentName}</td><td className="p-2">{r.className || '—'}</td>
                      <td className="p-2 text-center">{r.status === 'submitted' ? 'سلّم' : r.status === 'in_progress' ? 'بدأ ولم يسلّم' : 'لم يبدأ'}</td>
                      <td className="p-2 text-center font-black">{r.score == null ? '—' : `${r.score}%`}</td>
                      <td className="p-2 text-center">{r.attemptCount}</td>
                    </tr>))}
                  </tbody></table></div>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* 1. PREVIEW MODAL */}
      {previewQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden text-right animate-scale-in">
            <div className="bg-gradient-to-r from-slate-900 to-indigo-950 px-6 py-5 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold text-indigo-300">معاينة بنية الاختبار والأسئلة</span>
                <h3 className="text-base font-black truncate max-w-md">{previewQuiz.title}</h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  رمز: {previewQuiz.code} · المدة: {previewQuiz.durationMinutes ?? 'غير محددة'} دقيقة · {previewQuiz.totalQuestions ?? 'غير متاح'} سؤالاً · الفصل: {previewQuiz.className || 'غير مستهدف لفصل'}
                </p>
              </div>
              <button onClick={() => setPreviewQuiz(null)} className="rounded-xl p-2 hover:bg-white/10 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
              <div className="flex items-center justify-between bg-indigo-50 border border-indigo-100 rounded-2xl p-4">
                <div className="text-xs font-bold text-indigo-950">
                  <p className="font-black text-sm">نموذج أسئلة الاختبار المعتمد</p>
                  <p className="text-indigo-600 mt-0.5">الأسئلة مستخرجة مباشرة من بنك الأسئلة المعتمد ومطابقة للمعايير الوزارية.</p>
                </div>
                <button
                  onClick={() => {
                    setPreviewQuiz(null);
                    handleOpenAssign(previewQuiz);
                  }}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 shrink-0 cursor-pointer"
                >
                  توجيه الاختبار للفصول ←
                </button>
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-black text-gray-700">عينة من الأسئلة المعتمدة في هذا النموذج:</h4>
                {(previewQuiz.sampleQuestions || []).map((q) => (
                  <div key={q.id} className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-black text-indigo-700">السؤال #{q.number}</span>
                      <span className="rounded-md bg-white border border-gray-200 px-2 py-0.5 text-[10px] font-bold text-gray-600">
                        مهارة: {q.skill}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-gray-900 leading-relaxed">{q.text}</p>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      {q.options.map((opt, oIdx) => (
                        <div
                          key={oIdx}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-medium ${
                            oIdx === q.correctIndex
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800 font-bold'
                              : 'bg-white border-gray-200 text-gray-700'
                          }`}
                        >
                          <span className="font-bold text-gray-400 ml-1.5">[{['أ', 'ب', 'ج', 'د'][oIdx]}]</span>
                          {opt}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
              <button onClick={() => setPreviewQuiz(null)} className="px-5 py-2 rounded-xl bg-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-300 cursor-pointer">
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. ASSIGNMENT & QUICK SETTINGS MODAL */}
      {assignQuiz && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden text-right animate-scale-in">
            <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold opacity-80">توجيه الاختبار والإعدادات السريعة</span>
                <h3 className="text-base font-black truncate max-w-xs">{assignQuiz.title}</h3>
              </div>
              <button onClick={() => setAssignQuiz(null)} className="rounded-lg p-1.5 hover:bg-white/20 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {feedback && !feedback.startsWith("✅") ? <div role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-bold text-rose-700">{feedback}</div> : null}
              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">الفصول الدراسية المستهدفة</label>
                <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto border border-gray-100 p-2.5 rounded-xl bg-gray-50">
                  {classes.length > 0 ? classes.map((c) => (
                    <label key={c.id} className="flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedClassIds.includes(c.id)}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedClassIds((prev) => [...prev, c.id]);
                          else setSelectedClassIds((prev) => prev.filter((id) => id !== c.id));
                        }}
                        className="rounded text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="truncate">{c.name}</span>
                    </label>
                  )) : (
                    <span className="text-[11px] text-gray-400 col-span-2">لا توجد فصول متاحة.</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">مدة الاختبار من إعداداته الأصلية (دقيقة)</label>
                  <input
                    type="number"
                    min="10"
                    max="180"
                    value={assignQuiz.durationMinutes ?? ''}
                    placeholder="حسب إعداد الاختبار"
                    disabled
                    aria-label="مدة الاختبار من إعداداته الأصلية"
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">الحد الأقصى للمحاولات</label>
                  <select
                    value={maxAttempts}
                    onChange={(e) => setMaxAttempts(Number(e.target.value))}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value={1}>محاولة واحدة فقط</option>
                    <option value={2}>محاولتان (موصى به)</option>
                    <option value={3}>3 محاولات</option>
                    <option value={5}>مفتوح للتدريب (5 محاولات)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">تاريخ ووقت الاستحقاق (إغلاق الاختبار)</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">
                  {roleMode === 'teacher' ? 'رسالة المعلم للطلاب (تظهر مع التكليف)' : 'رسالة المشرف للطلاب (تظهر مع التكليف)'}
                </label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="مثال: عزيزي الطالب، هذا اختبار موجه لقياس تقدمك في مهارات الوحدة، نأمل الحل بدقة..."
                  rows={3}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs focus:border-indigo-500 focus:outline-none font-medium"
                />
              </div>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-2">
              <button onClick={() => setAssignQuiz(null)} className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold hover:bg-gray-100 cursor-pointer">
                إلغاء
              </button>
              <button
                onClick={handleSaveAssign}
                disabled={savingAssign}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingAssign ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                <span>حفظ التكليف للطلاب</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. CREATE ASSESSMENT TYPE SELECTION MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl text-right animate-scale-in">
            <div className="flex items-center justify-between bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white">
              <div>
                <h2 className="text-lg font-black">منشئ الاختبارات المدرسية المعتمد</h2>
                <p className="mt-1 text-xs text-white/80">اختبار تخصصي أو محاكي إلكتروني أو تدريب علاجي</p>
              </div>
              <button onClick={() => setCreateModalOpen(false)} className="rounded-lg p-2 hover:bg-white/20 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 p-6">
              <button
                onClick={() => {
                  setCreateModalOpen(false);
                  setComposeTitle('اختبار تخصصي بالمواصفات من بنك الأسئلة');
                  setComposeKind('normal');
                  setComposeModalOpen(true);
                }}
                className="w-full rounded-2xl border-2 border-indigo-200 bg-indigo-50/80 p-4 text-right transition-all hover:bg-indigo-100 group cursor-pointer"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-black text-white">موصى به</span>
                  <ClipboardList className="text-indigo-600 group-hover:scale-110 transition-transform" />
                </div>
                <p className="font-black text-sm text-indigo-950 mt-1">إنشاء بالمواصفات من بنك الأسئلة المعتمد</p>
                <p className="text-xs text-indigo-700 mt-1">سحب أسئلة معتمدة بحسب المادة والمهارة ومستوى الصعوبة</p>
              </button>

              <button
                onClick={() => {
                  setCreateModalOpen(false);
                  setComposeTitle('تدريب علاجي مكثف - فصول المستهدفين');
                  setComposeKind('drill');
                  setComposeModalOpen(true);
                }}
                className="flex w-full items-center gap-4 rounded-2xl border-2 border-emerald-200 bg-emerald-50/80 p-4 text-right hover:bg-emerald-100 transition-all group cursor-pointer"
              >
                <Dumbbell className="text-emerald-600 group-hover:scale-110 transition-transform" />
                <div>
                  <p className="font-black text-sm text-emerald-950">تدريب / اختبار علاجي مخصص</p>
                  <p className="text-xs text-emerald-700">لفصل أو طالب أو مجموعة لمعالجة الفجوات والمهارات المتدنية</p>
                </div>
              </button>

              {roleMode !== 'teacher' ? (
                <button
                  onClick={() => {
                    setCreateModalOpen(false);
                    setComposeTitle('اختبار محاكي قياس الشامل - مرحلي');
                    setComposeKind('mock');
                    setComposeModalOpen(true);
                  }}
                  className="flex w-full items-center gap-4 rounded-2xl border-2 border-violet-200 bg-violet-50/80 p-4 text-right hover:bg-violet-100 transition-all group cursor-pointer"
                >
                  <Award className="text-violet-600 group-hover:scale-110 transition-transform" />
                  <div>
                    <p className="font-black text-sm text-violet-950">محاكي قياس وطني (قدرات / تحصيلي / نافس)</p>
                    <p className="text-xs text-violet-700">أقسام متعددة مع زمن قياسي وقفل صارم للأقسام</p>
                  </div>
                </button>
              ) : null}
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end">
              <button onClick={() => setCreateModalOpen(false)} className="px-5 py-2 rounded-xl bg-gray-200 text-gray-700 text-xs font-bold hover:bg-gray-300 cursor-pointer">
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. COMPOSE TEST MODAL */}
      {composeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden text-right animate-scale-in">
            <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white flex justify-between items-center">
              <div>
                <span className="text-[10px] font-bold opacity-80">تجهيز الاختبار المركزي المعتمد</span>
                <h3 className="text-base font-black truncate max-w-sm">{composeTitle}</h3>
              </div>
              <button onClick={() => setComposeModalOpen(false)} className="rounded-lg p-1.5 hover:bg-white/20 transition-colors cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {composeError ? (
                <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
                  {composeError}
                </div>
              ) : null}

              {teacherHasNoAssignment ? (
                <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-bold text-amber-800">
                  لا يوجد إسناد مادة لحسابك في هذه المدرسة، فلا يمكن إنشاء اختبار أو اختيار أسئلة من بنك الأسئلة. تواصل مع إدارة المدرسة لإسناد مادة وفصل إليك أولًا.
                </div>
              ) : null}

              <div>
                <label className="text-xs font-black text-gray-700 mb-1.5 block">عنوان الاختبار</label>
                <input
                  type="text"
                  aria-label="عنوان الاختبار المركب"
                  value={composeTitle}
                  onChange={(e) => setComposeTitle(e.target.value)}
                  className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold text-gray-900 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">المسار التعليمي</label>
                  <select
                    aria-label="المسار التعليمي للاختبار"
                    value={composePathId}
                    disabled={taxonomyLoading}
                    onChange={(e) => {
                      setComposePathId(e.target.value);
                      setComposeSubjectId('');
                    }}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">{taxonomyLoading ? 'جارٍ تحميل المسارات...' : 'اختر المسار'}</option>
                    {pathOptions.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">المادة الدراسية</label>
                  <select
                    aria-label="المادة الدراسية للاختبار"
                    value={composeSubjectId}
                    disabled={!composePathId || taxonomyLoading}
                    onChange={(e) => setComposeSubjectId(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">اختر المادة</option>
                    {composeFilteredSubjects.map((s) => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">الفصل المستهدف</label>
                  <select
                    aria-label="الفصل المستهدف للاختبار"
                    value={composeTargetClass}
                    onChange={(e) => setComposeTargetClass(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="all">بدون توجيه فوري لفصل محدد</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">مستوى الصعوبة</label>
                  <select
                    aria-label="مستوى صعوبة الاختبار"
                    value={composeDifficulty}
                    onChange={(e) => setComposeDifficulty(e.target.value as 'all' | 'easy' | 'medium' | 'hard')}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="all">كل المستويات</option>
                    <option value="medium">متوسط</option>
                    <option value="easy">سهل</option>
                    <option value="hard">صعب</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">عدد الأسئلة المستهدفة</label>
                  <div className="flex gap-1.5">
                    {[5, 10, 15, 20, 30].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setComposeCount(num)}
                        className={`flex-1 py-1.5 rounded-xl text-xs font-black border transition-colors cursor-pointer ${
                          composeCount === num ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs font-black text-gray-700 mb-1.5 block">المدة الزمنية (دقيقة)</label>
                  <input
                    type="number"
                    min="1"
                    max="180"
                    value={composeDuration}
                    onChange={(e) => setComposeDuration(Number(e.target.value))}
                    className="w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between font-black text-slate-800">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 size={15} className="text-emerald-600" />
                    الأسئلة المعتمدة المتاحة ({availableComposeQuestions.length})
                  </span>
                  <span className="text-indigo-700">تم اختيار {selectedComposeQuestionIds.length} سؤال</span>
                </div>
                {composeQuestionsLoading ? (
                  <p role="status" className="text-slate-500 font-bold">جارٍ تحميل الأسئلة المعتمدة من الخادم…</p>
                ) : availableComposeQuestions.length === 0 ? (
                  <p className="text-amber-800 font-bold">لا توجد أسئلة معتمدة متاحة لهذه المادة حاليًا.</p>
                ) : (
                  <div className="max-h-40 overflow-y-auto space-y-1.5">
                    {availableComposeQuestions.map((q) => {
                      const checked = selectedComposeQuestionIds.includes(q.id);
                      return (
                        <label key={q.id} className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white p-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedComposeQuestionIds((prev) =>
                                prev.includes(q.id) ? prev.filter((id) => id !== q.id) : [...prev, q.id],
                              )
                            }
                            className="mt-0.5 rounded text-indigo-600"
                          />
                          <span className="min-w-0 flex-1 font-bold text-slate-800">
                            <span className="text-indigo-700 font-mono ml-1">{q.questionCode}</span>
                            {q.text || 'سؤال مصور'}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 bg-gray-50 border-t border-gray-100 flex justify-end gap-2">
              <button onClick={() => setComposeModalOpen(false)} className="px-4 py-2 rounded-xl border border-gray-200 bg-white text-gray-700 text-xs font-bold hover:bg-gray-100 cursor-pointer">
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void handleComposeSave()}
                disabled={savingCompose || teacherHasNoAssignment || selectedComposeQuestionIds.length === 0}
                className="px-5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black hover:bg-indigo-700 shadow-sm flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {savingCompose ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                <span>{roleMode === 'teacher' ? 'حفظ وإرسال للمراجعة' : 'اعتماد ونشر الاختبار بالمدرسة'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Workflow confirmation: names the exact effect before it happens */}
      {workflowConfirm && workflowActionFor(workflowConfirm.workflowStatus) ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div role="alertdialog" aria-modal="true" aria-label="تأكيد تغيير حالة الاختبار" className="w-full max-w-md rounded-3xl bg-white p-6 text-right shadow-2xl">
            <h3 className="text-base font-black text-gray-900">
              {workflowActionFor(workflowConfirm.workflowStatus)?.buttonLabel}: {workflowConfirm.title}
            </h3>
            <p className="mt-2 text-sm font-bold leading-relaxed text-gray-600">
              {workflowActionFor(workflowConfirm.workflowStatus)?.confirmText}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWorkflowConfirm(null)}
                disabled={workflowBusyId === workflowConfirm.id}
                className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => void runWorkflowAction(workflowConfirm)}
                disabled={workflowBusyId === workflowConfirm.id}
                className="rounded-xl bg-indigo-600 px-5 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {workflowBusyId === workflowConfirm.id
                  ? 'جارٍ التنفيذ…'
                  : `تأكيد ${workflowActionFor(workflowConfirm.workflowStatus)?.buttonLabel}`}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* AI PDF/Image Exam Generator Modal */}
      <AiExamGeneratorModal
        isOpen={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        schoolId={schoolId}
        onCreated={handleAiCreated}
      />
    </div>
  );
};
