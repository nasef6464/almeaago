import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {QuestionRichContent} from '../../../src/shared/components/QuestionRichContent';
const formulas = [
 ['mixed', '$٢٣\\frac{٣}{٤}$'],
 ['exp','$٣^{٥}$'],
 ['relation','$س < −٦$'],
 ['bare','>'],
 ['baretex','$>$'],
 ['periodic','٠,٠٥̅'],
 ['arithmetic','$٤س + ٤ \\div ٤$'],
 ['arrow','$\\overleftarrow{\\text{س ص}}$']
];
createRoot(document.getElementById('root')!).render(<main style={{display:'grid',gridTemplateColumns:'1fr 1fr',fontSize:24,gap:10}}>{(['rtl','ltr'] as const).flatMap(direction => formulas.map(([id,value]) => <section key={direction+id} data-case={direction+id}><small>{direction} {id}</small><QuestionRichContent value={value} mathDirection={direction}/></section>))}</main>);
