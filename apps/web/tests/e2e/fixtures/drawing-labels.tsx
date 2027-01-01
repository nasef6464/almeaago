import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {QuestionDrawingPad} from '../../../src/features/questionbank/components/QuestionDrawingPad';
import {OptionDrawing} from '../../../src/features/questionbank/components/LazyQuestionDrawingPad';
import {QuestionRichContent} from '../../../src/shared/components/QuestionRichContent';
const restoreId=new URLSearchParams(location.search).get('restore')??undefined;
let attempts=0;
const root=createRoot(document.getElementById('root')!);
if(location.search==='?mixed'){
  root.render(<main dir="rtl"><section data-testid="mixed-card">
    <QuestionRichContent as="div" presentation={{mathDirection:'ltr',numericStyle:'context'}}
      value={'Evaluate $\\frac{3}{5} + \\sqrt{16} + x^2 + \\sin(\\theta) + \\int_0^1 x\\,dx + \\lim_{x\\to 0}\\frac{\\sin x}{x} + \\sum_{i=1}^3 i + \\vec{v} + \\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}$ for $\\ce{H2O}$ at $g = \\pu{9.8 m/s^2}$ and point $(3, 5)$ — مختلط: نسبة 25%.'}/>
  </section><div data-testid="auto-card"><QuestionRichContent as="div" presentation={{mathDirection:'ltr',numericStyle:'context'}}
      value={'Evaluate <p dir="auto">$(3, 5)$ — مختلط</p><span dir="rtl">ملاحظة</span>'}/></div></main>);
}else if(location.search==='?option'){
  root.render(<OptionDrawing index={1} assetId="test-option-2" disabled={false} upload={async(index,file,remember)=>{
    if(++attempts===1)return false;
    remember?.('test-option-2');
    document.body.dataset.target=String(index);
    document.body.dataset.image=file.type;
    return file.size>0;
  }}/>);
}else{
  root.render(<main><QuestionDrawingPad assetId={restoreId} onInsertImage={url=>{const img=document.createElement('img');img.id='exported-figure';img.src=url;document.body.appendChild(img);}}/></main>);
}
