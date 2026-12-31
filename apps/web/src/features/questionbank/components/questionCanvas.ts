import type React from 'react';
import type { Point } from '../utils/figureAuthoring/figureGeometry';

export function pasteCanvasImage(event:React.ClipboardEvent,canvas:HTMLCanvasElement|null,
  pushUndoSnapshot:()=>void,copyBackground:()=>CanvasRenderingContext2D,redraw:()=>void,setPasteNotice:(notice:string)=>void){
  const drawImageToCanvas = (file: File) => {
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      pushUndoSnapshot();
      const scale = Math.min(canvas.width / img.width, canvas.height / img.height, 1);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      const dx = (canvas.width - drawW) / 2;
      const dy = (canvas.height - drawH) / 2;
      copyBackground().drawImage(img,dx,dy,drawW,drawH);redraw();
      URL.revokeObjectURL(url);
      setPasteNotice('تم لصق الصورة على اللوحة — يمكنك الرسم أو إضافة الرموز فوقها.');
      window.setTimeout(() => setPasteNotice(''), 3000);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };
    const items = Array.from(event.clipboardData?.items || []);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (!imageItem) return;
    const file = imageItem.getAsFile();
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    drawImageToCanvas(file);
  };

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
