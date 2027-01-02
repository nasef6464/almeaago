import type { WhiteboardElement, WhiteboardPoint } from '../../api/classroom-types';

/**
 * Whiteboard coordinates are stored normalized to the board (0..1 on each
 * axis), never as device pixels: a stroke drawn on the teacher's wide
 * screen must land at the same relative place on a student tablet/phone.
 * Elements saved before normalization hold pixel coordinates on an unknown
 * board; they are detected by magnitude and scaled from a 1000x625
 * reference board instead of rendering at raw pixels.
 */
export const LEGACY_BOARD_WIDTH = 1000;
export const LEGACY_BOARD_HEIGHT = 625;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const round4 = (value: number) => Math.round(value * 10000) / 10000;

export function normalizePoint(px: number, py: number, width: number, height: number): WhiteboardPoint {
  if (!(width > 0) || !(height > 0)) return { x: 0, y: 0 };
  return { x: round4(clamp01(px / width)), y: round4(clamp01(py / height)) };
}

function elementCoords(el: WhiteboardElement): number[] {
  const coords: number[] = [];
  for (const point of el.points ?? []) coords.push(point.x, point.y);
  for (const value of [el.startX, el.startY, el.endX, el.endY]) {
    if (typeof value === 'number') coords.push(value);
  }
  return coords;
}

export function isLegacyElement(el: WhiteboardElement): boolean {
  return elementCoords(el).some((value) => Math.abs(value) > 1.5);
}

/** Convert a stored element to pixel coordinates for a width x height board. */
export function denormalizeElement(el: WhiteboardElement, width: number, height: number): WhiteboardElement {
  const legacy = isLegacyElement(el);
  const scaleX = legacy ? width / LEGACY_BOARD_WIDTH : width;
  const scaleY = legacy ? height / LEGACY_BOARD_HEIGHT : height;
  const strokeScale = Math.min(2, Math.max(0.4, width / LEGACY_BOARD_WIDTH));
  const out: WhiteboardElement = { ...el, strokeWidth: (el.strokeWidth || 4) * strokeScale };
  if (el.points) out.points = el.points.map((point) => ({ x: point.x * scaleX, y: point.y * scaleY }));
  if (typeof el.startX === 'number') out.startX = el.startX * scaleX;
  if (typeof el.endX === 'number') out.endX = el.endX * scaleX;
  if (typeof el.startY === 'number') out.startY = el.startY * scaleY;
  if (typeof el.endY === 'number') out.endY = el.endY * scaleY;
  return out;
}

/** CSS position for overlay elements (formulas): percent when normalized. */
export function overlayPosition(el: WhiteboardElement): { left: string; top: string } {
  if (isLegacyElement(el)) {
    return { left: `${el.startX ?? 40}px`, top: `${el.startY ?? 40}px` };
  }
  return {
    left: `${clamp01(el.startX ?? 0.04) * 100}%`,
    top: `${clamp01(el.startY ?? 0.04) * 100}%`,
  };
}
