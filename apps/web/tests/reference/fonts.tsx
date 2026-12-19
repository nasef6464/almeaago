// Isolated source-component renderer under shared layout constraints. This is
// NOT the original whole application and does not certify its surrounding shell.
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import {AuthProvider,useAuth} from '../../src/features/auth/state/AuthProvider';
import {AdminDashboardShell} from '../../src/features/content/components/AdminDashboardShell';
import {PlatformFontsManager} from './generated/PlatformFontsManager';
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
import '../../src/app/styles.css';
function Reference(){const {user,loading}=useAuth();return <AdminDashboardShell>{!loading&&user?.roles.includes('admin')?<PlatformFontsManager/>:null}</AdminDashboardShell>;}
createRoot(document.getElementById('root')!).render(<BrowserRouter><AuthProvider><Reference/></AuthProvider></BrowserRouter>);
