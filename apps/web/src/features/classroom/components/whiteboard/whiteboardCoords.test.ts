import assert from 'node:assert/strict';
import test from 'node:test';
import { denormalizeElement, isLegacyElement, normalizePoint, overlayPosition } from './whiteboardCoords.ts';
import type { WhiteboardElement } from '../../api/classroom-types.ts';

test('a stroke lands at the same relative place on teacher and student boards', () => {
  const point = normalizePoint(720, 270, 1440, 540);
  assert.deepEqual(point, { x: 0.5, y: 0.5 });
  const el: WhiteboardElement = {
    id: 'e1', tool: 'pen', color: '#000', strokeWidth: 4,
    points: [point, normalizePoint(1440, 540, 1440, 540)],
  };
  const tablet = denormalizeElement(el, 820, 460);
  assert.deepEqual(tablet.points, [{ x: 410, y: 230 }, { x: 820, y: 460 }]);
  const phone = denormalizeElement(el, 390, 420);
  assert.deepEqual(phone.points?.[0], { x: 195, y: 210 });
});

test('normalize clamps outside-board points', () => {
  assert.deepEqual(normalizePoint(-50, 9999, 1000, 500), { x: 0, y: 1 });
});

test('legacy pixel elements are scaled from the reference board, not raw', () => {
  const legacy: WhiteboardElement = {
    id: 'old', tool: 'line', color: '#000', strokeWidth: 4,
    startX: 500, startY: 312.5, endX: 1000, endY: 625,
  };
  assert.equal(isLegacyElement(legacy), true);
  const scaled = denormalizeElement(legacy, 390, 420);
  assert.equal(scaled.startX, 195);
  assert.equal(scaled.startY, 210);
  assert.equal(scaled.endX, 390);
});

test('formula overlay uses percent for normalized and pixels for legacy', () => {
  const modern: WhiteboardElement = { id: 'f', tool: 'formula', color: '#000', strokeWidth: 4, startX: 0.25, startY: 0.1 };
  assert.deepEqual(overlayPosition(modern), { left: '25%', top: '10%' });
  const legacy: WhiteboardElement = { id: 'f', tool: 'formula', color: '#000', strokeWidth: 4, startX: 120, startY: 80 };
  assert.deepEqual(overlayPosition(legacy), { left: '120px', top: '80px' });
});
