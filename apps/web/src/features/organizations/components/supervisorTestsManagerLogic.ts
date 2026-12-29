// Pure decisions for SupervisorTestsManager, kept separate so the teacher
// scope, list-card mapping and workflow transitions are unit-testable
// without rendering. The server remains the authority on scope: this only
// stops the UI from offering/requesting subjects outside the assignment.

export interface TeacherAssignmentScope {
  subjectId?: string | null;
}

export interface TaxonomyPathOption {
  id: string;
  name: string;
}

export interface TaxonomySubjectOption {
  id: string;
  pathId: string;
  name: string;
}

export interface TeacherComposeScope<
  P extends TaxonomyPathOption = TaxonomyPathOption,
  S extends TaxonomySubjectOption = TaxonomySubjectOption,
> {
  hasAssignment: boolean;
  pathOptions: P[];
  subjectOptions: S[];
  defaultPathId: string;
  defaultSubjectId: string;
}

/**
 * Restrict compose path/subject options to the teacher's assigned subjects.
 * Order follows the assignments (first assignment is the default); taxonomy
 * order never leaks an unassigned subject in as a default. An assigned
 * subject missing from taxonomy yields no scope rather than a fallback.
 */
export function resolveTeacherComposeScope<
  P extends TaxonomyPathOption,
  S extends TaxonomySubjectOption,
>(
  assignments: TeacherAssignmentScope[],
  paths: P[],
  subjects: S[],
): TeacherComposeScope<P, S> {
  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));
  const pathById = new Map(paths.map((path) => [path.id, path]));
  const subjectOptions: S[] = [];
  const pathOptions: P[] = [];
  const seenSubjects = new Set<string>();
  const seenPaths = new Set<string>();

  for (const assignment of assignments) {
    const subjectId = assignment.subjectId?.trim();
    if (!subjectId || seenSubjects.has(subjectId)) continue;
    const subject = subjectById.get(subjectId);
    if (!subject) continue;
    const path = pathById.get(subject.pathId);
    if (!path) continue;
    seenSubjects.add(subjectId);
    subjectOptions.push(subject);
    if (!seenPaths.has(path.id)) {
      seenPaths.add(path.id);
      pathOptions.push(path);
    }
  }

  return {
    hasAssignment: subjectOptions.length > 0,
    pathOptions,
    subjectOptions,
    defaultPathId: subjectOptions[0]?.pathId ?? '',
    defaultSubjectId: subjectOptions[0]?.id ?? '',
  };
}

export interface AssessmentSummaryPayload {
  id: string;
  code?: string;
  title?: string;
  kind?: string;
  normalMode?: string;
  workflowStatus?: string;
  revision?: number;
  isPublished?: boolean;
  accessType?: string;
  pathId?: string;
  subjectId?: string;
  questionCount?: number | null;
  timeLimitSeconds?: number | null;
  targetClassNames?: string[] | null;
  version?: {
    title?: string;
    kind?: string;
    normalMode?: string;
    pathId?: string;
    subjectId?: string;
    timeLimitSeconds?: number | null;
  };
}

export interface MappedAssessmentSummary {
  id: string;
  code: string;
  title: string;
  kind: string;
  workflowStatus: string;
  revision: number;
  isPublished: boolean;
  accessType?: string;
  pathId?: string;
  subjectId?: string;
  durationMinutes?: number;
  totalQuestions?: number;
  targetClassNames: string[];
  className: string;
}

/**
 * Map one list Summary to the card fields. The card must agree with the
 * preview, so counts/duration/classes come from the payload itself; an
 * untargeted test says so instead of claiming every class.
 */
export function mapAssessmentSummary(item: AssessmentSummaryPayload): MappedAssessmentSummary {
  const targetClassNames = (item.targetClassNames ?? []).filter((name) => name.trim() !== '');
  const timeLimitSeconds = item.timeLimitSeconds ?? item.version?.timeLimitSeconds;
  return {
    id: item.id,
    code: item.code || '',
    title: item.title ?? item.version?.title ?? '',
    kind: (item.normalMode ?? item.version?.normalMode) === 'practice' ? 'drill' : item.kind ?? item.version?.kind ?? 'normal',
    workflowStatus: item.workflowStatus || '',
    revision: Number(item.revision ?? 1),
    isPublished: Boolean(item.isPublished),
    ...(item.accessType ? { accessType: item.accessType } : {}),
    pathId: item.pathId ?? item.version?.pathId,
    subjectId: item.subjectId ?? item.version?.subjectId,
    durationMinutes: timeLimitSeconds != null ? Math.ceil(timeLimitSeconds / 60) : undefined,
    totalQuestions: item.questionCount ?? undefined,
    targetClassNames,
    className: targetClassNames.length > 0 ? targetClassNames.join('، ') : 'غير مستهدف لفصل',
  };
}

export interface WorkflowAction {
  nextStatus: 'pending_review' | 'approved' | 'draft';
  publish: boolean;
  buttonLabel: string;
  confirmText: string;
  successText: (title: string) => string;
}

/**
 * One explicit step per action. Draft/rejected only move to pending review
 * (never straight to approved+published in a single click); approving a
 * pending test also publishes it, and the confirmation says so.
 */
export function workflowActionFor(status: string): WorkflowAction | null {
  switch (status) {
    case 'draft':
    case 'rejected':
      return {
        nextStatus: 'pending_review',
        publish: false,
        buttonLabel: 'رفع للمراجعة',
        confirmText: 'سيتحول الاختبار إلى «قيد المراجعة» فقط، ولن يُعتمد ولن يُنشر في هذه الخطوة.',
        successText: (title) => `تم رفع "${title}" إلى قيد المراجعة. لم يُعتمد ولم يُنشر بعد.`,
      };
    case 'pending_review':
      return {
        nextStatus: 'approved',
        publish: true,
        buttonLabel: 'اعتماد ونشر',
        confirmText: 'سيتم اعتماد الاختبار ونشره، فيصبح متاحًا للطلاب المستهدفين بحسب توجيهه.',
        successText: (title) => `تم اعتماد ونشر "${title}" بنجاح.`,
      };
    case 'approved':
      return {
        nextStatus: 'draft',
        publish: false,
        buttonLabel: 'إرجاع لمسودة',
        confirmText: 'سيتحول الاختبار إلى مسودة مع إيقاف نشره، فلن يبقى متاحًا للطلاب.',
        successText: (title) => `تم تحويل "${title}" إلى مسودة وإيقاف نشره.`,
      };
    default:
      return null;
  }
}
