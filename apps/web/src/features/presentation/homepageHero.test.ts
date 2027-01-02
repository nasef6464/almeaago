import assert from 'node:assert/strict';
import test from 'node:test';

import { heroThumbImage } from './homepageHero.ts';

test('bundled hero images map to their generated thumb variant', () => {
  assert.equal(
    heroThumbImage('/images/daylight-qudrat-math.webp'),
    '/images/thumbs/daylight-qudrat-math.webp',
  );
  assert.equal(
    heroThumbImage('/images/homepage-hero-boy-platform.webp?v=20260512'),
    '/images/thumbs/homepage-hero-boy-platform.webp',
  );
});

test('admin-supplied URLs keep their original source', () => {
  assert.equal(heroThumbImage('https://cdn.example.com/hero.webp'), 'https://cdn.example.com/hero.webp');
  assert.equal(heroThumbImage('/uploads/hero.png'), '/uploads/hero.png');
});
