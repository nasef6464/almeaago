import React, { useLayoutEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider, useAuth } from '../../../src/features/auth/state/AuthProvider';
import { QuestionBankAdminPage } from '../../../src/features/questionbank/pages/QuestionBankAdminPage';

function Fixture() {
  const { user, signIn } = useAuth();
  useLayoutEffect(() => {
    if (user?.role !== 'teacher') return;
    const privateDialog = document.querySelector('[aria-label="معاينة السؤال كما يراه الطالب"], [aria-label="تكبير صورة السؤال"]');
    document.documentElement.dataset.privateQuestionDialogAfterSwitch = privateDialog ? 'visible' : 'clear';
  }, [user?.id, user?.role]);
  return <><button type="button" style={{position:'fixed',top:0,left:0,zIndex:200}} onClick={() => void signIn('second@example.invalid','test')}>تبديل المستخدم التجريبي</button><output data-testid="actor-scope">{user?.id}:{user?.role}</output><QuestionBankAdminPage /></>;
}
createRoot(document.getElementById('root')!).render(<BrowserRouter><AuthProvider><Fixture /></AuthProvider></BrowserRouter>);
