import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ReportPrintSheetProps {
  id: 'school-handover-print' | 'professional-report-print';
  children: ReactNode;
}

// Mount only while the owning report is active. Do not copy dashboard DOM,
// filters, or controls into the printable sheet.
export function ReportPrintSheet({ id, children }: ReportPrintSheetProps) {
  return createPortal(
    <div id={id} className="hidden space-y-4" aria-hidden="true" dir="rtl">
      <style>{`@media print {
        @page {size:A4;margin:12mm}
        html,html.dark,body,html.dark body{color-scheme:light!important;background:#fff!important;color:#111!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;overflow:visible!important}
        body > :not(#${id}){display:none!important}
        dialog::backdrop{display:none!important}
        #${id}{display:block!important;position:static!important;width:100%!important;overflow-wrap:anywhere!important;height:auto!important;max-width:none!important;max-height:none!important;overflow:visible!important;margin:0!important;padding:0!important;border:0!important;background:#fff!important}
        #${id},#${id} *{color:#111!important;background-color:#fff!important;border-color:#d1d5db!important;box-shadow:none!important}
        #${id} .overflow-x-auto{overflow:visible!important;border-radius:0!important}
        #${id} table{width:100%!important;table-layout:fixed}
        #${id} td,#${id} th{overflow-wrap:anywhere}
        #${id} tr,#${id} dl>div{break-inside:avoid}
        #${id} thead{display:table-header-group}
      }`}</style>
      {children}
    </div>,
    document.body,
  );
}
