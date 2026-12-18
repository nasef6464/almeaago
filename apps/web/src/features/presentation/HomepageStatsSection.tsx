import { Plus, Trash2 } from 'lucide-react';
import type { HomepageStat } from './homepage-types';
import { SelectField, TextField } from './HomepageManagerControls';

interface HomepageStatsSectionProps {
  stats: HomepageStat[];
  onAddStat: () => void;
  onUpdateStat: (index: number, updates: Partial<HomepageStat>) => void;
  onDeleteStat: (index: number) => void;
}

export function HomepageStatsSection({
  stats,
  onAddStat,
  onUpdateStat,
  onDeleteStat,
}: HomepageStatsSectionProps) {
  return (
    <section id="stats-section" className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 space-y-5 scroll-mt-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-bold text-gray-900">العدادات العلوية</h2>
          <p className="text-sm text-gray-500">يتحدث عدد الدورات المنشورة تلقائيًا. لبقية العدادات يمكنك إدخال قيمة موثّقة يدويًا، أو تركها غير متاحة.</p>
        </div>
        <button
          onClick={onAddStat}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-200 text-sm font-bold text-gray-700 hover:bg-gray-50"
        >
          <Plus size={16} />
          إضافة عداد
        </button>
      </div>

      <div className="space-y-4">
        {stats.map((stat, index) => (
          <div key={stat.id} className="rounded-2xl border border-gray-100 bg-gray-50/70 p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <TextField label="عنوان العداد" value={stat.label} onChange={(value) => onUpdateStat(index, { label: value })} />
              <SelectField
                label="نوع القيمة"
                value={stat.mode}
                onChange={(value) => onUpdateStat(index, { mode: value as HomepageStat['mode'] })}
                options={[
                  { value: 'dynamic', label: 'ديناميكي' },
                  { value: 'manual', label: 'يدوي' },
                ]}
              />
              <SelectField
                label="المصدر"
                value={stat.source}
                onChange={(value) => onUpdateStat(index, { source: value as HomepageStat['source'] })}
                options={[
                  { value: 'students', label: 'الطلاب' },
                  { value: 'courses', label: 'الدورات' },
                  { value: 'assets', label: 'المواد' },
                  { value: 'rating', label: 'التقييم' },
                ]}
              />
              <TextField
                label="القيمة اليدوية"
                value={stat.manualValue || ''}
                onChange={(value) => onUpdateStat(index, { manualValue: value })}
                disabled={stat.mode !== 'manual'}
              />
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => onDeleteStat(index)}
                className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-bold text-rose-600 hover:bg-rose-50"
              >
                <Trash2 size={15} />
                حذف
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
