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
