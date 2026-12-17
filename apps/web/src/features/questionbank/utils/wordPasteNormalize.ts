/**
 * Normalizes clipboard content pasted from Microsoft Word, Google Docs, or plain text
 * into clean text + KaTeX-compatible LaTeX ($...$) while preserving Arabic/English flow.
 */

function mathMlNodeToLatex(node: Node): string {
  if (node.nodeType === 3) {
    return (node.textContent || '').replace(/\u00a0/g, ' ').trim();
  }
  if (node.nodeType !== 1) return '';

  const el = node as Element;
  const tag = el.localName.toLowerCase();
  const children = Array.from(el.childNodes).map(mathMlNodeToLatex).filter(Boolean);

  switch (tag) {
    case 'math':
    case 'mrow':
    case 'mstyle':
    case 'mpadded':
    case 'semantics':
      return children.join(' ');
    case 'annotation':
    case 'annotation-xml':
      return '';
    case 'mi':
    case 'mn':
    case 'mo':
    case 'mtext': {
      const raw = (el.textContent || '').replace(/\u00a0/g, ' ').trim();
      if (raw === '×') return '\\times';
      if (raw === '÷') return '\\div';
      if (raw === '±') return '\\pm';
      if (raw === '≤') return '\\le';
      if (raw === '≥') return '\\ge';
      if (raw === '≠') return '\\neq';
      if (raw === '≈') return '\\approx';
      if (raw === '∞') return '\\infty';
      if (raw === '→') return '\\rightarrow';
      if (raw === '⇌') return '\\rightleftharpoons';
      if (raw === 'π') return '\\pi';
      if (raw === 'θ') return '\\theta';
      if (raw === 'Δ') return '\\Delta';
      if (raw === 'Ω') return '\\Omega';
      if (raw === 'λ') return '\\lambda';
      if (raw === 'μ') return '\\mu';
      return raw;
    }
    case 'mfrac': {
      const [num = '', den = ''] = Array.from(el.children).map(mathMlNodeToLatex);
      return `\\frac{${num}}{${den}}`;
    }
    case 'msqrt':
      return `\\sqrt{${children.join(' ')}}`;
    case 'mroot': {
      const [base = '', index = ''] = Array.from(el.children).map(mathMlNodeToLatex);
      return index ? `\\sqrt[${index}]{${base}}` : `\\sqrt{${base}}`;
    }
    case 'msup': {
      const [base = '', exp = ''] = Array.from(el.children).map(mathMlNodeToLatex);
      return `${base}^{${exp}}`;
    }
    case 'msub': {
      const [base = '', sub = ''] = Array.from(el.children).map(mathMlNodeToLatex);
      return `${base}_{${sub}}`;
    }
    case 'msubsup': {
      const [base = '', sub = '', exp = ''] = Array.from(el.children).map(mathMlNodeToLatex);
      return `${base}_{${sub}}^{${exp}}`;
    }
    case 'mover': {
      const [base = '', over = ''] = Array.from(el.children).map(mathMlNodeToLatex);
      if (over.includes('rightarrow') || over === '→' || over === '⃗') {
        return `\\vec{${base}}`;
      }
      return `${base}`;
    }
    case 'mfenced': {
      const open = el.getAttribute('open') ?? '(';
      const close = el.getAttribute('close') ?? ')';
      return `${open}${children.join(', ')}${close}`;
    }
    default:
      return children.join(' ');
  }
}

export function extractPlainTextFromWordHtml(html: string): string {
  if (!html || !html.trim()) return '';

  // Strip Word conditional comments, <style>, <xml>, <script>, and <head> blocks
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*(style|script|xml|head)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/<\/?o:p[^>]*>/gi, '')
    .replace(/<\/?w:[^>]*>/gi, '');

  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(cleaned, 'text/html');
      const walk = (node: Node): string => {
        if (node.nodeType === 3) {
          return (node.textContent || '').replace(/\u00a0/g, ' ');
        }
        if (node.nodeType !== 1) return '';
        const el = node as Element;
        const tag = el.localName.toLowerCase();

        if (tag === 'math') {
          const latex = mathMlNodeToLatex(el).trim();
          return latex ? ` $${latex}$ ` : '';
        }
        if (tag === 'br') return '\n';
        if (tag === 'sup') {
          const inner = Array.from(el.childNodes).map(walk).join('').trim();
          return inner ? `^{${inner}}` : '';
        }
        if (tag === 'sub') {
          const inner = Array.from(el.childNodes).map(walk).join('').trim();
          return inner ? `_{${inner}}` : '';
        }

        const inner = Array.from(el.childNodes).map(walk).join('');
        if (tag === 'p' || tag === 'div' || tag === 'li' || tag === 'tr' || /^h[1-6]$/.test(tag)) {
          return `${inner}\n`;
        }
        if (tag === 'td' || tag === 'th') {
          return `${inner} `;
        }
        return inner;
      };

      const raw = walk(doc.body);
      return normalizeWordPlainText(wrapBareSupSubWithMath(raw));
    } catch {
      // Fallback to plain-text regex strip below
    }
  }

  return normalizeWordPlainText(
    cleaned
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  );
}

/**
 * Wraps bare `token^{exp}` or `token_{sub}` (not already inside $...$) into `$token^{exp}$`
 * so KaTeX renders superscripts/subscripts pasted from Word HTML accurately.
 */
export function wrapBareSupSubWithMath(text: string): string {
  if (!text) return '';
  // Split by existing $...$ or $$...$$ blocks so we never double-wrap
  const parts = text.split(/(\$\$[\s\S]+?\$\$|\$[^\$\n]+?\$)/g);
  return parts
    .map((part, idx) => {
      if (idx % 2 === 1) return part;
      return part.replace(
        /(?:[A-Za-z0-9\u0600-\u06FF]+(?:_\{[^}]+\}|\^\{[^}]+\})+)+[A-Za-z0-9\u0600-\u06FF]*/g,
        '$$$&$',
      );
    })
    .join('');
}

export function normalizeWordPlainText(text: string): string {
  if (!text) return '';
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function normalizePastedQuestionText(plainText: string, htmlText?: string): string {
  const hasRichWordMarkup = Boolean(
    htmlText && /(<math|<sup|<sub|MsoNormal|urn:schemas-microsoft-com)/i.test(htmlText),
  );
  if (hasRichWordMarkup && htmlText) {
    const extracted = extractPlainTextFromWordHtml(htmlText);
    if (extracted) return extracted;
  }
  return normalizeWordPlainText(plainText);
}
