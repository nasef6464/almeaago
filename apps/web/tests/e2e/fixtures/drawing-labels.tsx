import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {QuestionDrawingPad} from '../../../src/features/questionbank/components/QuestionDrawingPad';
import {OptionDrawing} from '../../../src/features/questionbank/components/LazyQuestionDrawingPad';
let attempts=0;
const root=createRoot(document.getElementById('root')!);
if(location.search==='?option'){
  root.render(<OptionDrawing index={1} assetId="test-option-2" disabled={false} upload={async(index,file,remember)=>{
    if(++attempts===1)return false;
    remember?.('test-option-2');
    document.body.dataset.target=String(index);
    document.body.dataset.image=file.type;
    return file.size>0;
  }}/>);
}else{
  root.render(<main><QuestionDrawingPad onInsertImage={url=>{const img=document.createElement('img');img.id='exported-figure';img.src=url;document.body.appendChild(img);}}/></main>);
}
