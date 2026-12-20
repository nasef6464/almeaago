import { createRoot } from 'react-dom/client';
import { normalizeQuestionHtml } from '../../../src/lib/questionHtml';

const cases = [
  { id: 'delimited', source: 'ناتج \\(\\frac{1}{2}\\) ثم \\[\\sqrt{3}\\]' },
  { id: 'slash', source: 'هل يكافئ 2/5؟ والصيغة 0/0' },
  { id: 'decimal-date', source: 'الناتج 5/2.5 والتاريخ 12/5/2026' },
  { id: 'sanitized', source: '<strong>سؤال</strong><span style="color:red" onmouseover="window.mathAttack=1">x</span><script>window.mathAttack=2</script><a href="javascript:window.mathAttack=3">رابط</a> $x^2$' },
  { id: 'entity', source: '&lt;img src=x onerror=window.mathAttack=4&gt;' },
  { id: 'stored-math', source: '<span class="katex"><math><semantics><mrow><mi>x</mi></mrow><annotation encoding="application/x-tex">x</annotation></semantics></math></span>' },
  { id: "plain-compare", source: "إذا كان س < 5 و س > 2" },
  { id: "math-compare", source: "قارن بين $a<b$ و $c>d$" },
  { id: "matrix", source: "$\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}$" },
  { id: "math-script", source: "$<script>window.mathAttack=1</script>$" },
  { id: "math-image", source: "$<img src=x onerror=\"window.mathAttack=2\">$" },
  { id: "math-link", source: "$<a href=\"javascript:window.mathAttack=3\">x</a>$" },
  { id: "stored-compare", source: "قارن بين $a&lt;b$ و $c&gt;d$" },
  { id: "stored-matrix", source: "$\\begin{pmatrix} 1 &amp; 2 \\\\ 3 &amp; 4 \\end{pmatrix}$" },
  { id: "stored-math-script", source: "$&lt;script&gt;window.mathAttack=9&lt;/script&gt;$" },
];

createRoot(document.getElementById('root')!).render(
  <div>
    {cases.map((item) => (
      <div key={item.id} data-testid={item.id} dangerouslySetInnerHTML={{ __html: normalizeQuestionHtml(item.source) }} />
    ))}
  </div>,
);
