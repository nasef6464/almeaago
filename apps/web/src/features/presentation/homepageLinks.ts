export const defaultHomepageCoursesLink = { label: 'تصفح الدورات', href: '/courses' } as const;

export function homepageHref(value:string|undefined,fallback:string){const raw=value?.trim()||fallback;return /^(https?:\/\/|\/(?!\/)|#)/i.test(raw)?raw:fallback;}
