import DOMPurify from 'dompurify';

/**
 * Normalizes clipboard content pasted from Microsoft Word, Google Docs, or plain text
 * into the existing safe rich HTML + LaTeX ($...$) content contract while preserving Arabic/English flow.
 */

function mathMlNodeToLatex(node: Node): string {
  if (node.nodeType === 3) {
    return (node.textContent || '').replace(/\u00a0/g, ' ').trim();
  }
  if (node.nodeType !== 1) return '';

  const el = node as Element;
  const tag = el.localName.toLowerCase();
  if (tag === 'annotation' || tag === 'annotation-xml') return '';
  const children = () => Array.from(el.childNodes).map(mathMlNodeToLatex).filter(Boolean);
  const operands = (count: number) => {
    const parts = Array.from(el.children).map(mathMlNodeToLatex);
    if (parts.length !== count || parts.some((part) => !part)) throw new Error('Unsupported MathML operands');
    return parts;
  };

  // A script on a compound base must bind to the entire expression.
  const scriptBase = (value: string) => /[\s^_]/.test(value) ? '{' + value + '}' : value;

  switch (tag) {
    case 'math':
    case 'mrow':
    case 'mstyle':
    case 'mpadded':
    case 'semantics':
      return children().join(' ');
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
      const [num, den] = operands(2);
      return `\\frac{${num}}{${den}}`;
    }
    case 'msqrt': {
      const radicand = children();
      if (!radicand.length) throw new Error('Empty MathML square root');
      return `\\sqrt{${radicand.join(' ')}}`;
    }
    case 'mroot': {
      const [base, index] = operands(2);
      return `\\sqrt[${index}]{${base}}`;
    }
    case 'msup': {
      const [base, exp] = operands(2);
      return `${scriptBase(base)}^{${exp}}`;
    }
    case 'msub': {
      const [base, sub] = operands(2);
      return `${scriptBase(base)}_{${sub}}`;
    }
    case 'msubsup': {
      const [base, sub, exp] = operands(3);
      return `${scriptBase(base)}_{${sub}}^{${exp}}`;
    }
    case 'mover': {
      const [base, over] = operands(2);
      if (over.includes('rightarrow') || over === '→' || over === '⃗') {
        return `\\vec{${base}}`;
      }
      throw new Error('Unsupported MathML accent');
    }
    case 'mfenced': {
      const separators = el.getAttribute('separators');
      if (separators && separators !== ',') throw new Error('Unsupported MathML separator');
      const open = el.getAttribute('open') ?? '(';
      const close = el.getAttribute('close') ?? ')';
      return `${open}${children().join(separators === '' ? ' ' : ', ')}${close}`;
    }
    default:
      throw new Error('Unsupported MathML element');
  }
}

// Clipboard storage accepts only the existing authored rich-text subset.
// Remote images and links are intentionally not imported from arbitrary markup.
const RICH_TAGS = [
  'p', 'br', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'sub', 'sup', 'mark', 'small',
  'ul', 'ol', 'li', 'blockquote', 'code', 'pre', 'hr', 'h2', 'h3', 'h4', 'h5', 'h6',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption',
];
const RICH_MARKUP = /<(?:math|sup|sub|p|div|span|strong|b|em|i|u|s|mark|table|thead|tbody|tfoot|tr|th|td|caption|li|ul|ol|blockquote|br)(?:\s|>|\/)|MsoNormal|urn:schemas-microsoft-com/i;
const OFFICE_EQUATION = /<\/?(?:[a-z][\w-]*:)?(?:oMathPara|oMath)(?:\s|>|\/)/i;

