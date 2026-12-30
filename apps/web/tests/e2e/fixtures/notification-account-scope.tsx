import {createRoot} from 'react-dom/client';
import {StrictMode} from 'react';
import '../../../src/app/styles.css';
import {AuthProvider,useAuth} from '../../../src/features/auth/state/AuthProvider';
import {NotificationProvider} from '../../../src/features/notifications/state/NotificationProvider';
import {NotificationBell} from '../../../src/features/public/header/dependencies/NotificationBell';
import {NotificationInboxPage} from '../../../src/features/notifications/pages/NotificationInboxPage';
function Fixture(){
 const {signIn,signOut,user}=useAuth();
 return <main><button type="button" onClick={()=>void signIn('b@example.invalid','fixture-password')}>بدّل الحساب</button><button type="button" onClick={()=>void signIn('status@example.invalid','fixture-password')}>تغيير الحالة</button><output data-testid="account-status">{user?.status||'guest'}</output><button type="button" onClick={()=>void signOut()}>خروج</button><output data-testid="account">{user?.id||'guest'}</output><NotificationBell/><NotificationInboxPage/></main>;
}
createRoot(document.getElementById('root')!).render(<StrictMode><AuthProvider><NotificationProvider><Fixture/></NotificationProvider></AuthProvider></StrictMode>);
