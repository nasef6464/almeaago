import {
  FIGURE_HEIGHT, FIGURE_WIDTH, MAX_SCENE_BYTES, parseFigureScene, serializeFigureScene,
  type FigureLabel, type FigureShape,
} from './figureScene.ts';

export function sceneFile(base: HTMLCanvasElement | null, labels: FigureLabel[], shapes: FigureShape[]) {
  const json = serializeFigureScene(base?.toDataURL('image/png') ?? '', labels, shapes);
  const file = new File([json], 'figure.json', {type:'application/json'});
  if (file.size > MAX_SCENE_BYTES) throw Error('ملف الرسم أكبر من الحد المسموح.');
  return file;
}

export function downloadScene(base: HTMLCanvasElement | null, labels: FigureLabel[], shapes: FigureShape[]) {
  const url = URL.createObjectURL(sceneFile(base, labels, shapes));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'almeaa-figure.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readScene(file: File) {
  if (file.size > MAX_SCENE_BYTES) throw Error('ملف الرسم أكبر من الحد المسموح.');
  const scene = parseFigureScene(await file.text());
  let base: HTMLCanvasElement | null = null;
  if (scene.basePng) {
    const image = new Image();
    image.src = scene.basePng;
    await image.decode();
    if (image.naturalWidth !== FIGURE_WIDTH || image.naturalHeight !== FIGURE_HEIGHT) {
      throw Error('أبعاد مصدر الرسم غير صحيحة.');
    }
    base = document.createElement('canvas');
    base.width = FIGURE_WIDTH;
    base.height = FIGURE_HEIGHT;
    base.getContext('2d')!.drawImage(image, 0, 0);
  }
  return {scene, base};
}
