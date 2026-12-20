import {
    type DirectorStudent
} from '../api/organizations-client';
export function exportDirectorStudents(students: DirectorStudent[], schoolName?: string) {
  const headers = ['رقم الطالب', 'اسم الطالب', 'البريد الإلكتروني', 'رقم الجوال', 'الفصل الدراسي', 'حالة الحساب'];
  const rows = students.map((s) => [
    s.studentId,
    s.name,
    s.email,
    s.phone || 'غير مسجل',
    s.className || 'بدون فصل',
    s.isActive ? 'نشط' : 'موقوف',
  ]);
  const csvContent = '\uFEFF' + [
    `تقرير طلاب المدرسة - ${schoolName || 'مدارس المئة'}`,
    `تاريخ الاستخراج: ${new Date().toLocaleDateString('ar-SA')} | إجمالي الطلاب: ${students.length}`,
    '',
    headers.join(','),
    ...rows.map((row) => row.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `تقرير_طلاب_${(schoolName || 'المدرسة').replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
