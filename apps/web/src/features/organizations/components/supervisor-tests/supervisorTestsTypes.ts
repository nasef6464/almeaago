import type { TeacherSupportGroup } from '../../utils/teacherSupportGroup';
import type { LearnerQuestionPresentation } from '../../../../shared/questionPresentation';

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
  accessType?: string;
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
    avgScore: number;
    highestScore?: number;
    lowestScore?: number;
  };
  sampleQuestions?: Array<{
    id: string;
    number: number;
    skill: string;
    text: string;
    options: string[];
    learnerPresentation?: LearnerQuestionPresentation;
    correctIndex: number;
    successRate: number;
  }>;
}

export type SchoolComposeIntent = { title: string; kind: "normal" | "drill"; skillId?: string; requestId: number };

export interface SupervisorTestsManagerProps {
  supportGroup?: TeacherSupportGroup;
  onClearSupportGroup?: () => void;
  composeIntent?: SchoolComposeIntent;
  schoolId?: string;
  classes?: Array<{ id: string; name: string }>;
  students?: Array<{ id: string; name: string; className: string }>;
  onAssignToStudent?: (studentId: string, testId: string) => void;
  roleMode?: 'supervisor' | 'teacher' | 'director';
  // Teacher mode only: teaching assignments whose subjectId bounds every
  // path/subject option and picker request. The server still enforces scope.
  teacherAssignments?: Array<{ subjectId?: string | null; classId?: string }>;
}

export type SchoolPublishExam = Pick<AssessmentItem, 'id' | 'title' | 'revision' | 'subjectId'>;

export type SupervisorTestsScope = {
  supportGroup?: TeacherSupportGroup;
  onClearSupportGroup?: () => void;
  composeIntent?: SchoolComposeIntent;
  schoolId?: string;
  classes: Array<{ id: string; name: string }>;
  students: Array<{ id: string; name: string; className: string }>;
  onAssignToStudent?: (studentId: string, testId: string) => void;
  roleMode: 'supervisor' | 'teacher' | 'director';
  teacherAssignments: NonNullable<SupervisorTestsManagerProps['teacherAssignments']>;
  schoolListReadOnly: boolean;
  directSchoolDraft: boolean;
};
