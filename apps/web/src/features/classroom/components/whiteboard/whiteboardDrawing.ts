import type { WhiteboardTheme, WhiteboardElement } from '../../api/classroom-types';
import { denormalizeElement } from './whiteboardCoords';

// Background drawing helper
export const drawBackground = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  currentTheme: WhiteboardTheme
) => {
  if (currentTheme === 'dark_chalkboard') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);

    // Chalkboard fine dust grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    const step = 30;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    return;
  }

  if (currentTheme === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (currentTheme === 'math_grid') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    const step = 24;
    for (let x = 0; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    return;
  }

  if (currentTheme === 'lined') {
    ctx.fillStyle = '#fefefe';
    ctx.fillRect(0, 0, w, h);

    // Red margin line
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(w - 60, 0);
    ctx.lineTo(w - 60, h);
    ctx.stroke();

    // Horizontal lines
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    const step = 32;
    for (let y = 40; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }
};

// Helper to draw single element. Stored coordinates are normalized to the
// board; width/height are this canvas's CSS size.
export const drawElement = (ctx: CanvasRenderingContext2D, stored: WhiteboardElement, width = 1000, height = 625) => {
  if (!stored || typeof stored !== 'object' || typeof stored.tool !== 'string' || !stored.tool) return;
  const el = denormalizeElement(stored, width, height);
  ctx.save();

  if (el.tool === 'highlighter') {
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = el.color;
    ctx.lineWidth = el.strokeWidth * 3;
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';
  } else if (el.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = el.strokeWidth * 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  } else {
    ctx.globalAlpha = 1.0;
    ctx.strokeStyle = el.color;
    ctx.fillStyle = el.color;
    ctx.lineWidth = el.strokeWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  // Freehand Pen / Highlighter / Eraser
  if ((el.tool === 'pen' || el.tool === 'highlighter' || el.tool === 'eraser') && el.points && el.points.length > 0) {
    if (el.points.length === 1) {
      ctx.beginPath();
      ctx.arc(el.points[0].x, el.points[0].y, Math.max(1, ctx.lineWidth / 2), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(el.points[0].x, el.points[0].y);
      for (let i = 1; i < el.points.length; i++) {
        const xc = (el.points[i - 1].x + el.points[i].x) / 2;
        const yc = (el.points[i - 1].y + el.points[i].y) / 2;
        ctx.quadraticCurveTo(el.points[i - 1].x, el.points[i - 1].y, xc, yc);
      }
      ctx.stroke();
    }
  }

  // Straight Line
  if (el.tool === 'line' && el.startX !== undefined && el.startY !== undefined && el.endX !== undefined && el.endY !== undefined) {
    ctx.beginPath();
    ctx.moveTo(el.startX, el.startY);
    ctx.lineTo(el.endX, el.endY);
    ctx.stroke();
  }

  // Arrow
  if (el.tool === 'arrow' && el.startX !== undefined && el.startY !== undefined && el.endX !== undefined && el.endY !== undefined) {
    const headlen = 15;
    const angle = Math.atan2(el.endY - el.startY, el.endX - el.startX);
    ctx.beginPath();
    ctx.moveTo(el.startX, el.startY);
    ctx.lineTo(el.endX, el.endY);
    ctx.lineTo(
      el.endX - headlen * Math.cos(angle - Math.PI / 6),
      el.endY - headlen * Math.sin(angle - Math.PI / 6)
    );
    ctx.moveTo(el.endX, el.endY);
    ctx.lineTo(
      el.endX - headlen * Math.cos(angle + Math.PI / 6),
      el.endY - headlen * Math.sin(angle + Math.PI / 6)
    );
    ctx.stroke();
  }

  // Rectangle
  if (el.tool === 'rectangle' && el.startX !== undefined && el.startY !== undefined && el.endX !== undefined && el.endY !== undefined) {
    const x = Math.min(el.startX, el.endX);
    const y = Math.min(el.startY, el.endY);
    const w = Math.abs(el.endX - el.startX);
    const h = Math.abs(el.endY - el.startY);
    ctx.beginPath();
    ctx.strokeRect(x, y, w, h);
  }

  // Circle / Ellipse
  if (el.tool === 'circle' && el.startX !== undefined && el.startY !== undefined && el.endX !== undefined && el.endY !== undefined) {
    const radiusX = Math.abs(el.endX - el.startX) / 2;
    const radiusY = Math.abs(el.endY - el.startY) / 2;
    const centerX = Math.min(el.startX, el.endX) + radiusX;
    const centerY = Math.min(el.startY, el.endY) + radiusY;
    ctx.beginPath();
    ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, 2 * Math.PI);
    ctx.stroke();
  }

  // Triangle
  if (el.tool === 'triangle' && el.startX !== undefined && el.startY !== undefined && el.endX !== undefined && el.endY !== undefined) {
    ctx.beginPath();
    ctx.moveTo((el.startX + el.endX) / 2, el.startY);
    ctx.lineTo(el.startX, el.endY);
    ctx.lineTo(el.endX, el.endY);
    ctx.closePath();
    ctx.stroke();
  }

  // Cartesian Coordinate Plane
  if (el.tool === 'coordinate_plane' && el.startX !== undefined && el.startY !== undefined && el.endX !== undefined && el.endY !== undefined) {
    const minX = Math.min(el.startX, el.endX);
    const maxX = Math.max(el.startX, el.endX);
    const minY = Math.min(el.startY, el.endY);
    const maxY = Math.max(el.startY, el.endY);
    const midX = (minX + maxX) / 2;
    const midY = (minY + maxY) / 2;

    ctx.beginPath();
    // X-Axis
    ctx.moveTo(minX, midY);
    ctx.lineTo(maxX, midY);
    // X arrow head
    ctx.lineTo(maxX - 8, midY - 5);
    ctx.moveTo(maxX, midY);
    ctx.lineTo(maxX - 8, midY + 5);

    // Y-Axis
    ctx.moveTo(midX, maxY);
    ctx.lineTo(midX, minY);
    // Y arrow head
    ctx.lineTo(midX - 5, minY + 8);
    ctx.moveTo(midX, minY);
    ctx.lineTo(midX + 5, minY + 8);
    ctx.stroke();

    // Tick marks
    const tickStep = 20;
    for (let x = midX + tickStep; x < maxX - 10; x += tickStep) {
      ctx.beginPath();
      ctx.moveTo(x, midY - 4);
      ctx.lineTo(x, midY + 4);
      ctx.stroke();
    }
    for (let x = midX - tickStep; x > minX + 10; x -= tickStep) {
      ctx.beginPath();
      ctx.moveTo(x, midY - 4);
      ctx.lineTo(x, midY + 4);
      ctx.stroke();
    }
    for (let y = midY + tickStep; y < maxY - 10; y += tickStep) {
      ctx.beginPath();
      ctx.moveTo(midX - 4, y);
      ctx.lineTo(midX + 4, y);
      ctx.stroke();
    }
    for (let y = midY - tickStep; y > minY + 10; y -= tickStep) {
      ctx.beginPath();
      ctx.moveTo(midX - 4, y);
      ctx.lineTo(midX + 4, y);
      ctx.stroke();
    }
  }

  // Text Element
  if (el.tool === 'text' && el.text && el.startX !== undefined && el.startY !== undefined) {
    const fontSize = Math.max(16, el.strokeWidth * 4);
    ctx.font = `700 ${fontSize}px Cairo, Tajawal, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.fillText(el.text, el.startX, el.startY);
  }

  ctx.restore();
};
