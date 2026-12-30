import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {QuestionRichContent} from '../../../src/shared/components/QuestionRichContent';
import {QuestionSymbolPalette} from '../../../src/features/questionbank/components/QuestionSymbolPalette';
import {useState} from 'react';
const arabic=[
 ['frac','\\frac{١}{\\frac{٢}{٣}}'],['root','\\sqrt[٣]{١٧}'],['power','س^{٣}_{٢}'],['ineq','س<−٦'],['set','س\\in\\{١,٢\\}'],
 ['geometry','\\overleftrightarrow{\\text{أ ب}}\\perp\\overleftarrow{\\text{ج د}}'],['mixed','٢٣\\frac{٣}{٤}'],['percent','٣٥\\%'],
 ['periodic','٠٫٠\\overline{٥}'],['logic','\\forall س\\in ص'],['abs','|س−٣|'],['relation','س\\approx ص'],
 ['matrix','\\begin{pmatrix}١&٢\\\\٣&٤\\end{pmatrix}'],['matrix3','\\begin{bmatrix}١&٢&٣\\\\٤&٥&٦\\\\٧&٨&٩\\end{bmatrix}'],['det','\\begin{vmatrix}١&٢\\\\٣&\\frac{٤}{٥}\\end{vmatrix}'],
 ['vector','\\vec{س}'],['accel','\\ddot{س}'],['velocity','\\dot{س}'],['mean','\\bar{س}'],['unit','\\hat{س}'],['underline','\\underline{س}'],['tilde','\\tilde{س}'],['named','\\operatorname{جا}(س)'],['physics-greek','\\rho+\\phi+\\hbar+\\partial'],
];
const latin=[
 ['matrix','\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}'],['trig','\\sin(\\theta)+\\cos(\\theta)'],['log','\\log_{2}(8)'],
 ['integral','\\int_0^1 x^2\\,dx'],['derivative','\\frac{d}{dx}x^2=2x'],['limit','\\lim_{x\\to0}\\frac{\\sin x}{x}'],
 ['sum','\\sum_{i=1}^{n}i^2'],['product','\\prod_{k=1}^n k'],['vector','\\vec{F}=m\\vec{a}'],
 ['prob','P(A\\mid B)=\\frac{P(A\\cap B)}{P(B)}'],['statistics','\\sigma=\\sqrt{\\frac{\\sum (x_i-\\mu)^2}{N}}'],
 ['complex','z=a+bi'],['cases','\\begin{cases}x,&x>0\\\\-x,&x<0\\end{cases}'],
 ['physics','E=mc^2'],['speed','v=v_0+at'],['ohm','V=IR'],['electric','F=k\\frac{q_1q_2}{r^2}'],
 ['waves','v=f\\lambda'],['momentum','\\vec p=m\\vec v'],['units','\\pu{9.81 m/s2}'],['scientific','6.02\\times10^{23}'],
 ['chem','\\ce{2 H2 + O2 -> 2 H2O}'],['ion','\\ce{Na+ + Cl- -> NaCl}'],['equilibrium','\\ce{N2 + 3 H2 <=> 2 NH3}'],
 ['isotope','\\ce{^{14}_{6}C}'],['state','\\ce{NaCl(aq)}'],['enthalpy','\\Delta H=\\pu{-25 kJ/mol}'],
 ['greek','\\alpha+\\beta+\\gamma+\\rho+\\omega+\\Omega'],['comparison','a\\le b\\neq c'],['root','\\sqrt[5]{\\frac{a}{b}}'],
];
function App(){const [value,setValue]=useState('النص: ');return <main style={{padding:12}}>
  <label>النص<input aria-label="نص الاختبار" value={value} onChange={e=>setValue(e.target.value)}/></label>
  <QuestionSymbolPalette onInsert={symbol=>setValue(old=>old+symbol)}/>
  <div data-case="custom"><QuestionRichContent value={value}/></div>
  {arabic.map(([name,latex])=><section key={'ar'+name} data-case={'ar'+name} className="my-2 rounded border p-3 text-xl"><QuestionRichContent value={'$'+latex+'$'} presentation={{mathDirection:'rtl',numericStyle:'context'}}/></section>)}
  {latin.map(([name,latex])=><section key={'en'+name} data-case={'en'+name} className="my-2 rounded border p-3 text-xl"><QuestionRichContent value={'$\\almeaaLTR{'+latex+'}$'} presentation={{mathDirection:'rtl',numericStyle:'context'}}/></section>)}
  <section data-case="mixed-direction"><QuestionRichContent value={'العربي $\\almeaaRTL{\\sqrt{17}}$ ثم English $\\almeaaLTR{\\frac{12}{3}}$ و $\\ce{H2O}$'} presentation={{mathDirection:'rtl',numericStyle:'context'}}/></section>
</main>}
createRoot(document.getElementById('root')!).render(<App/>);
