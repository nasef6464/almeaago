import React from 'react';
import type { ParentChildSummary } from '../api/parents-types';

interface ParentChildSelectorProps {
  children: ParentChildSummary[];
  selectedId: string;
  onSelect: (id: string) => void;
}

export function ParentChildSelector({ children, selectedId, onSelect }: ParentChildSelectorProps) {
  return (
    <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
      {children.map((child) => (
        <button
          key={child.studentId}
          type="button"
          onClick={() => onSelect(child.studentId)}
          className={`shrink-0 rounded-2xl border px-4 py-2 text-xs font-black transition-all ${
            selectedId === child.studentId ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          {child.name}
        </button>
      ))}
    </div>
  );
}
