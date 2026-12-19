import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../../shared/api/http';
import type { TeacherWorkspaceSchool } from '../api/organizations-client';

export interface TeacherAssessmentItem {
  id: string;
  title: string;
  kind: string;
  className: string;
  workflowStatus: string;
  isPublished: boolean;
  totalQuestions: number;
  participantsCount: number;
  totalStudents: number;
  avgScore: number;
}

interface TeacherAssessmentApiItem {
  id?: string | number | null;
  title?: string | null;
  kind?: string | null;
  workflowStatus?: string | null;
  isPublished?: boolean | null;
  totalQuestions?: number | null;
  version?: {
    title?: string | null;
    kind?: string | null;
  } | null;
}

interface UseTeacherAssessmentsArgs {
  selectedSchool: TeacherWorkspaceSchool | undefined;
  teacherStudentsCount: number;
  userId: string;
  getCsrfToken: () => Promise<string>;
  onFeedback: (msg: string) => void;
}

/**
 * Encapsulates loading and creating school-scoped teacher assessments.
 */
export function useTeacherAssessments({
  selectedSchool,
  teacherStudentsCount,
  userId,
  getCsrfToken,
  onFeedback,
}: UseTeacherAssessmentsArgs) {
  const [teacherAssessments, setTeacherAssessments] = useState<TeacherAssessmentItem[]>([]);
  const [creatingAssessment, setCreatingAssessment] = useState(false);

  const loadAssessments = useCallback(
    async (signal?: AbortSignal) => {
      if (!selectedSchool?.schoolId) {
        setTeacherAssessments([]);
        return;
      }
      setTeacherAssessments([]);
      try {
        const res = await apiFetch(
          `/api/v1/assessments?limit=100&ownerSchoolId=${encodeURIComponent(selectedSchool.schoolId)}`,
          {
            credentials: 'include',
            headers: { Accept: 'application/json' },
            signal,
          },
        );
        if (!res.ok) throw new Error('تعذر تحميل الاختبارات');
        const data = (await res.json()) as { items?: TeacherAssessmentApiItem[] };
        const items: TeacherAssessmentItem[] = (data.items || []).map((it) => ({
          id: String(it.id ?? ''),
          title: String(it.title ?? it.version?.title ?? ''),
          kind: String(it.kind ?? it.version?.kind ?? 'normal'),
          className: selectedSchool.assignments[0]?.className || '',
          workflowStatus: String(it.workflowStatus || 'draft'),
          isPublished: Boolean(it.isPublished),
          totalQuestions: Number(it.totalQuestions ?? 0),
          participantsCount: 0,
          totalStudents: teacherStudentsCount,
          avgScore: 0,
        }));
        setTeacherAssessments(items);
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setTeacherAssessments([]);
      }
    },
    [selectedSchool, teacherStudentsCount],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    void loadAssessments(ctrl.signal);
    return () => ctrl.abort();
  }, [loadAssessments]);

  const createAssessment = useCallback(
    async (title: string, kind: 'test' | 'drill', className: string): Promise<boolean> => {
      if (!title.trim() || !selectedSchool?.schoolId) return false;
      setCreatingAssessment(true);
      try {
        const csrf = await getCsrfToken().catch(() => '');
        const assignment =
          selectedSchool.assignments.find((a) => a.className === className) ||
          selectedSchool.assignments[0];
        const payload = {
          code: `TCH-${Date.now().toString(36).toUpperCase()}`,
          ownerType: 'school',
          ownerUserId: userId,
          ownerSchoolId: selectedSchool.schoolId,
          assignedTeacherId: userId,
          isVisible: false,
          version: {
            title: title.trim(),
            kind: kind === 'drill' ? 'drill' : 'normal',
            pathId: 'qudrat',
            subjectId: assignment?.subjectId || '',
            workflowStatus: 'draft',
          },
          sections: [],
          questions: [],
        };
        const res = await apiFetch('/api/v1/assessments', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-CSRF-Token': csrf,
          },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { message?: string };
          throw new Error(body.message || 'تعذر إنشاء مسودة الاختبار');
        }
        await loadAssessments();
        onFeedback(`✅ تم حفظ مسودة التكليف في الخادم ("${payload.version.title}") ويمكن رفعها للاعتماد.`);
        return true;
      } catch (err: unknown) {
        onFeedback(`❌ ${err instanceof Error ? err.message : 'تعذر إنشاء مسودة الاختبار'}`);
        return false;
      } finally {
        setCreatingAssessment(false);
      }
    },
    [selectedSchool, userId, getCsrfToken, loadAssessments, onFeedback],
  );

  return {
    teacherAssessments,
    creatingAssessment,
    createAssessment,
  };
}
