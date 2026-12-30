import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import '../../../src/app/styles.css';
import {SmartWhiteboardCanvas} from '../../../src/features/classroom/components/whiteboard/SmartWhiteboardCanvas';
import type {WhiteboardElement,WhiteboardTheme} from '../../../src/features/classroom/api/classroom-types';
const legacy:WhiteboardElement={id:'legacy-formula',tool:'formula',color:'#111827',strokeWidth:4,startX:12,startY:140,formula:'\\frac{1}'};
function Fixture(){
  const [elements,setElements]=useState<WhiteboardElement[]>([legacy]);
  const [theme,setTheme]=useState<WhiteboardTheme>('white');
  return <main className="space-y-4 p-2"><section data-testid="teacher-board"><SmartWhiteboardCanvas sessionId="synthetic-author" initialElements={elements} initialTheme={theme} onSyncState={(next,nextTheme)=>{setElements(next);setTheme(nextTheme)}}/></section><section data-testid="reader-board"><SmartWhiteboardCanvas sessionId="synthetic-reader" initialElements={elements} initialTheme={theme} isReadOnly/></section><pre data-testid="sync-source">{JSON.stringify(elements)}</pre></main>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
