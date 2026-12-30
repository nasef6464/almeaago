import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {QuestionRichContent} from '../../../src/shared/components/QuestionRichContent';
const rtl = [
 ['arithmetic','4 + 5 \\times 2 = 14'], ['negative','س < −٦'], ['mixed','٢٣\\frac{٣}{٤}'],
 ['brackets','(س + ص)^2'], ['root','\\sqrt[3]{27}'], ['fraction','\\frac{س+1}{2}'],
 ['geometry','\\angle\\text{أ ب ج} \\cong \\angle\\text{د هـ و}'], ['sets','س \\in \\{1,2\\}'],
 ['statistics','\\overline{س}=٥'], ['symbols','\\theta + \\pi'], ['trig','\\sin(س)'], ['calculus','\\lim_{س\\to0}\\frac{1}{س}'], ['matrices','\\begin{matrix}1&2\\\\3&4\\end{matrix}'],
 ['invalid','\\frac{1}'], ['interval','[1,2)'], ['nested','\\frac{١+٢}{\\frac{٣}{٤}}'], ['repeating','٠٫٠\\overline{٥}'], ['segment','\\overleftarrow{\\text{س ص}}'], ['percent','٣٥\\%'], ['integral','\\int_0^1 x^2 dx'], ['sum','\\sum_{١}^{٣}س'], ['log','\\log{س}'], ['vector','\\vec{س}'], ['ambiguous','س^12'],
];
const ltr = [
 ['arithmetic','4 + 5 \\times 2 = 14'], ['negative','x < -6'], ['mixed','23\\frac{3}{4}'], ['brackets','(x+y)^2'],
 ['root','\\sqrt[3]{27}'], ['geometry','\\angle ABC \\cong \\angle DEF'], ['sets','x \\in \\{1,2\\}'],
 ['trig','\\sin(x)+\\log_{2}(8)'], ['stats','P(A\\mid B)=\\frac{1}{2}'], ['calculus','\\lim_{x\\to0}\\frac{\\sin x}{x}=1'],
 ['integral','\\int_0^1 x^2\\,dx'], ['derivative','\\frac{d}{dx}x^2=2x'], ['matrices','\\begin{matrix}1&2\\\\3&4\\end{matrix}'],
 ['vector','\\vec{v}=(1,2)'], ['science','\\mathrm{H}_2\\mathrm{O}'], ['interval','[1,2)'],
];
createRoot(document.getElementById('root')!).render(<main style={{display:'grid',gridTemplateColumns:'1fr',fontSize:24,gap:8}}>{([['rtl',rtl],['ltr',ltr]] as const).flatMap(([direction, formulas]) => formulas.map(([id,value]) => <section key={direction+id} data-case={direction+id}><small>{direction} {id}</small><QuestionRichContent value={'$'+value+'$'} mathDirection={direction}/></section>))}</main>);
