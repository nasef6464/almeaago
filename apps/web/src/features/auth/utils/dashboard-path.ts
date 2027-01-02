import type { AuthUser } from '../api/auth-types';
import { homePathForUser, type TeacherPersonas } from './role-guard';

/**
 * Landing path after login. Teacher personas are only known after the
 * teacher-workspace read; without them a teacher lands on the school
 * dashboard, whose guard redirects a pure platform trainer to the
 * trainer dashboard instead of stranding them on an empty school page.
 */
export function dashboardPathFor(user: AuthUser, personas?: TeacherPersonas | null) {
  return homePathForUser(user, personas);
}
