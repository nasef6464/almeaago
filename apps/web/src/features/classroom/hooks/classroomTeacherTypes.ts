import type {
  TeacherWorkspaceAssignment,
  TeacherWorkspaceSchool,
} from '../../organizations/api/organizations-client';

export type ClassroomTeacherScope = {
  school: TeacherWorkspaceSchool;
  assignment: TeacherWorkspaceAssignment;
};
