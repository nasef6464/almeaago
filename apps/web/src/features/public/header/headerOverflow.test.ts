import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The header is split into focused child components; scan the whole header
// source surface so every reachability, overflow and logout assertion covers
// the markup and handlers wherever they live.
const headerSource = () =>
  ['OriginalHeader.tsx', 'dependencies/DesktopNavMenu.tsx', 'dependencies/MobileMenu.tsx', 'dependencies/UserMenu.tsx']
    .map((name) => readFileSync(new URL('./' + name, import.meta.url), 'utf8'))
    .join('\n');
// Tablet width (820) cannot fit brand + full nav + account actions, so the
// full nav appears only on large screens and the menu button (with its
// navigation panel) serves tablet and below. Clipping alone would hide
// controls; every control must stay reachable, including by keyboard.
test('header keeps every control reachable at tablet and desktop widths', () => {
  const source = headerSource();
  assert.match(source, /aria-label="التنقل الرئيسي" className="hidden xl:flex/);
  assert.match(source, /className="xl:hidden relative [^"]*aria-expanded:z-50/);
  assert.match(source, /navigationOpenerRef\.current = event\.currentTarget/);
  assert.match(source, /aria-label="قائمة التنقل الكاملة" className="fixed/);
  assert.match(source, /aria-expanded=\{isMobileMenuOpen\}/);
  assert.match(source, /aria-expanded=\{isUserMenuOpen\}/);
  assert.match(source, /onFocus=\{\(\) => setActiveDropdown\(item\.id\)\}/);
  assert.doesNotMatch(source, /aria-label="التنقل الرئيسي" className="[^"]*overflow-x-clip/);
  assert.match(source, /المزيد/);
});

// Brand + account are shrink-0, so six shrink-0 nav items plus a 260px user
// name overflow the max-w-7xl container at desktop widths. At most four nav
// items are measured for fit; the rest remain reachable from "المزيد" (which opens the
// full navigation panel), and the user name is shortened and deferred.
test('header inline navigation and user name cannot overflow the container', () => {
  const source = headerSource();
  assert.match(source, /navigationMenu\.slice\(0, 4\)/);
  assert.doesNotMatch(source, /navigationMenu\.slice\(0, 6\)/);
  assert.match(source, /navigationMenu\.length > visibleDesktopItems/);
  assert.match(source, /used \+ gap \+ width > available/);
  assert.match(source, /ref=\{desktopDrawerCloseRef\}\s*onClick=\{closeNavigation\}/);
  assert.doesNotMatch(source, /max-w-\[260px\]/);
  assert.doesNotMatch(source, /max-w-\[200px\]/);
  assert.match(source, /hidden 2xl:block text-right/);
  assert.match(source, /max-w-\[120px\] truncate/);
});

// Logout must not fail silently: an error is shown and navigation happens
// only after the logout request succeeds.
test('header logout surfaces errors and navigates only after success', () => {
  const source = headerSource();
  assert.match(source, /logoutError/);
  assert.match(source, /role="alert"[^>]*>\s*\{logoutError\}/);
  const handler = source.slice(source.indexOf('data-logout-explicit'));
  assert.match(handler, /try \{[\s\S]*await logout\(\);[\s\S]*navigate\('\/\?auth=login'/);
  assert.match(handler, /catch/);
  assert.match(handler, /disabled=\{logoutBusy\}/);
});
