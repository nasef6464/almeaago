import type { ReactNode } from 'react';

// Static table for printed documents (inside ReportPrintSheet). Screen
// tables use DataTable (sorting/pagination would hide rows on paper);
// print tables must render every row once, in order, with no controls.
export function PrintTable({ caption, columns, rows }: {
  caption: string;
  columns: readonly string[];
  rows: readonly (readonly ReactNode[])[];
}) {
  return (
    <table className="w-full text-right text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>{columns.map((column) => <th key={column} scope="col" className="border-b p-2">{column}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          <tr key={rowIndex}>
            {row.map((cell, cellIndex) => cellIndex === 0
              ? <th key={cellIndex} scope="row" className="border-b p-2 text-right font-normal">{cell}</th>
              : <td key={cellIndex} className="border-b p-2">{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
