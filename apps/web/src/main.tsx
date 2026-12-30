import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';

import { App } from './app/App';
import '@fontsource/tajawal/arabic-300.css';
import '@fontsource/tajawal/arabic-400.css';
import '@fontsource/tajawal/arabic-500.css';
import '@fontsource/tajawal/arabic-700.css';
import '@fontsource/tajawal/arabic-800.css';
import '@fontsource/tajawal/arabic-900.css';
import '@fontsource/tajawal/latin-300.css';
import '@fontsource/tajawal/latin-400.css';
import '@fontsource/tajawal/latin-500.css';
import '@fontsource/tajawal/latin-700.css';
import '@fontsource/tajawal/latin-800.css';
import '@fontsource/tajawal/latin-900.css';
import './app/styles.css';
import { NotificationProvider } from './features/notifications/state/NotificationProvider';
import { AuthProvider } from './features/auth/state/AuthProvider';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <NotificationProvider><App /></NotificationProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
