import type { AuthUser } from '../../../auth/api/auth-types';

/** Auth user enriched by the header adapter with legacy display and school fields. */
export type HeaderUser = AuthUser & {
  displayName: string;
  photoURL: string;
  schoolId?: string;
  groupIds?: string[];
  managedPathIds?: string[];
  managedSubjectIds?: string[];
};

/** Resolves the role-appropriate dashboard route for a session user. */
export type DashboardPathResolver = (role?: string | null, targetUser?: HeaderUser | null) => string;
