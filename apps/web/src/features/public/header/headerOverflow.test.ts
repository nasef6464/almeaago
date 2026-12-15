import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Tablet width (820) cannot fit brand + full nav + account actions, so the
// full nav appears only on large screens and the menu button (with its
// navigation panel) serves tablet and below. Clipping alone would hide
// controls; every control must stay reachable, including by keyboard.
test('header keeps every control reachable at tablet and desktop widths', () => {
  const source = readFileSync(new URL('./OriginalHeader.tsx', import.meta.url), 'utf8');
  assert.match(source, /aria-label="التنقل الرئيسي" className="hidden xl:flex/);
  assert.match(source, /className="xl:hidden[^"]*"[^>]*\n?\s*onClick=\{\(\) => setIsMobileMenuOpen/);
  assert.match(source, /aria-label="قائمة التنقل الكاملة" className="fixed/);
  assert.match(source, /aria-expanded=\{isMobileMenuOpen\}/);
  assert.match(source, /aria-expanded=\{isUserMenuOpen\}/);
  assert.match(source, /onFocus=\{\(\) => setActiveDropdown\(item\.id\)\}/);
  assert.doesNotMatch(source, /aria-label="التنقل الرئيسي" className="[^"]*overflow-x-clip/);
  assert.match(source, /المزيد/);
});

// Brand + account are shrink-0, so six shrink-0 nav items plus a 260px user
// name overflow the max-w-7xl container at desktop widths. At most four nav
// items stay inline; the rest remain reachable from "المزيد" (which opens the
// full navigation panel), and the user name is shortened and deferred.
test('header inline navigation and user name cannot overflow the container', () => {
  const source = readFileSync(new URL('./OriginalHeader.tsx', import.meta.url), 'utf8');
  assert.match(source, /navigationMenu\.slice\(0, 4\)/);
  assert.doesNotMatch(source, /navigationMenu\.slice\(0, 6\)/);
  assert.match(source, /navigationMenu\.length > 4/);
  assert.doesNotMatch(source, /max-w-\[260px\]/);
  assert.doesNotMatch(source, /max-w-\[200px\]/);
  assert.match(source, /hidden 2xl:block text-right/);
  assert.match(source, /max-w-\[120px\] truncate/);
});

// Logout must not fail silently: an error is shown and navigation happens
// only after the logout request succeeds.
test('header logout surfaces errors and navigates only after success', () => {
  const source = readFileSync(new URL('./OriginalHeader.tsx', import.meta.url), 'utf8');
  assert.match(source, /logoutError/);
  assert.match(source, /role="alert"[^>]*>\s*\{logoutError\}/);
  const handler = source.slice(source.indexOf('data-logout-explicit'));
  assert.match(handler, /try \{[\s\S]*await logout\(\);[\s\S]*navigate\('\/\?auth=login'/);
  assert.match(handler, /catch/);
  assert.match(handler, /disabled=\{logoutBusy\}/);
});

// On mobile the navigation panel must close with Escape wherever focus sits
// inside it, reset expanded stages, and return focus to the toggle.
test('mobile navigation panel closes with Escape and returns focus', () => {
  const source = readFileSync(new URL('./OriginalHeader.tsx', import.meta.url), 'utf8');
  assert.match(source, /const closeMobileMenu = React\.useCallback/);
  assert.match(source, /setExpandedMobileStageId\(null\)/);
  assert.match(source, /mobileMenuToggleRef\.current\?\.focus\(\)/);
  assert.match(source, /aria-controls="header-mobile-navigation"/);
  assert.match(source, /id="header-mobile-navigation"[\s\S]*onKeyDownCapture=\{\(event\) => \{ if \(event\.key === 'Escape'\)/);
});
