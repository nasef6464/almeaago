import katex from 'katex';
import 'katex/contrib/mhchem';
import 'katex/dist/katex.min.css';
import DOMPurify from 'dompurify';
import { protectLatexForHtmlSanitizer, splitQuestionText, resolveFormulaNotation, inspectUnbracedArguments, type QuestionMathDirection } from './questionMath';
import { renderRtlLatexExpression, localizeStandaloneNumerals, localizeContextNumerals, formatDigitsForRtl, type RtlMathDigitsMode } from './rtlMath/arabicRtlMath';

export type { QuestionMathDirection } from './questionMath';

const QUESTION_BLANK_PATTERN = /(?:\.{3,}|…{2,}|_{3,}|ـ{3,})/g;
const BLANK_CLASS = 'question-blank font-mono px-1 rounded bg-amber-50 border border-amber-200';
const TEXT_SKIP_SELECTOR = 'code, pre, script, style, textarea, math, annotation, annotation-xml, .katex, .almeaa-rtl-math, .almeaa-rtl-math-block';

let rtlMathCssPromise: Promise<unknown> | null = null;

/** Loads the RTL math stylesheet only when an RTL question is actually rendered. */
export function loadRtlMathCss(): void {
  if (typeof document === 'undefined' || rtlMathCssPromise) return;
  rtlMathCssPromise = import('./rtlMath/rtlMath.css').catch(() => {
    rtlMathCssPromise = null;
  });
}

function appendTextWithBlanks(parent: Node, text: string): void {
  let last = 0;
  QUESTION_BLANK_PATTERN.lastIndex = 0;
  for (const match of text.matchAll(QUESTION_BLANK_PATTERN)) {
    const index = match.index ?? 0;
    if (index > last) parent.appendChild(document.createTextNode(text.slice(last, index)));
    const marker = document.createElement('span');
    marker.className = BLANK_CLASS;
    marker.dir = 'ltr';
    marker.textContent = match[0];
    parent.appendChild(marker);
    last = index + match[0].length;
  }
  if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
}

function appendMath(parent: Node, value: string, display: boolean, raw: string, digits: RtlMathDigitsMode): void {
  // Explicit TeX with a bare sign can put only that sign in the script.
  // Do not render that alternate meaning or silently rewrite the source.
  if(inspectUnbracedArguments(value).signedScript){
    const warning=document.createElement('span');
    warning.className='question-math-review-warning';warning.dir='rtl';
    warning.textContent='صيغة رياضية تحتاج مراجعة: ضع الأس أو الدليل السفلي ذي الإشارة بين قوسين معقوفين. ';
    const source=document.createElement('bdi');source.dir='ltr';source.textContent=raw;
    warning.appendChild(source);parent.appendChild(warning);return;
  }
  const wrapper = document.createElement('span');
  wrapper.className = display
    ? 'katex-display-wrapper my-2 block overflow-x-auto text-center'
    : 'katex-inline-wrapper mx-0.5 inline-block align-middle';
  wrapper.dir = 'ltr';
  try {
    katex.render(value, wrapper, {
      displayMode: display,
      throwOnError: true,
      trust: false,
      maxExpand: 100,
      maxSize: 10,
      output: 'htmlAndMathml',
    });
    if (digits !== 'preserve') {
      // Never rewrite LaTeX source or its accessibility annotation. Localize
      // rendered numeric leaves, not commands, colors, hyperlinks or labels.
      const textWalker=document.createTreeWalker(wrapper,NodeFilter.SHOW_TEXT);
      while(textWalker.nextNode()){
        const leaf=textWalker.currentNode as Text;
        if(!/^[0-9٠-٩۰-۹.٫]+$/.test(leaf.data) || !/[0-9٠-٩۰-۹]/.test(leaf.data)) continue;
        if(leaf.parentElement?.closest('annotation,annotation-xml'))continue;
        const rendered=formatDigitsForRtl(leaf.data,digits);
        if(rendered!==leaf.data){leaf.data=rendered;if(digits==='arabic-indic')leaf.parentElement?.classList.add('almeaa-localized-digits');}
      }
    }
    parent.appendChild(wrapper);
  } catch {
    // Invalid TeX must stay inert text, never a second injection path.
    parent.appendChild(document.createTextNode(raw));
  }
}

function appendRtlMath(parent: Node, value: string, display: boolean, raw: string, digits: RtlMathDigitsMode): void {
  try {
    const recipe = document.createElement('template');
    recipe.innerHTML = renderRtlLatexExpression(value, { displayMode: display, digits });
    parent.appendChild(recipe.content);
  } catch {
    // Unsupported RTL LaTeX stays inert text; never fall back to raw HTML.
    parent.appendChild(document.createTextNode(raw));
  }
}

