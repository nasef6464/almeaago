import { createRoot } from 'react-dom/client';
import '../../../src/app/styles.css';
import { QuestionRichContent } from '../../../src/shared/components/QuestionRichContent';
const cases=[
  ['plain-arabic','٥^-٥'],['plain-variable','س^(−١)'],['plain-western','3^12'],['plain-positive','x^+2'],
  ['grouped-explicit','$٥^{-٥}$'],['unbraced-explicit','$٥^-٥$'],['lone-charge','$Na^+$'],
  ['legacy-ltr-numeric','$x^12$'],['explicit-ltr','$\\almeaaLTR{x^-2}$'],['explicit-rtl','$\\almeaaRTL{x^-2}$'],
  ['compound','5^2/3'],['raw-command','\\sqrt{٥^-٥}'],['unit','10 m^2'],['date','2026-12-29'],
];
createRoot(document.getElementById('root')!).render(<main style={{padding:12,display:'grid',gap:8,fontSize:28}}>{(['rtl','ltr'] as const).flatMap(direction=>cases.map(([id,value])=><section key={direction+id} data-case={direction+id} data-source={value}><small dir="ltr">{direction} {id}</small><QuestionRichContent value={value} mathDirection={direction}/></section>))}</main>);
