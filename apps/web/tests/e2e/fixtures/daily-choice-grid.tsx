import { createRoot } from 'react-dom/client';
import '@fontsource/tajawal/arabic-700.css';
import '@fontsource/tajawal/latin-700.css';
import '../../../src/app/styles.css';
import { AuthProvider } from '../../../src/features/auth/state/AuthProvider';
import { DailySpeedDrillCard } from '../../../src/features/learning/components/DailySpeedDrillCard';

createRoot(document.getElementById('root')!).render(
  <AuthProvider><main className="mx-auto max-w-3xl p-4"><DailySpeedDrillCard userId="choice-grid-fixture" /></main></AuthProvider>,
);
