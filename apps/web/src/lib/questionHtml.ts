import katex from 'katex';
import 'katex/dist/katex.min.css';
import DOMPurify from 'dompurify';
import { protectLatexForHtmlSanitizer, splitQuestionText, type QuestionMathDirection } from './questionMath';
import { renderRtlLatexExpression, resolveRtlMathRenderMode } from './rtlMath/arabicRtlMath';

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

function appendMath(parent: Node, value: string, display: boolean, raw: string): void {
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
    parent.appendChild(wrapper);
  } catch {
    // Invalid TeX must stay inert text, never a second injection path.
    parent.appendChild(document.createTextNode(raw));
  }
}

function appendRtlMath(parent: Node, value: string, display: boolean, raw: string): void {
  // Anything the RTL renderer does not cover is still ordinary LaTeX that the
  // student must read as a formula, so it renders through KaTeX in an isolated
  // LTR run. The renderer's review notice is for authoring tools, never for a
  // question a learner sees.
  if (resolveRtlMathRenderMode(value) === 'ltr') {
    appendMath(parent, value, display, raw);
    return;
  }
  try {
    const recipe = document.createElement('template');
    recipe.innerHTML = renderRtlLatexExpression(value, { displayMode: display });
    parent.appendChild(recipe.content);
  } catch {
    // A renderer that rejects an expression it reported as supported still
    // degrades to KaTeX, never to the raw HTML of the expression.
    appendMath(parent, value, display, raw);
  }
}

/**
 * Browser-only display normalizer. Input HTML is sanitized with DOM first; all
 * math and blank markers are then built as DOM nodes from text-node content
 * only. There is deliberately no regex-sanitizer fallback for non-DOM runtimes.
 */
export function normalizeQuestionHtml(value?: string | null, mathDirection: QuestionMathDirection = 'ltr'): string {
  if (!value) return '';
  if (typeof document === 'undefined' || typeof DOMPurify.sanitize !== 'function') return '';
  const fragment = DOMPurify.sanitize(protectLatexForHtmlSanitizer(value), {
    RETURN_DOM_FRAGMENT: true,
    ADD_TAGS: ['semantics', 'annotation'],
    FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'select', 'option', 'textarea', 'link', 'meta', 'base'],
    FORBID_ATTR: ['style', 'id', 'name', 'tabindex', 'autofocus', 'contenteditable'],
  }) as DocumentFragment;
  if (!fragment) return '';
  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    if (node.parentElement?.closest(TEXT_SKIP_SELECTOR)) continue;
    const replacement = document.createDocumentFragment();
    for (const segment of splitQuestionText(node.data, mathDirection)) {
      if (segment.kind === 'math') {
        if (mathDirection === 'rtl') appendRtlMath(replacement, segment.value, segment.display, segment.raw);
        else appendMath(replacement, segment.value, segment.display, segment.raw);
      } else if (segment.kind === 'ltr-notation' || segment.kind === 'repeating-decimal') {
        const isolate = document.createElement('bdi');
        isolate.dir = 'ltr';
        isolate.className = 'question-ltr-notation';
        if (segment.kind === 'repeating-decimal') {
          // Draw the authored combining-overline explicitly; the Arabic font
          // may otherwise fall back to a missing/free-standing combining glyph.
          for (const part of segment.value.split(/((?:[0-9٠-٩۰-۹]\u0305)+)/u)) {
            if (!part) continue;
            if (part.includes('\u0305')) {
              const repeated = document.createElement('span');
              repeated.className = 'question-repeating-digits';
              repeated.textContent = part.replaceAll('\u0305', '');
              repeated.setAttribute('aria-label', part);
              isolate.appendChild(repeated);
            } else isolate.appendChild(document.createTextNode(part));
          }
        } else isolate.textContent = segment.value;
        replacement.appendChild(isolate);
      } else if (segment.kind === 'ltr-sequence') {
        const isolate = document.createElement('bdi');
        isolate.dir = 'ltr';
        isolate.textContent = segment.value;
        replacement.appendChild(isolate);
      } else appendTextWithBlanks(replacement, segment.value);
    }
    node.replaceWith(replacement);
  }
  const container = document.createElement('div');
  container.append(fragment);
  return container.innerHTML;
}
