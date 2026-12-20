import '@fontsource/tajawal/arabic-400.css';
import '@fontsource/tajawal/arabic-700.css';
import '@fontsource/tajawal/latin-400.css';
import '@fontsource/tajawal/latin-700.css';
import '../../../src/lib/rtlMath/rtlMath.css';
import { renderRtlLatexExpression, renderRtlMathText } from '../../../src/lib/rtlMath/arabicRtlMath';

interface ComparisonCase {
  id: string;
  label: string;
  latex: string;
  nativeMathMl: string;
  indicLatex?: boolean;
}

const CASES: ComparisonCase[] = [
  {
    id: 'frac-simple-1',
    label: 'كسر بسيط 5/3',
    latex: '\\frac{5}{3}',
    nativeMathMl: '<math dir="rtl"><mfrac><mn>5</mn><mn>3</mn></mfrac></math>',
  },
  {
    id: 'frac-simple-2',
    label: 'كسر بسيط 3/5',
    latex: '\\frac{3}{5}',
    nativeMathMl: '<math dir="rtl"><mfrac><mn>3</mn><mn>5</mn></mfrac></math>',
  },
  {
    id: 'frac-algebra',
    label: 'كسر جبري عربي',
    latex: '\\frac{س + 1}{2}',
    nativeMathMl: '<math dir="rtl"><mfrac><mrow><mi>س</mi><mo>+</mo><mn>1</mn></mrow><mn>2</mn></mfrac></math>',
  },
  {
    id: 'frac-compound',
    label: 'جمع كسرين',
    latex: '\\frac{1}{2} + \\frac{1}{3}',
    nativeMathMl: '<math dir="rtl"><mrow><mfrac><mn>1</mn><mn>2</mn></mfrac><mo>+</mo><mfrac><mn>1</mn><mn>3</mn></mfrac></mrow></math>',
  },
  {
    id: 'sqrt',
    label: 'جذر تربيعي (يفتح لليسار)',
    latex: '\\sqrt{س + 1}',
    nativeMathMl: '<math dir="rtl"><msqrt><mrow><mi>س</mi><mo>+</mo><mn>1</mn></mrow></msqrt></math>',
  },
  {
    id: 'nth-root',
    label: 'جذر تكعيبي',
    latex: '\\sqrt[3]{27}',
    nativeMathMl: '<math dir="rtl"><mroot><mn>27</mn><mn>3</mn></mroot></math>',
  },
  {
    id: 'sqrt-frac',
    label: 'جذر فوق كسر',
    latex: '\\sqrt{\\frac{9}{16}}',
    nativeMathMl: '<math dir="rtl"><msqrt><mfrac><mn>9</mn><mn>16</mn></mfrac></msqrt></math>',
  },
  {
    id: 'poly-pow',
    label: 'كثيرة حدود وأس',
    latex: 'س^2 + 2س - 3',
    nativeMathMl: '<math dir="rtl"><mrow><msup><mi>س</mi><mn>2</mn></msup><mo>+</mo><mn>2</mn><mi>س</mi><mo>-</mo><mn>3</mn></mrow></math>',
  },
  {
    id: 'paren-pow',
    label: 'قوس مرفوع لأس',
    latex: '(س + ص)^2',
    nativeMathMl: '<math dir="rtl"><msup><mrow><mo>(</mo><mi>س</mi><mo>+</mo><mi>ص</mi><mo>)</mo></mrow><mn>2</mn></msup></math>',
  },
  {
    id: 'abs',
    label: 'قيمة مطلقة',
    latex: '|س - 4|',
    nativeMathMl: '<math dir="rtl"><mrow><mo>|</mo><mi>س</mi><mo>-</mo><mn>4</mn><mo>|</mo></mrow></math>',
  },
  {
    id: 'ineq-lt',
    label: 'متباينة <',
    latex: 'س < 5',
    nativeMathMl: '<math dir="rtl"><mrow><mi>س</mi><mo>&lt;</mo><mn>5</mn></mrow></math>',
  },
  {
    id: 'ineq-ge',
    label: 'متباينة >=',
    latex: 'س \\ge 3',
    nativeMathMl: '<math dir="rtl"><mrow><mi>س</mi><mo>&#x2265;</mo><mn>3</mn></mrow></math>',
  },
  {
    id: 'mixed-bidi',
    label: 'مزج عربي وإنجليزي وأرقام',
    latex: '\\text{إذا كان } \\frac{x + 1}{2} = \\frac{5}{3} \\text{ و } ٣س + y < 12.5',
    nativeMathMl:
      '<math dir="rtl"><mrow><mtext>إذا كان </mtext><mfrac><mrow><mi>x</mi><mo>+</mo><mn>1</mn></mrow><mn>2</mn></mfrac><mo>=</mo><mfrac><mn>5</mn><mn>3</mn></mfrac><mtext> و </mtext><mn>٣</mn><mi>س</mi><mo>+</mo><mi>y</mi><mo>&lt;</mo><mn>12.5</mn></mrow></math>',
  },
];

