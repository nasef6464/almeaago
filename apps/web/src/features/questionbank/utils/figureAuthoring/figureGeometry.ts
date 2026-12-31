import type { FigureShape } from './figureScene.ts';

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
