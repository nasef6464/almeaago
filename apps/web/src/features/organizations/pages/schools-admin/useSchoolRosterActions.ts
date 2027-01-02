import React, { useRef, useState } from 'react';
import { organizationsClient } from '../../api/organizations-client';
import type { SchoolWorkspaceState } from './useSchoolWorkspaceState';
import type { SchoolsDirectoryState } from './useSchoolsDirectory';
import { useAuth } from '../../../auth/state/AuthProvider';

export type SchoolRosterActions = ReturnType<typeof useSchoolRosterActions>;

export function useSchoolRosterActions(workspace: SchoolWorkspaceState, directory: Pick<SchoolsDirectoryState, 'setError' | 'setNotice' | 'loadSchools'>) {
  const { selectedSchool, activeSchoolIdRef, refreshSchoolFacts, classes, setClasses, selectedClassId, setStudents, setStudentActiveCount, setIsAddClassOpen, newClassName, setNewClassName, setIsAddStudentOpen, newStudentForm, setNewStudentForm } = workspace;
  const { setError, setNotice, loadSchools } = directory;
  const { getCsrfToken } = useAuth();
  const addPending = useRef(false);
  const addOperationIds = useRef(new Map<string, string>());
  const createPending=useRef(false);
  const [classCreateBusy,setClassCreateBusy]=useState(false);
  const [studentAddBusy,setStudentAddBusy] = useState(false);

  const handleCreateClass = async (e: React.FormEvent) => {
      e.preventDefault();
      if (createPending.current||!selectedSchool || !newClassName.trim()) return;
      const schoolId=selectedSchool.id;
      createPending.current=true;setClassCreateBusy(true);
      let dispatched=false;
      try {
        setError(null);
        const csrf = await getCsrfToken();
        dispatched=true;
        await organizationsClient.createClass(
          selectedSchool.id,
          { name: newClassName.trim() },
          csrf,
        );
        if(activeSchoolIdRef.current!==schoolId)return;
        setNotice(`تم إنشاء الفصل «${newClassName.trim()}» بنجاح.`);
        setNewClassName('');
        setIsAddClassOpen(false);
        const classesRes = await organizationsClient.allActiveClasses(selectedSchool.id);
        if(activeSchoolIdRef.current!==schoolId)return;
        if (classesRes && classesRes.classes) {
          setClasses(classesRes.classes);
        }
        void loadSchools();
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'تعذر إنشاء الفصل';
        if(activeSchoolIdRef.current===schoolId)setError(msg);
      }finally{if(dispatched&&activeSchoolIdRef.current===schoolId)refreshSchoolFacts();createPending.current=false;setClassCreateBusy(false);}
    };

  const handleAddStudent = async (e: React.FormEvent) => {
      e.preventDefault();
      if (addPending.current || !selectedSchool || !newStudentForm.name.trim() || !newStudentForm.email.trim() || !newStudentForm.password) return;
      const schoolId = selectedSchool.id;
      addPending.current = true;
      setStudentAddBusy(true);
      let dispatched=false;
      try {
        setError(null);
        const targetClassId = newStudentForm.classId || selectedClassId;
        if (!targetClassId || !classes.some(item=>item.id===targetClassId && item.status==='active')) {
          setError('يرجى إنشاء فصل دراسي أولًا قبل إضافة طالب.');
          return;
        }
        const csrf = await getCsrfToken();
        dispatched=true;
        const operationKey = `${schoolId}:${newStudentForm.email.trim().toLowerCase()}`;
        if (!addOperationIds.current.has(operationKey)) addOperationIds.current.set(operationKey, crypto.randomUUID());
        const result = await organizationsClient.addSchoolStudent(
          schoolId,
          {
            name: newStudentForm.name.trim(),
            email: newStudentForm.email.trim(),
            operationId: addOperationIds.current.get(operationKey)!,
            passwordMode: 'provided',
            password: newStudentForm.password,
            classId: targetClassId,
          },
          csrf,
        );
        if (activeSchoolIdRef.current !== schoolId) return;
        if (result.student.classId !== targetClassId) throw new Error('تعذّر التحقق من الفصل المستهدف.');
        addOperationIds.current.delete(operationKey);
        setNotice(result.created ? `تمت إضافة الطالب «${newStudentForm.name.trim()}» بنجاح.` : 'تم ربط الحساب الموجود بالفصل؛ لم تُغيّر كلمة مروره.');
        setIsAddStudentOpen(false);
        setNewStudentForm({ name: '', email: '', password: '', classId: '' });
        const classNameMap = new Map(classes.map((c) => [c.id, c.name]));
        const rosterRes = await organizationsClient.roster(selectedSchool.id, { role: 'student', isActive:true, limit: 1 });
        if (activeSchoolIdRef.current !== schoolId) return;
        if (rosterRes && Array.isArray(rosterRes.members)) {
          setStudentActiveCount(rosterRes.pagination?.total ?? null);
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
        if (activeSchoolIdRef.current === schoolId) setError(msg);
      } finally { if(dispatched&&activeSchoolIdRef.current===schoolId)refreshSchoolFacts();addPending.current = false; setStudentAddBusy(false); }
    };

  return {
    classCreateBusy,
    studentAddBusy,
    handleCreateClass,
    handleAddStudent,
  };
}
