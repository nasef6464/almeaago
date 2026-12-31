import type React from 'react';
import type { FigureShape } from '../utils/figureAuthoring/figureScene';

export function paintGeometry(ctx:CanvasRenderingContext2D,shapes:readonly FigureShape[]){
  ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
  for(const s of shapes){
    ctx.beginPath();ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.lineWidth=s.width;
    drawCanvasGeometry(ctx,s.mode,{x:s.x1,y:s.y1},{x:s.x2,y:s.y2});
  }
  ctx.restore();
}

export interface Point {
  x: number;
  y: number;
}

export const CANVAS_WIDTH = 720;
export const CANVAS_HEIGHT = 360;

export const getCanvasPoint = (canvas: HTMLCanvasElement, event: Pick<React.PointerEvent,'clientX'|'clientY'>): Point => {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.round(Math.max(0,Math.min(1,(event.clientX-rect.left)/(rect.width||1)))*canvas.width),
    y: Math.round(Math.max(0,Math.min(1,(event.clientY-rect.top)/(rect.height||1)))*canvas.height),
  };
};

export const drawBackgroundGrid = (context: CanvasRenderingContext2D, width: number, height: number) => {
  context.save();
  context.strokeStyle = '#e2e8f0';
  context.lineWidth = 1;
  const step = 30;
  for (let x = step; x < width; x += step) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }
  for (let y = step; y < height; y += step) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }
  context.restore();
};

export const prepareCanvas = (canvas: HTMLCanvasElement, withGrid = false) => {
  const context = canvas.getContext('2d');
  if (!context) return;

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (withGrid) {
    drawBackgroundGrid(context, canvas.width, canvas.height);
  }
  context.strokeStyle = '#0f172a';
  context.lineWidth = 4;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.font = '700 28px Arial, Tahoma, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
};

export const drawArrowHead = (context: CanvasRenderingContext2D, start: Point, end: Point) => {
  const angle = Math.atan2(end.y - start.y, end.x - start.x);
  const size = 16;

  context.moveTo(end.x, end.y);
  context.lineTo(end.x - size * Math.cos(angle - Math.PI / 6), end.y - size * Math.sin(angle - Math.PI / 6));
  context.moveTo(end.x, end.y);
  context.lineTo(end.x - size * Math.cos(angle + Math.PI / 6), end.y - size * Math.sin(angle + Math.PI / 6));
};

export type DrawingMode =
  | 'freehand'
  | 'line'
  | 'arrow'
  | 'rectangle'
  | 'circle'
  | 'angle'
  | 'triangle'
  | 'axes'
  | 'resistor'
  | 'hexagon'
  | 'text';

/** Draws only the geometry; text and equations remain an independently editable scene. */
export function drawCanvasGeometry(context:CanvasRenderingContext2D,mode:DrawingMode,start:Point,point:Point):void {
  if (mode === 'line' || mode === 'arrow') {
      context.moveTo(start.x, start.y);
      context.lineTo(point.x, point.y);
      if (mode === 'arrow') {
        drawArrowHead(context, start, point);
      }
    }

    if (mode === 'axes') {
      const minX = Math.min(start.x, point.x);
      const maxX = Math.max(start.x, point.x);
      const minY = Math.min(start.y, point.y);
      const maxY = Math.max(start.y, point.y);
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      context.moveTo(minX, cy);
      context.lineTo(maxX, cy);
      drawArrowHead(context, { x: minX, y: cy }, { x: maxX, y: cy });
      context.moveTo(cx, maxY);
      context.lineTo(cx, minY);
      drawArrowHead(context, { x: cx, y: maxY }, { x: cx, y: minY });
    }

    if (mode === 'triangle') {
      context.moveTo(start.x, start.y);
      context.lineTo(start.x, point.y);
      context.lineTo(point.x, point.y);
      context.closePath();
    }

    if (mode === 'rectangle') {
      context.rect(start.x, start.y, point.x - start.x, point.y - start.y);
    }

    if (mode === 'circle') {
      const radius = Math.hypot(point.x - start.x, point.y - start.y);
      context.arc(start.x, start.y, radius, 0, Math.PI * 2);
    }

    if (mode === 'angle') {
      context.moveTo(start.x, start.y);
      context.lineTo(point.x, point.y);
      context.moveTo(start.x, start.y);
      context.lineTo(start.x + Math.abs(point.x - start.x), start.y);
    }

    if (mode === 'resistor') {
      const dx = point.x - start.x;
      const dy = point.y - start.y;
      const len = Math.hypot(dx, dy);
      if (len > 10) {
        const ux = dx / len;
        const uy = dy / len;
        const px = -uy;
        const py = ux;
        const lead = len * 0.22;
        const body = len * 0.56;
        const teeth = 6;
        const amp = Math.min(18, len * 0.14);
        context.moveTo(start.x, start.y);
        context.lineTo(start.x + ux * lead, start.y + uy * lead);
        for (let i = 1; i <= teeth; i++) {
          const dist = lead + (body * (i - 0.5)) / teeth;
          const sign = i % 2 === 1 ? 1 : -1;
          context.lineTo(start.x + ux * dist + px * amp * sign, start.y + uy * dist + py * amp * sign);
        }
        context.lineTo(start.x + ux * (lead + body), start.y + uy * (lead + body));
        context.lineTo(point.x, point.y);
      }
    }

    if (mode === 'hexagon') {
      const radius = Math.hypot(point.x - start.x, point.y - start.y);
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 3) * i - Math.PI / 6;
        const hx = start.x + radius * Math.cos(angle);
        const hy = start.y + radius * Math.sin(angle);
        if (i === 0) context.moveTo(hx, hy);
        else context.lineTo(hx, hy);
      }
      context.closePath();
    }

  context.stroke();
}
