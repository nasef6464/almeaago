import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const React = require('react');
const { MemoryRouter } = require('react-router-dom');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const base = new URL('../../apps/web/src/features/public/', import.meta.url);
const paths = [
  { id: 'p', name: 'قدرات' },
  { id: 'child', parentPathId: 'p', name: 'فرعي' },
];
const levels = [{ id: 'l', pathId: 'p', name: 'المتوسطة' }];
const subjects = [{ id: 's', pathId: 'p', levelId: 'l', name: 'رياضيات' }];

function makeHomepageSettings(includeSchools = false) {
  return {
    brand: { logoUrl: '/saved.svg', logoText: 'منصة', logoAccentText: 'المئة' },
    navigation: {
      items: [
        { id: 'home', order: 0 },
        ...(includeSchools ? [] : [{ id: 'schools', visible: false }]),
      ],
    },
  };
}

const headerUrl = (path) => new URL('header/' + path, base);

// Resolve a component/module imported by the header (or any of its child
// components) relative to the importing file, so the split remains fully
// rendered rather than stubbed.
function resolveHeaderFile(id, fromUrl) {
  const target = new URL(id, fromUrl);
  return ['', '.tsx', '.ts', '.js'].map((ext) => new URL(target.href + ext)).find((candidate) => existsSync(candidate));
}

function load(code, user, { includeSchools = false, includeBadge = false } = {}, fileUrl = headerUrl('OriginalHeader.tsx')) {
  const mod = { exports: {} };
  const homepageSettings = makeHomepageSettings(includeSchools);
  const resolve = (id) => {
    if (id === 'react' || id === 'react/jsx-runtime' || id === 'react-router-dom' || id === 'lucide-react') {
      return require(id);
    }
    if (/StudentExperienceContext|learning\/navigation/.test(id)) {
      return {
        useStudentExperience: () => ({
          paths,
          levels,
          subjects,
          homepageSettings,
          scope: { navigationPathVisible: () => true, matchesNavigationContent: () => true },
        }),
        StudentNavigationProvider: ({ children }) => children,
        StudentPathBar: () => null,
      };
    }
    if (/AuthContext|authAdapter|AuthProvider/.test(id)) {
      return {
        useAuth: () => ({ user, logout: async () => {} }),
        afterHeaderLoginPath: () => '/dashboard',
      };
    }
    if (/useStore|headerStore/.test(id)) {
      return { useStore: () => ({ paths, levels, subjects, cartItems: [] }) };
    }
    if (/services\/api|headerApi/.test(id)) {
      return { api: {}, isStagingEnv: false };
    }
    if (/ThemeToggle/.test(id)) {
      return { ThemeToggle: () => React.createElement('button', { 'data-probe': 'theme' }) };
    }
    if (/NotificationBell/.test(id)) {
      return { NotificationBell: () => React.createElement('button', { 'data-probe': 'notifications' }) };
    }
    if (/SearchModal/.test(id)) {
      return { SearchModal: () => null };
    }
    if (/HeaderAuthModal/.test(id)) {
      return { HeaderAuthModal: () => null };
    }
    if (/StudentMembershipBadge/.test(id)) {
      return {
        StudentMembershipBadge: includeBadge
          ? () => React.createElement('span', { 'data-probe': 'membership-badge' }, 'حساب تجريبي مجاني')
          : () => null,
      };
    }
    if (/useHomepageSettings/.test(id)) {
      return { useHomepageSettings: () => homepageSettings };
    }
    if (/content-client/.test(id)) {
      return { contentClient: {} };
    }
    if (/dashboard-path/.test(id)) {
      return { dashboardPathFor: () => '/dashboard' };
    }
    if (/\.\/navigation/.test(id)) {
      return load(readFileSync(headerUrl('navigation.ts'), 'utf8'), user, { includeSchools, includeBadge }, headerUrl('navigation.ts'));
    }
    if (/homepage-types|types|Sanitizer|sanitizeMojibake/.test(id)) {
      return {};
    }
    if (id.startsWith('.')) {
      const resolved = resolveHeaderFile(id, fileUrl);
      if (resolved) return load(readFileSync(resolved, 'utf8'), user, { includeSchools, includeBadge }, resolved);
    }
    throw Error('Unexpected header dependency ' + id);
  };
  new Function(
    'require',
    'module',
    'exports',
    ts.transpileModule(code, {
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    }).outputText,
  )(resolve, mod, mod.exports);
  return mod.exports;
}

const original = readFileSync(new URL('../../docs/migration/baselines/legacy-Header.tsx.txt', import.meta.url), 'utf8');
const target = () => readFileSync(new URL('header/OriginalHeader.tsx', base), 'utf8');

