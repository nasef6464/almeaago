import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildHomepageHref,
  buildPlatformFontsHref,
  HOMEPAGE_ADMIN_HREF,
  isHomepageLocation,
  isPlatformFontsLocation,
  PLATFORM_FONTS_ADMIN_HREF,
} from './navigation.ts';

test('admin presentation links use direct canonical routes', () => {
  assert.equal(HOMEPAGE_ADMIN_HREF, '/admin-dashboard/homepage');
  assert.equal(PLATFORM_FONTS_ADMIN_HREF, '/admin-dashboard/platform-fonts');
  assert.equal(
    buildHomepageHref({ pathname: '/admin-dashboard/users', search: '?tab=old&school=s1', hash: '#/admin-dashboard?tab=old' }),
    '/admin-dashboard/homepage?school=s1',
  );
  assert.equal(
    buildPlatformFontsHref({ pathname: '/admin-dashboard', search: '', hash: '' }),
    '/admin-dashboard/platform-fonts',
  );
});

test('legacy hash-query admin links remain readable', () => {
  assert.equal(isHomepageLocation({ pathname: '/admin-dashboard', search: '', hash: '#/admin-dashboard?tab=homepage' }), true);
  assert.equal(isPlatformFontsLocation({ pathname: '/admin-dashboard', search: '?tab=platform-fonts', hash: '' }), true);
  assert.equal(isHomepageLocation({ pathname: '/admin-dashboard/homepage', search: '', hash: '' }), true);
  assert.equal(isPlatformFontsLocation({ pathname: '/admin-dashboard/platform-fonts', search: '', hash: '' }), true);
  assert.equal(isHomepageLocation({ pathname: '/admin-dashboard/users', search: '?tab=homepage', hash: '' }), false);
});