const params = new URLSearchParams(window.location.search);
if (params.get('theme') === 'dark') {
  document.documentElement.classList.add('dark');
}

const root = document.getElementById('root');
if (root) {
  const isDark = document.documentElement.classList.contains('dark');
  document.body.style.margin = '0';
  document.body.style.padding = '16px';
  document.body.style.fontFamily = '"Tajawal", ui-sans-serif, system-ui, sans-serif';
  document.body.style.background = isDark ? '#0b0f19' : '#f9fafb';
  document.body.style.color = isDark ? '#f3f4f6' : '#111827';

  const container = document.createElement('main');
  container.dataset.testid = 'rtl-math-comparison';
  container.style.maxWidth = '100%';
  container.style.display = 'grid';
  container.style.gap = '12px';

  for (const item of CASES) {
    const card = document.createElement('section');
    card.dataset.caseCard = item.id;
    card.style.padding = '12px';
    card.style.borderRadius = '8px';
    card.style.border = `1px solid ${isDark ? '#334155' : '#e5e7eb'}`;
    card.style.background = isDark ? '#111827' : '#ffffff';
    card.style.maxWidth = '100%';

    const title = document.createElement('div');
    title.textContent = item.label;
    title.style.fontSize = '12px';
    title.style.opacity = '0.75';
    title.style.marginBottom = '8px';
    card.appendChild(title);

    const row = document.createElement('div');
    row.style.display = 'grid';
    row.style.gridTemplateColumns = '1fr';
    row.style.gap = '8px';

    const nativeWrap = document.createElement('div');
    nativeWrap.dataset.engine = 'native-mathml';
    nativeWrap.dataset.case = item.id;
    nativeWrap.style.fontSize = '20px';
    nativeWrap.innerHTML = item.nativeMathMl;

    const detWrap = document.createElement('div');
    detWrap.dataset.engine = 'deterministic-rtl';
    detWrap.dataset.case = item.id;
    detWrap.style.fontSize = '20px';
    detWrap.innerHTML = renderRtlLatexExpression(item.latex);

    row.appendChild(nativeWrap);
    row.appendChild(detWrap);
    card.appendChild(row);
    container.appendChild(card);
  }

  const safetyCard = document.createElement('section');
  safetyCard.dataset.testid = 'rtl-math-safety';
  safetyCard.style.padding = '12px';
  safetyCard.style.borderRadius = '8px';
  safetyCard.style.border = `1px solid ${isDark ? '#334155' : '#e5e7eb'}`;
  safetyCard.style.background = isDark ? '#111827' : '#ffffff';
  safetyCard.innerHTML = renderRtlMathText(
    'قارن س < 5 و ص > 2 مع الكسر $\\frac{5}{3}$ <img src=x onerror="window.rtlMathXss=1">',
  );
  container.appendChild(safetyCard);

  const indicCard = document.createElement('section');
  indicCard.dataset.testid = 'rtl-math-indic';
  indicCard.style.padding = '12px';
  indicCard.style.borderRadius = '8px';
  indicCard.style.border = `1px solid ${isDark ? '#334155' : '#e5e7eb'}`;
  indicCard.style.background = isDark ? '#111827' : '#ffffff';
  indicCard.innerHTML = renderRtlLatexExpression('\\frac{5}{3} + \\sqrt{25}', { digits: 'arabic-indic' });
  container.appendChild(indicCard);

  root.appendChild(container);
}
