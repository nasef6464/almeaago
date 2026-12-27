import { BookOpen, Download, FilePenLine, PlusCircle, Upload } from 'lucide-react';

export type QuestionFactoryOperation = 'create' | 'import' | 'book' | 'update' | 'export';

interface QuestionFactoryOperationsNavProps {
  active: QuestionFactoryOperation;
  isAdmin: boolean;
  disabled?: boolean;
  onChange: (operation: QuestionFactoryOperation) => void;
}

const OPERATIONS = [
  { id: 'create', label: 'إنشاء سؤال', icon: PlusCircle },
  { id: 'import', label: 'الاستيراد الجماعي', icon: Upload, adminOnly: true },
  { id: 'book', label: 'مصنع الكتب', icon: BookOpen, adminOnly: true },
  { id: 'export', label: 'تصدير الحزمة', icon: Download, adminOnly: true },
  { id: 'update', label: 'تحديث الأسئلة', icon: FilePenLine, adminOnly: true },
] as const;

export function QuestionFactoryOperationsNav({ active, isAdmin, onChange, disabled = false }: QuestionFactoryOperationsNavProps) {
  const operations = OPERATIONS.filter((operation) => !('adminOnly' in operation) || !operation.adminOnly || isAdmin);
  return (
    <div role="group" aria-label="عمليات مصنع الأسئلة" className="flex flex-wrap gap-2 rounded-2xl border border-violet-100 bg-violet-50/60 p-2">
      {operations.map((operation) => {
        const selected = active === operation.id;
        const Icon = operation.icon;
        return (
          <button
            key={operation.id}
            type="button"
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(operation.id)}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-sm font-black transition-colors ${
              selected ? 'bg-slate-900 text-white shadow-sm' : 'bg-white text-slate-700 hover:bg-violet-100'
            }`}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{operation.label}</span>
          </button>
        );
      })}
    </div>
  );
}
