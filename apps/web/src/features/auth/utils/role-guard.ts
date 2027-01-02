import type { AuthUser, UserRole } from '../api/auth-types';

/**
 * One route guard contract for every dashboard persona.
 *
 * Server roles stay exactly as they are (student / teacher / supervisor /
 * school_admin / parent / admin); there is no vice-principal role. The
 * platform trainer is a persona of the teacher role, resolved server-side
 * through the teacher-workspace personas (active trainer scope), never
 * inferred from fields the session payload does not carry.
 */
export type GuardPersona =
  | 'student'
  | 'teacher'
  | 'supervisor'
  | 'school_admin'
  | 'parent'
  | 'trainer'
  | 'admin';

export interface TeacherPersonas {
  platformTrainer: boolean;
  schoolTeacher: boolean;
}

export const PERSONA_DASHBOARD_PATH: Record<GuardPersona, string> = {
  student: '/dashboard',
  teacher: '/school-teacher-dashboard',
  supervisor: '/supervisor-dashboard',
  school_admin: '/school-director-dashboard',
  parent: '/parent-dashboard',
  trainer: '/instructor-dashboard',
  admin: '/admin-dashboard',
};

// Route-level roles per persona. Trainer scope itself is verified in-page
// against the server (trainer scope / overview), so a teacher without an
// active scope gets an explicit in-page state instead of a silent shell.
const PERSONA_ROLES: Record<GuardPersona, UserRole[]> = {
  student: ['student'],
  teacher: ['teacher'],
  supervisor: ['supervisor'],
  school_admin: ['school_admin'],
  parent: ['parent'],
  trainer: ['teacher', 'admin'],
  admin: ['admin'],
};

type RoleBearer = Pick<AuthUser, 'role' | 'roles'> | null | undefined;

export function hasRole(user: RoleBearer, role: UserRole): boolean {
  if (!user) return false;
  return user.role === role || (user.roles?.includes(role) ?? false);
}

export function hasPersona(user: RoleBearer, persona: GuardPersona): boolean {
  return PERSONA_ROLES[persona].some((role) => hasRole(user, role));
}

export function isPurePlatformTrainer(personas: TeacherPersonas | null | undefined): boolean {
  return Boolean(personas?.platformTrainer && !personas.schoolTeacher);
}

/**
 * Where a teacher lands. A pure platform trainer goes to the trainer
 * dashboard; a teacher with a school (or unknown personas, where the
 * school-dashboard guard resolves and redirects a pure trainer) goes to
 * the school dashboard.
 */
export function teacherLandingPath(personas?: TeacherPersonas | null): string {
  return isPurePlatformTrainer(personas)
    ? PERSONA_DASHBOARD_PATH.trainer
    : PERSONA_DASHBOARD_PATH.teacher;
}

// Staff priority for multi-role accounts, matching the student-dashboard
// bounce order that existed before this unification.
const HOME_PRIORITY: GuardPersona[] = [
  'admin',
  'school_admin',
  'supervisor',
  'teacher',
  'parent',
  'student',
];

export function homePathForUser(
  user: RoleBearer,
  personas?: TeacherPersonas | null,
): string {
  if (!user) return '/login';
  for (const persona of HOME_PRIORITY) {
    if (!hasPersona(user, persona)) continue;
    if (persona === 'teacher') return teacherLandingPath(personas);
    return PERSONA_DASHBOARD_PATH[persona];
  }
  return PERSONA_DASHBOARD_PATH.student;
}

export type RoleGuardDecision =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'forbidden'; homePath: string }
  | { status: 'allowed' };

export function evaluateRoleGuard(input: {
  loading: boolean;
  user: RoleBearer;
  allowed: GuardPersona[];
}): RoleGuardDecision {
  if (input.loading) return { status: 'loading' };
  if (!input.user) return { status: 'unauthenticated' };
  if (input.allowed.some((persona) => hasPersona(input.user, persona))) {
    return { status: 'allowed' };
  }
  return { status: 'forbidden', homePath: homePathForUser(input.user) };
}