// Convert only complete Office Math structures. Unknown nodes must not
// turn a numerator and denominator into a single number.
function officeMath(node:Element,depth=0):string{
  if(depth>32||node.prefix!=='m')throw Error('unsupported OMML');
  const kind=node.localName.toLowerCase();
  const parts=Array.from(node.children).filter(child=>!child.localName.toLowerCase().endsWith('pr'));
  if(kind==='t'){
    const value=node.textContent??'';
    if(node.childElementCount||/[\\$%&#{}_^~<>]/.test(value))throw Error('unsupported token');
    return value.replace(/−/g,'-').replace(/×/g,'\\times ').replace(/÷/g,'\\div ');
  }
  if(Array.from(node.childNodes).some(c=>c.nodeType===3&&c.textContent?.trim()))throw Error('unexpected text');
  const names=parts.map(c=>c.localName.toLowerCase()).join(',');
  const tokens=parts.map(child=>officeMath(child,depth+1));
  if(kind==='deg'&&!parts.length)return '';
  if(!tokens.length)throw Error('missing operand');
  if(['omath','r','e','num','den','deg','sup','sub'].includes(kind))return tokens.join('');
  if(kind==='rad'&&(names==='deg,e'||names==='e')){
    const base=tokens[tokens.length-1],index=names==='e'?'':tokens[0];
    if(!base.trim())throw Error('empty root');
    return '\\sqrt'+(index?'['+index+']':'')+'{'+base+'}';
  }
  if(tokens.some(t=>!t.trim()))throw Error('empty operand');
  if(kind==='f'&&names==='num,den'){
    const type=node.getElementsByTagName('m:type')[0]?.getAttribute('m:val');
    if(type&&type!=='bar')throw Error('unsupported fraction');
    return '\\frac{'+tokens[0]+'}{'+tokens[1]+'}';
  }
  if(kind==='ssup'&&names==='e,sup')return '{'+tokens[0]+'}^{'+tokens[1]+'}';
  if(kind==='ssub'&&names==='e,sub')return '{'+tokens[0]+'}_{'+tokens[1]+'}';
  throw Error('unsupported OMML');
}

function convertOfficeHtml(html:string){
  let count=0;
  // Some Word versions hide native equations in conditional comments.
  // Extract only the converted math, never the surrounding hidden HTML.
  const equation=/<m:oMath(?:\s[^>]*)?>[\s\S]*?<\/m:oMath\s*>/gi;
  const visible=html.replace(/<!--([\s\S]*?)-->/g,(_,body:string)=>{
    if(!/^\s*\[if\s+gte\s+msEquation\s+\d+\]>/i.test(body))return '';
    const objects=body.match(equation);
    if(!objects?.length)throw Error('missing equation');
    return objects.join(' ');
  });
  const converted=visible.replace(equation,xml=>{
    const parsed=new DOMParser().parseFromString('<root xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'+xml+'</root>','application/xml');
    if(parsed.querySelector('parsererror'))throw Error('invalid OMML');
    const latex=officeMath(parsed.documentElement.children[0]).trim();
    if(!latex||latex.length>512)throw Error('invalid equation');
    count++;
    return '$'+latex+'$';
  }).replace(/<\/?m:oMathPara(?:\s[^>]*)?>/gi,'');
  if(!count||OFFICE_EQUATION.test(converted))throw Error('incomplete OMML');
  return converted;
}

export function hasRichQuestionMarkup(html: string): boolean {
  return RICH_MARKUP.test(html) || OFFICE_EQUATION.test(html);
}

export function extractRichTextFromWordHtml(html: string, protectLatex: (value: string) => string): string {
  if (!html.trim() || typeof document === 'undefined' || typeof DOMPurify.sanitize !== 'function') return '';
  if (OFFICE_EQUATION.test(html)) {
    try { html=convertOfficeHtml(html); } catch { return ''; }
  }
  const cleaned = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\s*(style|script|xml|head)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/<\/?o:p[^>]*>/gi, '')
    .replace(/<\/?w:[^>]*>/gi, '');
  try {
    // A detached template is inert; no copied image or link reaches the page.
    const template = document.createElement('template');
    template.innerHTML = protectLatex(cleaned);
    for (const math of Array.from(template.content.querySelectorAll('math'))) {
      const latex = mathMlNodeToLatex(math).trim();
      if (!latex) return '';
      math.replaceWith(document.createTextNode(`$${latex}$`));
    }
    for (const script of Array.from(template.content.querySelectorAll('sup, sub'))) {
      const previous = script.previousSibling;
      const content = script.textContent?.trim();
      // Convert adjacent plain token superscripts/subscripts into canonical
      // math; preserve other safe semantic superscripts as HTML.
      if (previous?.nodeType !== Node.TEXT_NODE || !content ||
          !/[A-Za-z0-9\u0600-\u06FF}]$/.test(previous.textContent || '') ||
          /[{}$]/.test(content)) continue;
      previous.textContent += `${script.localName === 'sup' ? '^' : '_'}{${content}}`;
      script.remove();
    }
    // Preserve only semantic Word formatting. Never copy CSS into stored content.
    for(const el of template.content.querySelectorAll<HTMLElement>('p,span,div,td,th')){
      const style=el.style;
      if(!el.hasAttribute('dir') && /^(rtl|ltr)$/.test(style.direction))el.dir=style.direction;
      if(!el.hasAttribute('dir') && el.matches('p,td,th'))el.dir='auto';
      if(el.matches('td,th') && /^(left|right|center)$/.test(style.textAlign))el.setAttribute('align',style.textAlign);
      if(!el.matches('span')||!el.textContent?.trim())continue;
      const tags:string[]=[];
      if(style.fontWeight==='bold'||Number(style.fontWeight)>=600)tags.push('strong');
      if(style.fontStyle==='italic')tags.push('em');
      if(style.textDecorationLine.includes('underline')||style.textDecoration.includes('underline'))tags.push('u');
      for(const tag of tags){
        const wrapper=document.createElement(tag);
        wrapper.append(...Array.from(el.childNodes));el.append(wrapper);
      }
    }
    template.content.normalize();
    const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      node.textContent = wrapBareSupSubWithMath(node.textContent || '');
    }
    const fragment = DOMPurify.sanitize(template.innerHTML, {
      RETURN_DOM_FRAGMENT: true,
      ALLOWED_TAGS: RICH_TAGS,
      ALLOWED_ATTR: ['dir', 'lang', 'title', 'colspan', 'rowspan', 'scope', 'align', 'start'],
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
    }) as DocumentFragment;
    // Restrict attributes to the same element scopes as the server policy.
    for (const element of Array.from(fragment.querySelectorAll('*'))) {
      for (const attribute of Array.from(element.attributes)) {
        const tag = element.localName;
        const name = attribute.name;
        const directionAllowed = ['p', 'div', 'span', 'blockquote', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'th', 'td', 'caption'].includes(tag);
        const cellAllowed = tag === 'td' || tag === 'th';
        const keep = (directionAllowed && ['dir', 'lang', 'title'].includes(name)) ||
          (cellAllowed && ['colspan', 'rowspan', 'scope', 'align'].includes(name)) ||
          (tag === 'ol' && name === 'start');
        if (!keep || (name === 'dir' && !/^(ltr|rtl|auto)$/i.test(attribute.value))) element.removeAttribute(name);
      }
    }
    const container = document.createElement('div');
    container.append(fragment);
    const value = container.innerHTML.trim();
    return container.textContent?.trim() ? value : '';
  } catch {
    return '';
  }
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

export function normalizePastedQuestionText(plainText: string, htmlText?: string, protectLatex?: (value: string) => string): string {
  if (htmlText && protectLatex && hasRichQuestionMarkup(htmlText)) {
    const extracted = extractRichTextFromWordHtml(htmlText, protectLatex);
    if (extracted) return extracted;
  }
  return normalizeWordPlainText(plainText);
}
