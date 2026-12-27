/**
 * Owner rule: the drawn choice is the answer — no descriptive text beside
 * an option figure. Empty text, a bare label letter, a value, a unit
 * abbreviation, a variable or a math expression are allowed ("5 cm", "x",
 * "x=5", "π", "sin 30"); real words (Arabic or Latin) are descriptive, and
 * one descriptive token rejects the whole text. Tables are text, not
 * figures, so they never reach this check.
 */
const MATH_FUNCTION_TOKENS = new Set([
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'log', 'ln', 'lim', 'max', 'min', 'exp', 'det',
  'جا', 'جتا', 'ظا', 'قا', 'قتا', 'ظتا',
]);
const UNIT_TOKENS = new Set([
  'cm', 'mm', 'km', 'dm', 'nm', 'µm', 'um', 'kg', 'mg', 'ml', 'cl', 'dl',
  'min', 'ms', 'ns', 'hz', 'khz', 'mhz', 'pa', 'kpa', 'mpa', 'mol', 'cd',
  'lx', 'lm', 'wb', 'ev', 'kev', 'au', 'ly', 'rad', 'sr', 'rpm', 'mph',
  'سم', 'ملم', 'كم', 'كجم', 'غم', 'مل',
]);
const LATEX_MATH_COMMANDS = new Set([
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'log', 'ln', 'lim', 'max', 'min', 'exp', 'det',
  'pi', 'theta', 'alpha', 'beta', 'gamma', 'delta', 'lambda', 'mu', 'sigma',
  'phi', 'omega', 'infty', 'frac', 'dfrac', 'tfrac', 'sqrt', 'cdot', 'times',
  'div', 'pm', 'mp', 'leq', 'geq', 'neq', 'approx', 'circ', 'degree', 'angle',
  'triangle', 'perp', 'parallel', 'cong', 'sim', 'propto', 'in', 'notin',
  'subset', 'cup', 'cap', 'emptyset', 'left', 'right', 'overline', 'underline',
  'hat', 'vec', 'bar', 'quad', 'qquad', 'displaystyle', 'limits',
]);

function isAllowedOptionToken(rawToken: string): boolean {
  // Drop attached value punctuation and super/subscripts: "30°", "50%", "cm²".
  const token = rawToken
    .replace(/[²³¹⁰⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]/gu, '')
    .replace(/[\p{Mn}\p{Me}]/gu, '')
    .replace(/°/g, '')
    .replace(/[%٪‰'′″]+$/u, '');
  if (!token || /^[\d٠-٩]+(?:[.,٫][\d٠-٩]+)?$/u.test(token)) return true;
  if (token === 'و') return false; // Arabic conjunction is a word, not a variable
  if (/^[\u0370-\u03ff]\p{L}$|^\p{L}[\u0370-\u03ff]$/u.test(token)) return true; // Δx, xθ
  if (/^\p{L}$/u.test(token)) return true; // label, variable, Greek or Arabic symbol
  if (/^[A-Z]{1,4}$/.test(token)) return true; // segment/triangle name, DNA, …
  const lower = token.toLowerCase();
  if (MATH_FUNCTION_TOKENS.has(lower) || UNIT_TOKENS.has(lower)) return true;
  // Value or variable with an attached unit/function: "5cm", "sin30", "٥سم".
  const attached = token.replace(/^[\d٠-٩]+(?:[.,٫][\d٠-٩]+)?/u, '');
  if (attached !== token && attached && isAllowedOptionToken(attached)) return true;
  // Variable or function with an attached number: "x1", "log2".
  const numbered = token.replace(/[\d٠-٩]+$/u, '');
  if (numbered !== token && numbered && isAllowedOptionToken(numbered)) return true;
  // Chemical formula: "H2O", "NaCl", "CO2" (a spelled word does not match).
  if (/^(?:[A-Z][a-z]?[\d٠-٩]*)+$/u.test(token) && /\d/u.test(token)) return true;
  if (/^(?:[A-Z][a-z]?){2,}$/.test(token)) return true;
  // Derivative notation: "dy/dx".
  if (/^d\p{L}\/d\p{L}$/u.test(token)) return true;
  return false;
}

export function isDescriptiveOptionTextWithFigure(text: string): boolean {
  let value = text
    .replace(/&(?:nbsp|#160);/gi, ' ')
    .replace(/&pi;/gi, 'π').replace(/&theta;/gi, 'θ').replace(/&deg;/gi, '°')
    .replace(/&(?:amp|lt|gt|quot|#39);/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  // LaTeX: \text{…} carries real text and is checked as words; known math
  // commands are symbols. Inside $…$ bare letters are math variables, but an
  // Arabic word there is still descriptive text.
  let descriptive = false;
  const checkTextGroup = (inner: string) => {
    if (inner.split(/[^\p{L}\p{N}]+/u).some((token) => token && !isAllowedOptionToken(token))) {
      descriptive = true;
    }
  };
  value = value.replace(/\\(?:text|mathrm|operatorname|textbf|textit)\{([^{}]*)\}/g, (_match, inner: string) => {
    checkTextGroup(inner);
    return ' ';
  });
  value = value.replace(/\$([^$]*)\$/g, (_match, inner: string) => {
    if (/[\u0600-\u06FF]{2,}/u.test(inner.replace(/\\[a-zA-Z]+/g, ' '))) descriptive = true;
    // Bare Latin letter runs inside math delimiters are variable products
    // ("$y=mx+b$"); descriptive Latin must use \text{…}, checked above.
    return ` ${inner.replace(/\\[a-zA-Z]+/g, ' ').replace(/[A-Za-z]{2,}/g, ' ')} `;
  });
  value = value.replace(/\\([a-zA-Z]+)/g, (match, command: string) =>
    LATEX_MATH_COMMANDS.has(command.toLowerCase()) ? ' ' : match.slice(1));
  if (descriptive) return true;
  // A leading label prefix ("A) 5 cm", "ب- π") is the label, not description.
  value = value.trim().replace(/^\(?[A-Fa-fأبجدهو]\s*[).:\-]\s+/u, '');
  const tokens = value.split(/[\s,;:()[\]{}|/\\=+<>≤≥≠≈±*×÷^_~→∈∉⊂∪∩!?؟،؛\-–—·•√∠∞∥⊥≅∼∝∴∵△○$€£¥]+/u);
  return tokens.some((token) => token && !isAllowedOptionToken(token));
}

