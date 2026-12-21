export function QuestionEditorSectionNav() {
  return (
    <nav aria-label="أقسام محرر السؤال" className="mt-4 flex flex-wrap gap-1.5 rounded-2xl border border-amber-200 bg-white/70 p-2">
    <a href="#qf-editor-classification" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">التصنيف والهوية</a>
    <a href="#qf-editor-content" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">المحتوى العلمي</a>
    <a href="#qf-editor-options" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">الاختيارات والإجابة</a>
    <a href="#qf-editor-explanation" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">الشرح والتلميحات</a>
    <a href="#qf-editor-display" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">إعدادات العرض</a>
    <a href="#qf-editor-source-ai" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">المصدر والذكاء الاصطناعي</a>
    <a href="#qf-editor-review" className="rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-50">التحقق والمعاينة</a>
    </nav>
  );
}
