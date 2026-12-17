export interface ExtractedQuestionDraft {
  text: string;
  options: [string, string, string, string];
  correctOptionIndex?: number;
  explanation?: string;
  solvingStrategy?: string;
}

export function parseExtractedQuestionJson(rawReply: string): ExtractedQuestionDraft | null {
  if (!rawReply || !rawReply.trim()) return null;

  const fenced = rawReply.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : rawReply).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
    const text = typeof parsed.text === 'string' ? parsed.text.trim() : '';
    const rawOpts = Array.isArray(parsed.options)
      ? parsed.options.map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
      : [];
    const options: [string, string, string, string] = [
      rawOpts[0] || '',
      rawOpts[1] || '',
      rawOpts[2] || '',
      rawOpts[3] || '',
    ];
    const idx =
      typeof parsed.correctOptionIndex === 'number' &&
      Number.isInteger(parsed.correctOptionIndex) &&
      parsed.correctOptionIndex >= 0 &&
      parsed.correctOptionIndex < 4
        ? parsed.correctOptionIndex
        : undefined;
    const explanation = typeof parsed.explanation === 'string' ? parsed.explanation.trim() : '';
    const solvingStrategy = typeof parsed.solvingStrategy === 'string' ? parsed.solvingStrategy.trim() : '';

    if (!text && !options.some(Boolean)) return null;
    return {
      text,
      options,
      ...(idx !== undefined ? { correctOptionIndex: idx } : {}),
      ...(explanation ? { explanation } : {}),
      ...(solvingStrategy ? { solvingStrategy } : {}),
    };
  } catch {
    return null;
  }
}

export async function fileOrDataUrlToBase64(
  file: File | null,
  previewUrl: string,
): Promise<{ data: string; mimeType: string }> {
  if (file) {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
      reader.readAsDataURL(file);
    });
    const [meta, base64 = ''] = dataUrl.split(',', 2);
    const mimeMatch = meta.match(/^data:([^;]+);base64$/i);
    return { data: base64, mimeType: mimeMatch?.[1] || file.type || 'image/png' };
  }

  if (previewUrl.startsWith('data:')) {
    const [meta, base64 = ''] = previewUrl.split(',', 2);
    const mimeMatch = meta.match(/^data:([^;]+);base64$/i);
    return { data: base64, mimeType: mimeMatch?.[1] || 'image/png' };
  }

  throw new Error('الصق صورة أو اختر ملف صورة أولًا لاستخراج النص.');
}
