import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyVisualSimilarity,
  detectCandidateRegionsFromImageData,
  hammingDistance,
  suggestSkillForText,
} from './smartQuestionFactory.ts';

test('detectCandidateRegionsFromImageData splits two separated dark ink bands', () => {
  const width = 120;
  const height = 100;
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(255); // white background
  const paintRect = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = (y * width + x) * 4;
        data[idx] = 20;
        data[idx + 1] = 20;
        data[idx + 2] = 20;
        data[idx + 3] = 255;
      }
    }
  };
  // Two distinct question regions separated by 20px whitespace
  paintRect(10, 10, 100, 35);
  paintRect(10, 55, 100, 85);

  const regions = detectCandidateRegionsFromImageData({ width, height, data }, { minGapPx: 8, minBandHeightPx: 12, paddingPx: 2 });
  assert.equal(regions.length, 2);
  assert.ok(regions[0].rect.y <= 10 && regions[0].rect.h >= 25);
  assert.ok(regions[1].rect.y >= 50 && regions[1].rect.h >= 30);
});

test('hammingDistance and classifyVisualSimilarity distinguish exact, near, and distinct hashes', () => {
  assert.equal(hammingDistance('0000000000000000', '0000000000000000'), 0);
  assert.equal(classifyVisualSimilarity(0), 'exact_visual');
  assert.equal(hammingDistance('000000000000000f', '0000000000000000'), 4);
  assert.equal(classifyVisualSimilarity(4), 'near_duplicate');
  assert.equal(classifyVisualSimilarity(10), 'similar');
  assert.equal(classifyVisualSimilarity(24), 'distinct');
});

test('suggestSkillForText matches Arabic normalized skill tokens', () => {
  const skills = [
    { id: 'sk-alg', name: 'الجبر والمعادلات الخطية', code: 'ALG-01' },
    { id: 'sk-geo', name: 'الهندسة والزوايا', code: 'GEO-01' },
  ];
  const res = suggestSkillForText('أوجد قيمة س في المعادلات الخطية التالية', skills);
  assert.ok(res);
  assert.equal(res.skillId, 'sk-alg');
});
