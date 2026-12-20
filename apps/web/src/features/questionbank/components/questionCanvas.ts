import type React from 'react';

export interface Point {
  x: number;
  y: number;
}

export const CANVAS_WIDTH = 720;
export const CANVAS_HEIGHT = 360;

export const getCanvasPoint = (canvas: HTMLCanvasElement, event: React.PointerEvent<HTMLCanvasElement>): Point => {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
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
