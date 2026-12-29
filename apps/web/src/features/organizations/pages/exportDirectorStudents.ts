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
  const csvField = (value: string) => {
    const safe = /^[\s\uFEFF]*[=+@-]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csvContent = '\uFEFF' + [
    csvField(`تقرير طلاب المدرسة - ${schoolName || 'مدارس المئة'}`),
    `تاريخ الاستخراج: ${new Date().toLocaleDateString('ar-SA')} | إجمالي الطلاب: ${students.length}`,
    '',
    headers.join(','),
    ...rows.map((row) => row.map(csvField).join(',')),
  ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `تقرير_طلاب_${(schoolName || 'المدرسة').replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
