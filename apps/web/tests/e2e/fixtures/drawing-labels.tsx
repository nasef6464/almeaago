import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {QuestionDrawingPad} from '../../../src/features/questionbank/components/QuestionDrawingPad';
createRoot(document.getElementById('root')!).render(<main><QuestionDrawingPad onInsertImage={url=>{const img=document.createElement('img');img.id='exported-figure';img.src=url;document.body.appendChild(img);}}/></main>);
