export function resolveQuestionMedia(text?: string, imageUrl?: string): { displayText: string; resolvedImage: string } {
  let img = imageUrl?.trim() || '';
  let txt = text?.trim() || '';

  if (!img && txt) {
    if (/^image:/i.test(txt)) {
      img = txt.replace(/^image:/i, '').trim();
      txt = '';
    } else if (/^https?:\/\/.+\.(png|jpg|jpeg|gif|webp|svg)(\?.*)?$/i.test(txt)) {
      img = txt;
      txt = '';
    } else {
      const imgMatch = txt.match(/<img\s+[^>]*src=["']([^"']+)["']/i);
      if (imgMatch) {
        img = imgMatch[1];
      } else {
        const mdMatch = txt.match(/!\[.*?\]\((https?:\/\/[^\s)]+)\)/i);
        if (mdMatch) {
          img = mdMatch[1];
        }
      }
    }
  }
  return { displayText: txt, resolvedImage: img };
}


function safePreviewImageURL(value?: string): string {
  const url = value?.trim() || '';
  if (!url || /[\u0000-\u001f\u007f\\]/.test(url)) return '';
  // Private canonical figures must stay on the same application origin so
  // the existing media service, not an external client, enforces access.
  if (/^\/api\/v1\/media\/question-figures\/[a-zA-Z0-9_-]+$/.test(url)) return url;
  // Inline image assets are rendered only as images, never HTML or iframes.
  if (/^data:image\/(?:png|jpeg|gif|webp|svg\+xml)(?:;base64)?,/i.test(url)) return url;
  // Historical SVG-only utf8 spelling is already rendered in image elements.
  if (/^data:image\/svg\+xml;utf8,/i.test(url)) return url;
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && !parsed.username && !parsed.password ? url : '';
  } catch {
    return '';
  }
}

/** Preserve legacy stem artwork in the read-only staff preview without letting
 * an embedded legacy URL override an explicit canonical asset or display twice. */
export function resolveQuestionPreviewMedia(text?: string, imageUrl?: string, imageAssetId?: string) {
  const legacy = resolveQuestionMedia(text);
  const explicit = safePreviewImageURL(imageUrl);
  const resolvedImage = explicit || (imageAssetId ? '' : safePreviewImageURL(legacy.resolvedImage));
  const isFigure = (url: string) => url.trim() === legacy.resolvedImage.trim() ||
    (resolvedImage !== '' && safePreviewImageURL(url) === resolvedImage);
  const displayText = legacy.displayText
    .replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*>/gi, (tag, url: string) => isFigure(url) ? '' : tag)
    .replace(/!\[.*?\]\((https?:\/\/[^\s)]+)\)/gi, (tag, url: string) => isFigure(url) ? '' : tag)
    .trim();
  return { displayText, resolvedImage };
}
