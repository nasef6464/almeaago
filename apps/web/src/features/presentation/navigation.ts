export const PLATFORM_FONTS_ADMIN_HREF = '/admin-dashboard/platform-fonts';
export const HOMEPAGE_ADMIN_HREF = '/admin-dashboard/homepage';

type AdminLocation = { pathname: string; search: string; hash: string };

// Direct routes are canonical. Hash-query URLs remain readable so old
// bookmarks and copied admin links keep opening the same workspace.
function isLegacyAdminTab(location: AdminLocation, tab: string): boolean {
  const path = location.pathname.replace(/\/+$/, '');
  if (path !== '/admin-dashboard') return false;
  const hashQuery = location.hash.includes('?') ? location.hash.split('?')[1] : '';
  return new URLSearchParams(hashQuery || location.search).get('tab') === tab;
}

export function isPlatformFontsLocation(location: AdminLocation): boolean {
  return location.pathname.replace(/\/+$/, '') === PLATFORM_FONTS_ADMIN_HREF
    || isLegacyAdminTab(location, 'platform-fonts');
}

export function isHomepageLocation(location: AdminLocation): boolean {
  return location.pathname.replace(/\/+$/, '') === HOMEPAGE_ADMIN_HREF
    || isLegacyAdminTab(location, 'homepage');
}

function buildAdminHref(location: AdminLocation, href: string): string {
  const query = new URLSearchParams(location.search);
  query.delete('tab');
  return `${href}${query.size ? `?${query.toString()}` : ''}`;
}

export function buildPlatformFontsHref(location: AdminLocation): string {
  return buildAdminHref(location, PLATFORM_FONTS_ADMIN_HREF);
}

export function buildHomepageHref(location: AdminLocation): string {
  return buildAdminHref(location, HOMEPAGE_ADMIN_HREF);
}
