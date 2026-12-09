import assert from 'node:assert/strict';
import test from 'node:test';

import {
  HOMEPAGE_ADMIN_HREF,
  PLATFORM_FONTS_ADMIN_HREF,
  isHomepageLocation,
  isPlatformFontsLocation,
} from './navigation.ts';

test('admin hrefs use the direct routes, not the broken doubled hash form', () => {
  assert.equal(HOMEPAGE_ADMIN_HREF, '/admin-dashboard/homepage');
  assert.equal(PLATFORM_FONTS_ADMIN_HREF, '/admin-dashboard/platform-fonts');
  assert.ok(!HOMEPAGE_ADMIN_HREF.includes('#'));
  assert.ok(!PLATFORM_FONTS_ADMIN_HREF.includes('#'));
});

test('isHomepageLocation accepts the direct route', () => {
  assert.equal(
    isHomepageLocation({ pathname: '/admin-dashboard/homepage', search: '', hash: '' }),
    true,
  );
  assert.equal(
    isHomepageLocation({ pathname: '/admin-dashboard/homepage/', search: '', hash: '' }),
    true,
  );
});

test('isHomepageLocation still accepts the legacy hash form', () => {
  assert.equal(
    isHomepageLocation({ pathname: '/admin-dashboard', search: '', hash: '#/admin-dashboard?tab=homepage' }),
    true,
  );
  assert.equal(
    isHomepageLocation({ pathname: '/admin-dashboard', search: '?tab=homepage', hash: '' }),
    true,
  );
  assert.equal(
    isHomepageLocation({ pathname: '/admin-dashboard', search: '', hash: '' }),
    false,
  );
});

test('isPlatformFontsLocation accepts the direct route and the legacy hash form', () => {
  assert.equal(
    isPlatformFontsLocation({ pathname: '/admin-dashboard/platform-fonts', search: '', hash: '' }),
    true,
  );
  assert.equal(
    isPlatformFontsLocation({ pathname: '/admin-dashboard', search: '', hash: '#/admin-dashboard?tab=platform-fonts' }),
    true,
  );
  assert.equal(
    isPlatformFontsLocation({ pathname: '/admin-dashboard', search: '', hash: '' }),
    false,
  );
});

test('homepage and fonts locations stay distinct', () => {
  assert.equal(
    isHomepageLocation({ pathname: '/admin-dashboard/platform-fonts', search: '', hash: '' }),
    false,
  );
  assert.equal(
    isPlatformFontsLocation({ pathname: '/admin-dashboard/homepage', search: '', hash: '' }),
    false,
  );
});
