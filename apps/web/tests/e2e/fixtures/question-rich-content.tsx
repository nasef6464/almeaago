import { createRoot } from 'react-dom/client';
import '../../../src/app/styles.css';
import { QuestionRichContent } from '../../../src/shared/components/QuestionRichContent';
import { optionLabel, type LearnerQuestionPresentation } from '../../../src/shared/questionPresentation';
import type { QuestionMathDirection } from '../../../src/lib/questionHtml';

type FixtureCase = {
  id: string;
  direction: QuestionMathDirection;
  value: string;
  presentation: LearnerQuestionPresentation;
};

const CASES: FixtureCase[] = [
  { id: 'ltr-math', direction: 'ltr', value: 'احسب $\\frac{1}{2}$ ثم $\\sqrt{4}$', presentation: { optionLabelStyle: 'latin' } },
  { id: 'rtl-math', direction: 'rtl', value: 'احسب $\\frac{1}{2}$ ثم $\\sqrt{4}$', presentation: { optionLabelStyle: 'arabic' } },
  { id: 'rtl-blank', direction: 'rtl', value: 'اختر .... ثم $\\sqrt{9}$', presentation: { optionLabelStyle: 'arabic' } },
  { id: 'rtl-security', direction: 'rtl', value: '<strong>نص</strong><img src=x onerror="window.rtlAttack=1"><script>window.rtlAttack=2</script><a href="javascript:window.rtlAttack=3">رابط</a> $<script>window.rtlAttack=4</script>$ $\\frac{1}{2}$', presentation: { optionLabelStyle: 'arabic' } },
  { id: 'rtl-latex-xss', direction: 'rtl', value: '$\\text{<img src=x onerror="window.rtlAttack=5">}$', presentation: { optionLabelStyle: 'arabic' } },
  { id: 'ltr-latin-labels', direction: 'ltr', value: 'خيارات لاتينية', presentation: { optionLabelStyle: 'latin' } },
  { id: 'rtl-latin-labels', direction: 'rtl', value: 'خيارات لاتينية', presentation: { optionLabelStyle: 'latin' } },
  { id: 'ltr-arabic-labels', direction: 'ltr', value: 'خيارات عربية', presentation: { optionLabelStyle: 'arabic' } },
  { id: 'rtl-arabic-labels', direction: 'rtl', value: 'خيارات عربية', presentation: { optionLabelStyle: 'arabic' } },
  { id: 'ltr-custom-labels', direction: 'ltr', value: 'خيارات مخصصة', presentation: { optionLabelStyle: 'latin', optionLabels: ['1', '2', '3', '4'] } },
  {
    id: 'rtl-table', direction: 'rtl',
    value: '<table><thead><tr><th>المادة</th><th>Value</th></tr></thead><tbody><tr><td>الرياضيات</td><td>$\\frac{1}{2}$</td></tr><tr><td>Physics</td><td>$\\sqrt{4}$</td></tr></tbody></table>',
    presentation: { optionLabelStyle: 'arabic' },
  },
  {
    id: 'rtl-mixed-language', direction: 'rtl',
    value: '<p dir="rtl" lang="ar">اقرأ ثم أجب:</p><p dir="ltr" lang="en">Solve $x^2 - 4 = 0$.</p><span dir="ltr" lang="en">Answer in English</span>',
    presentation: { optionLabelStyle: 'arabic' },
  },
];

const params = new URLSearchParams(window.location.search);
if (params.get('theme') === 'dark') document.documentElement.classList.add('dark');
const only = params.get('only');
const plainNotationCases = [
  { id: 'nafes-compare', direction: 'ltr', value: 'إذا كان س < −٦ فإن الحل هو' },
  { id: 'nafes-chain', direction: 'ltr', value: '٦ > س > −٤' },
  { id: 'nafes-inequality', direction: 'ltr', value: 'س ≤ −٦' },
  { id: 'nafes-negative', direction: 'ltr', value: 'الإجابة −٤' },
  { id: 'nafes-decimal', direction: 'ltr', value: 'العدد ٠,٠٥̅' },
  { id: 'arabic-fraction', direction: 'rtl', value: 'أوجد قيمة ٥/٣ في المثال.' },
  { id: 'arabic-radical', direction: 'rtl', value: 'أوجد قيمة √س في المثال.' },
  { id: 'mixed-digit-fraction', direction: 'rtl', value: 'أوجد قيمة ٥2/3 في المثال.' },
  { id: 'latin-sequence', direction: 'ltr', value: 'رتّب النقاط: A→C→E→G ثم اكتب الناتج.' },
  { id: 'latin-sequence-rtl-math', direction: 'rtl', value: 'رتّب النقاط: A → C → E → G ثم اكتب الناتج.' },
] satisfies Array<Omit<FixtureCase, 'presentation'>>;
const rendered = only ? CASES.filter((item) => item.direction === only) : CASES;

function App() {
  if (only === 'plain') {
    return (
      <main style={{ maxWidth: 720, margin: '0 auto', padding: 16, fontFamily: 'Tajawal, sans-serif' }}>
        {plainNotationCases.map(({ id, direction, value }) => (
          <section key={id} data-testid={id} className="mb-3 rounded-xl border p-4 text-2xl leading-loose">
            <QuestionRichContent value={value} mathDirection={direction} />
          </section>
        ))}
      </main>
    );
  }
  return (
    <main style={{ maxWidth: 920, margin: '0 auto', padding: 24, fontFamily: 'Tajawal, sans-serif' }}>
      {rendered.map((item) => (
        <section key={item.id} style={{ marginBottom: 24 }}>
          <div data-testid={item.id}>
            <QuestionRichContent value={item.value} mathDirection={item.direction} />
          </div>
          {item.presentation.optionLabelStyle ? (
            <div data-testid={item.id + '-labels'}>
              <span>{optionLabel(0, item.presentation)}</span>
              <span>{optionLabel(1, item.presentation)}</span>
              <span>{optionLabel(2, item.presentation)}</span>
              <span>{optionLabel(3, item.presentation)}</span>
            </div>
          ) : null}
        </section>
      ))}
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
