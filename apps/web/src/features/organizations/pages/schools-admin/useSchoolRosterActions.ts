import React from 'react';
import { organizationsClient } from '../../api/organizations-client';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';
import type { SchoolsDirectoryState } from './useSchoolsDirectory';
import { useAuth } from '../../../auth/state/AuthProvider';

export type SchoolRosterActions = ReturnType<typeof useSchoolRosterActions>;

export function useSchoolRosterActions(workspace: SchoolWorkspaceState, directory: Pick<SchoolsDirectoryState, 'setError' | 'setNotice' | 'loadSchools'>) {
  const { selectedSchool, classes, setClasses, selectedClassId, setStudents, setIsAddClassOpen, newClassName, setNewClassName, setIsAddStudentOpen, newStudentForm, setNewStudentForm } = workspace;
  const { setError, setNotice, loadSchools } = directory;
  const { getCsrfToken } = useAuth();

  const handleCreateClass = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!selectedSchool || !newClassName.trim()) return;
      try {
        setError(null);
        const csrf = await getCsrfToken();
        await organizationsClient.createClass(
          selectedSchool.id,
          { name: newClassName.trim(), code: `CLS-${Date.now().toString().slice(-4)}` },
          csrf,
        );
        setNotice(`تم إنشاء الفصل «${newClassName.trim()}» بنجاح.`);
        setNewClassName('');
        setIsAddClassOpen(false);
        const classesRes = await organizationsClient.classes(selectedSchool.id);
        if (classesRes && classesRes.classes) {
          setClasses(classesRes.classes);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر إنشاء الفصل';
        setError(msg);
      }
    };

  const handleAddStudent = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!selectedSchool || !newStudentForm.name.trim() || !newStudentForm.email.trim()) return;
      try {
        setError(null);
        const targetClassId = newStudentForm.classId || selectedClassId || (classes[0]?.id || '');
        if (!targetClassId) {
          setError('يرجى إنشاء فصل دراسي أولًا قبل إضافة طالب.');
          return;
        }
        const csrf = await getCsrfToken();
        await organizationsClient.addSchoolStudent(
          selectedSchool.id,
          {
            name: newStudentForm.name.trim(),
            email: newStudentForm.email.trim(),
            password: newStudentForm.password || 'Student@123456',
            classId: targetClassId,
          },
          csrf,
        );
        setNotice(`تمت إضافة الطالب «${newStudentForm.name.trim()}» بنجاح.`);
        setIsAddStudentOpen(false);
        setNewStudentForm({ name: '', email: '', password: '', classId: '' });
        const classNameMap = new Map(classes.map((c) => [c.id, c.name]));
        const rosterRes = await organizationsClient.roster(selectedSchool.id, { role: 'student', limit: 100 });
        if (rosterRes && Array.isArray(rosterRes.members)) {
          setStudents(
            rosterRes.members.map((m) => {
              const firstClassId = m.classIds?.[0] || null;
              return {
                studentId: m.userId,
                name: m.name,
                email: m.email,
                phone: '',
                isActive: m.status === 'active',
                classId: firstClassId,
                className: firstClassId ? classNameMap.get(firstClassId) || null : null,
              };
            }),
          );
        }
        void loadSchools();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر إضافة الطالب';
        setError(msg);
      }
    };

  return {
    handleCreateClass,
    handleAddStudent,
  };
}
