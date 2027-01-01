import { lintQuestionMathText } from 'file:///c:/almeaago/almeaa-qf-combo-1231/apps/web/src/lib/questionMathAuthoring.ts';
import { isRtlLatexSupported } from 'file:///c:/almeaago/almeaa-qf-combo-1231/apps/web/src/lib/rtlMath/arabicRtlMath.ts';

const cases = [
  ['AR_frac', 'rtl', '$\\frac{٣}{٥}$'],
  ['AR_sqrt', 'rtl', '$\\sqrt{١٦}$'],
  ['AR_cbrt', 'rtl', '$\\sqrt[3]{٢٧}$'],
  ['AR_power', 'rtl', '$س^{٢}$'],
  ['AR_matrix', 'rtl', '$\\begin{pmatrix}١&٢\\\\٣&٤\\end{pmatrix}$'],
  ['AR_vector', 'rtl', '$\\overrightarrow{أب}$'],
  ['AR_vec_short', 'rtl', '$\\vec{أ}$'],
  ['AR_percent', 'rtl', '$٢٥\\%$'],
  ['AR_coords', 'rtl', '$(٣، ٥)$'],
  ['AR_sin_UNSUP', 'rtl', '$\\sin(س)$'],
  ['AR_cos_UNSUP', 'rtl', '$\\cos(س)$'],
  ['AR_log_UNSUP', 'rtl', '$\\log(٢)$'],
  ['AR_int_UNSUP', 'rtl', '$\\int_0^1 س$'],
  ['AR_lim_UNSUP', 'rtl', '$\\lim_{س \\to ٠} س$'],
  ['AR_sum_UNSUP', 'rtl', '$\\sum_{ر=١}^٣ ر$'],
  ['AR_chem_UNSUP', 'rtl', '$\\ce{H2O}$'],
  ['AR_pu_UNSUP', 'rtl', '$\\pu{9.8 m/s^2}$'],
  ['AR_unknown_cmd', 'rtl', '$\\foobar{1}$'],
  ['AR_unclosed', 'rtl', '$\\frac{1}{2}'],
  ['AR_ambig_power', 'rtl', '$س^12$'],
  ['EN_frac', 'ltr', '$\\frac{3}{5}$'],
  ['EN_sqrt', 'ltr', '$\\sqrt{16}$'],
  ['EN_cbrt', 'ltr', '$\\sqrt[3]{27}$'],
  ['EN_power', 'ltr', '$x^2$'],
  ['EN_matrix', 'ltr', '$\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$'],
  ['EN_vec', 'ltr', '$\\vec{v}$'],
  ['EN_sin_cos', 'ltr', '$\\sin(\\theta)+\\cos(\\theta)$'],
  ['EN_log', 'ltr', '$\\log_{10}(100)$'],
  ['EN_int', 'ltr', '$\\int_0^1 x\\,dx$'],
  ['EN_lim', 'ltr', '$\\lim_{x\\to 0}\\frac{\\sin x}{x}$'],
  ['EN_sum', 'ltr', '$\\sum_{i=1}^3 i$'],
  ['EN_chem', 'ltr', '$\\ce{H2O}$'],
  ['EN_pu', 'ltr', '$\\pu{9.8 m/s^2}$'],
  ['EN_coords', 'ltr', '$(3, 5)$'],
  ['EN_ambiguous_arg', 'ltr', '$x^12$'],
  ['EN_invalid_tex', 'ltr', '$\\frac{1}{}$'],
];

for (const [name, dir, txt] of cases) {
  const latex = txt.startsWith('$') && txt.endsWith('$') ? txt.slice(1, -1) : '';
  const rtlOk = dir === 'rtl' && latex ? isRtlLatexSupported(latex) : 'n/a';
  const warn = lintQuestionMathText(txt, dir);
  console.log([name, dir, 'rtlOk=' + rtlOk, 'warn=' + JSON.stringify(warn)].join(' | '));
}