/**
 * Browser-only display normalizer. Input HTML is sanitized with DOM first; all
 * math and blank markers are then built as DOM nodes from text-node content
 * only. There is deliberately no regex-sanitizer fallback for non-DOM runtimes.
 */
export function normalizeQuestionHtml(value?: string | null, mathDirection: QuestionMathDirection = 'ltr', digits: RtlMathDigitsMode = 'preserve', mathDigits: RtlMathDigitsMode = digits, contextDigits = false, explicitDirection?: QuestionMathDirection): string {
  if (!value) return '';
  if (typeof document === 'undefined' || typeof DOMPurify.sanitize !== 'function') return '';
  const fragment = DOMPurify.sanitize(protectLatexForHtmlSanitizer(value), {
    RETURN_DOM_FRAGMENT: true,
    ADD_TAGS: ['semantics', 'annotation'],
    FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'select', 'option', 'textarea', 'link', 'meta', 'base'],
    FORBID_ATTR: ['style', 'id', 'name', 'tabindex', 'autofocus', 'contenteditable'],
  }) as DocumentFragment;
  if (!fragment) return '';
  // Stored dir="auto" (e.g. from Word paste) must not override the explicit
  // direction resolved for the whole value: its first-strong guess flips an
  // English stem whose paragraph leads with a formula then an Arabic note.
  // Authored dir="ltr"/"rtl" is deliberate and stays untouched.
  if (explicitDirection) {
    for (const element of fragment.querySelectorAll('[dir="auto" i]')) element.setAttribute('dir', explicitDirection);
  }
  for(const element of fragment.querySelectorAll('p,td,th')){
    if(element.hasAttribute('dir')||element.parentElement?.closest('[dir]'))continue;
    const prose=splitQuestionText(element.textContent??'',mathDirection).filter(s=>s.kind==='text').map(s=>s.value).join(' ');
    const first=prose.match(/[\p{Script=Latin}\p{Script=Arabic}]/u)?.[0];
    if(first&&/\p{Letter}/u.test(first))element.setAttribute('dir',/\p{Script=Arabic}/u.test(first)?'rtl':'ltr');
  }
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    if (node.parentElement?.closest(TEXT_SKIP_SELECTOR)) continue;
    const replacement = document.createDocumentFragment();
    const proseDigits=(value:string)=>contextDigits?localizeContextNumerals(value,digits):localizeStandaloneNumerals(value,digits);
    for (const segment of splitQuestionText(node.data, mathDirection)) {
      if (segment.kind === 'math') {
        const notation=resolveFormulaNotation(segment.value,mathDirection);
        if(!notation){replacement.appendChild(document.createTextNode(segment.raw));continue;}
        const formulaDigits=contextDigits?(notation.direction==='rtl'?'arabic-indic':'western'):mathDigits;
        if (notation.direction === 'rtl') appendRtlMath(replacement, notation.latex, segment.display, segment.raw, formulaDigits);
        else appendMath(replacement, notation.latex, segment.display, segment.raw, formulaDigits);
      } else if (segment.kind === 'ltr-notation' || segment.kind === 'repeating-decimal') {
        const isolate = document.createElement('bdi');
        isolate.dir = 'ltr';
        isolate.className = 'question-ltr-notation';
        if (segment.kind === 'repeating-decimal') {
          // Draw the authored combining-overline explicitly; the Arabic font
          // may otherwise fall back to a missing/free-standing combining glyph.
          for (const part of proseDigits(segment.value).split(/((?:[0-9٠-٩۰-۹]\u0305)+)/u)) {
            if (!part) continue;
            if (part.includes('\u0305')) {
              const repeated = document.createElement('span');
              repeated.className = 'question-repeating-digits';
              repeated.textContent = part.replaceAll('\u0305', '');
              repeated.setAttribute('aria-label', part);
              isolate.appendChild(repeated);
            } else isolate.appendChild(document.createTextNode(part));
          }
        } else isolate.textContent = proseDigits(segment.value);
        replacement.appendChild(isolate);
      } else if (segment.kind === 'ltr-sequence') {
        const isolate = document.createElement('bdi');
        isolate.dir = 'ltr';
        isolate.textContent = segment.value;
        replacement.appendChild(isolate);
      } else appendTextWithBlanks(replacement, proseDigits(segment.value));
    }
    node.replaceWith(replacement);
  }
  const container = document.createElement('div');
  container.append(fragment);
  return container.innerHTML;
}