// Normalize only intentional shell deviations from the frozen legacy markup:
// the ARIA label on desktop <nav>, the empty StudentMembershipBadge host wrapper
// when stubbed, and the approved responsive/accessibility header fix (full menu
// below xl so tablet widths keep every control reachable, overflow clipping,
// non-shrinking brand/nav items, and aria-expanded/aria-haspopup state).
// The responsive account label keeps the full text in the account dropdown;
// the raised mobile toggle remains reachable above the open navigation panel.
// The mobile login button now has an aria-label while its text stays desktop-only.
const normalizeIntentionalShell = (html) =>
  html
    .replace('aria-label="تسجيل الدخول" ', '')
    .replace('<nav aria-label="التنقل الرئيسي" ', '<nav ')
    .replace('<div class="hidden lg:inline-flex items-center"></div>', '')
    .replace('font-sans overflow-x-clip dark:', 'font-sans dark:')
    .replace('gap-2 sm:gap-4 min-w-0 shrink-0', 'gap-2 sm:gap-4 min-w-0')
    .replace(
      'class="xl:hidden relative p-2 text-gray-600 hover:bg-gray-100 rounded-lg aria-expanded:z-50 aria-expanded:bg-white"',
      'class="md:hidden p-2 text-gray-600 hover:bg-gray-100 rounded-lg"',
    )
    .replace('class="hidden 2xl:block text-right"', 'class="hidden lg:block text-right"')
    .replace('max-w-[120px] truncate"', 'max-w-[200px] xl:max-w-[260px] truncate"')
    .replace('aria-label="فتح القائمة" aria-expanded="false"', 'aria-label="فتح القائمة"')
    .replace('px-3 sm:px-6 lg:px-6', 'px-3 sm:px-6 lg:px-8')
    .replace('h-16 sm:h-20 gap-2', 'h-16 sm:h-20 gap-3')
    .replace(
      'class="hidden xl:flex items-center gap-0.5 min-w-0 flex-1 justify-center"',
      'class="hidden md:flex items-center gap-1"',
    )
    .replace('class="hidden 2xl:block text-right"', 'class="hidden lg:block text-right"')
    .replace('max-w-[120px] truncate', 'max-w-[200px] xl:max-w-[260px] truncate')
    .replaceAll('class="relative group px-1.5 py-2 shrink-0"', 'class="relative group px-3 py-2"')
    .replaceAll('class="flex items-center gap-1.5 text-gray-700 font-bold hover:text-amber-500 transition-colors text-sm whitespace-nowrap"', 'class="flex items-center gap-2 text-gray-700 font-bold hover:text-amber-500 transition-colors text-sm"')
    .replaceAll('text-sm whitespace-nowrap"', 'text-sm"')
    .replace(
      'class="flex cursor-pointer items-center gap-2 hover:opacity-85 transition-opacity"',
      'class="flex items-center gap-2 hover:opacity-85 transition-opacity"',
    )
    .replace(
      'aria-label="قائمة المستخدم" aria-expanded="false" aria-haspopup="menu"',
      'aria-label="قائمة المستخدم"',
    );

for (const role of ['guest', 'student', 'admin', 'teacher', 'supervisor', 'school_admin', 'parent']) {
  test(`original complete header shell and controls for ${role}`, () => {
    const user =
      role === 'guest'
        ? null
        : {
            id: 'u',
            role,
            roles: [role],
            name: 'مستخدم',
            displayName: 'مستخدم',
            email: 'u@example.test',
            photoURL: '/avatar.png',
            avatarUrl: '/avatar.png',
          };
    const render = (Component) =>
      renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(Component, { onAuth: () => {} })));
    const markup = render(load(target(), user).Header);
    assert.match(markup, /<button class="xl:hidden relative p-2 text-gray-600 hover:bg-gray-100 rounded-lg aria-expanded:z-50 aria-expanded:bg-white" aria-label="فتح القائمة" aria-expanded="false"/u);
    if (user) {
      assert.match(markup, /class="hidden 2xl:block text-right"/u);
      assert.match(markup, /max-w-\[120px\] truncate" title="مستخدم"/u);
    }
    const actual = normalizeIntentionalShell(markup);
    const originalHTML = render(load(original, user).Header);
    // With the fixture's schools entry disabled, Other intentionally becomes a direct
    // link to its sole remaining child (Blog) once the retired pricing item is removed.
    const moreLegacyLink = /<a [^>]*href="\/"[^>]*>(?:(?!<\/a>).)*أخرى(?:(?!<\/a>).)*<\/a>/u;
    assert.match(originalHTML, moreLegacyLink, 'frozen baseline must have the original Other link');
    const expected = originalHTML.replace(moreLegacyLink, link => link.replace('href="/"', 'href="/blog"'));
    assert.equal(actual, expected);
  });
}

test('intentional platform additions (B2B StudentMembershipBadge + /for-schools) render when enabled', () => {
  const b2cUser = {
    id: 'u',
    role: 'student',
    roles: ['student'],
    name: 'طالب',
    displayName: 'طالب',
    email: 's@example.test',
    photoURL: '/avatar.png',
    avatarUrl: '/avatar.png',
  };
  const b2bUser = { ...b2cUser, schoolId: 'sch-1', schoolName: 'مدرسة تجريبية' };
  const b2cMod = load(target(), b2cUser, { includeSchools: true, includeBadge: true });
  const b2cHtml = renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(b2cMod.Header, {})));
  assert.doesNotMatch(b2cHtml, /data-probe="membership-badge"/);
  const mod = load(target(), b2bUser, { includeSchools: true, includeBadge: true });
  const html = renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(mod.Header, {})));
  assert.match(html, /data-probe="membership-badge"/);
  const nav = mod.Header ? load(readFileSync(new URL('header/navigation.ts', base), 'utf8'), b2bUser).buildHeaderNavigation({
    homepageSettings: makeHomepageSettings(true),
    paths,
    levels,
    subjects,
    user: b2bUser,
    scope: { navigationPathVisible: () => true },
  }) : [];
  assert.ok(JSON.stringify(nav).includes('/for-schools'));
});
