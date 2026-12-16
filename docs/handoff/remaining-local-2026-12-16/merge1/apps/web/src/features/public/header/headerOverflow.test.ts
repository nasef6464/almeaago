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
  assert.match(source, /navigationMenu\.slice\(0, 6\)/);
  assert.match(source, /المزيد/);
});
