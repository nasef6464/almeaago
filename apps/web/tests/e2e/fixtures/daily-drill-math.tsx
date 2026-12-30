import {createRoot} from 'react-dom/client';
import '../../../src/app/styles.css';
import {DailySpeedDrillModal} from '../../../src/features/learning/components/DailySpeedDrillModal';
import { AuthProvider } from '../../../src/features/auth/state/AuthProvider';
import type {SpeedDrillQuestion} from '../../../src/features/learning/components/dailySpeedDrillData';
const questions:SpeedDrillQuestion[]=[
 {id:'s1',category:'كمي',skill:'كسور',question:'أوجد $\\frac{1}{2}$',options:['$\\sqrt{17}$','27','32','18'],correctAnswerIndex:1,speedTrick:'الشرح $\\frac{1}{2}$',targetSeconds:20},
 {id:'s2',category:'تحصيلي',skill:'رياضيات',question:'Find $\\sqrt{x}$',options:['$\\frac{1}{2}$','3','4','5'],correctAnswerIndex:1,speedTrick:'Use $\\sqrt{x}$',targetSeconds:20},
];
createRoot(document.getElementById('root')!).render(<AuthProvider><DailySpeedDrillModal isOpen onClose={()=>{}} questions={questions} userId="synthetic-math-drill"/></AuthProvider>);
