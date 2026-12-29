// R&D fixture ONLY. Not used by application, authoring or student content.
import katex from 'katex';
const expressions = {
 mixed: '٢٣\\frac{٣}{٤}',
 exponent: 'س^{٢}',
 root: '\\sqrt[3]{27}',
 comparison: 'س<−٦',
 decimal: '١٢٫٥',
 function: '\\text{جا}(س)',
 matrix: '\\begin{matrix}1&2\\\\3&4\\end{matrix}',
 sum: '\\sum_{i=1}^{n}i',
 limit: '\\lim_{س\\to0}\\frac{س}{٢}',
 integralDiagnostic: '\\int_0^1 x^2 dx',
};
const main = document.getElementById('root')!;
main.style.cssText = 'font-size:30px;line-height:1.6;font-family:serif';
for (const [name, expression] of Object.entries(expressions)) {
 const section = document.createElement('section');
 section.dataset.case = name;
 const label = document.createElement('div');
 label.dir = 'ltr';
 label.textContent = name + ' (research only)';
 section.appendChild(label);
 const output = document.createElement('div');
 katex.render(expression, output, {output:'mathml',displayMode:true,throwOnError:true,trust:false,maxExpand:100,maxSize:10,strict:'ignore'});
 output.querySelector('math')?.setAttribute('dir','rtl');
 section.appendChild(output);
 main.appendChild(section);
}
