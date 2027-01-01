import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface ReportPrintSheetProps {
  id: 'school-handover-print' | 'professional-report-print' | 'director-executive-print'
    | 'assessment-result-print' | 'classroom-session-report-print'
    | 'classroom-professional-evidence-print' | 'parent-weekly-print'
    | 'assessment-session-qr-print' | 'course-certificate-print'
    | 'teacher-appreciation-print' | 'teacher-worksheet-print';
  // 'report' flattens to black on white. 'document' keeps the approved
  // designed document (certificate/worksheet) exactly as on screen, with
  // print-color-adjust so its colors reach paper; the portal, A4 page,
  // isolation, dark-mode guard, and hidden actions stay unified.
  variant?: 'report' | 'document';
  children: ReactNode;
}

// Light palette (Tailwind default rgb triples) for every class the global
// dark theme in app/styles.css remaps under html.dark. The document variant
// restores each remapped class to its light value inside the print sheet,
// scoped to html.dark so light-mode print is untouched: without this, dark
// remaps such as text-amber-900 -> pale yellow and text-rose-800 -> pale
// pink wash out on the restored white paper. Keep in sync with the
// html.dark rules: a new dark remap needs its inverse here.
const LIGHT_RGB: Record<string, Record<number, string>> = {
  gray: { 50: '249 250 251', 100: '243 244 246', 200: '229 231 235', 300: '209 213 219', 400: '156 163 175', 500: '107 114 128', 600: '75 85 99', 700: '55 65 81', 800: '31 41 55', 900: '17 24 39' },
  slate: { 50: '248 250 252', 100: '241 245 249', 200: '226 232 240', 300: '203 213 225', 400: '148 163 184', 500: '100 116 139', 600: '71 85 105', 700: '51 65 85', 800: '30 41 59', 900: '15 23 42', 950: '2 6 23' },
  zinc: { 50: '250 250 250', 100: '244 244 245', 200: '228 228 231', 700: '63 63 70', 900: '24 24 27' },
  neutral: { 50: '250 250 250', 900: '23 23 23' },
  indigo: { 50: '238 242 255', 100: '224 231 255', 200: '199 210 254', 800: '55 48 163', 900: '49 46 129', 950: '30 27 75' },
  emerald: { 50: '236 253 245', 100: '209 250 229', 200: '167 243 208', 800: '6 95 70', 900: '6 78 59', 950: '2 44 34' },
  amber: { 50: '255 251 235', 100: '254 243 199', 200: '253 230 138', 800: '146 64 14', 900: '120 53 15', 950: '69 26 3' },
  rose: { 50: '255 241 242', 100: '255 228 230', 200: '254 205 211', 800: '159 18 57', 900: '136 19 55', 950: '76 5 25' },
  sky: { 50: '240 249 255', 100: '224 242 254', 200: '186 230 253', 800: '7 89 133', 900: '12 74 110', 950: '8 47 73' },
  purple: { 50: '250 245 255', 100: '243 232 255', 200: '233 213 255', 800: '107 33 168', 900: '88 28 135', 950: '59 7 100' },
  cyan: { 50: '236 254 255', 100: '207 250 254', 200: '165 243 252', 800: '21 94 117', 900: '22 78 99', 950: '8 51 68' },
  orange: { 50: '255 247 237', 100: '255 237 213', 200: '254 215 170', 800: '154 52 18', 900: '124 45 18', 950: '67 20 7' },
  violet: { 50: '245 243 255', 100: '237 233 254', 200: '221 214 254', 800: '91 33 182', 900: '76 29 149', 950: '46 16 101' },
};
const TINTED_HUES = ['indigo', 'emerald', 'amber', 'rose', 'sky', 'purple', 'cyan', 'orange', 'violet'];
const BG_OPACITY_STEPS = [0, 5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 100];

function darkRestoreCss(id: string): string {
  const scope = `html.dark #${id}`;
  const rules: string[] = [];
  const rgb = (hue: string, shade: number) => `rgb(${LIGHT_RGB[hue][shade]})`;
  const utility = (prefix: string, property: string, hue: string, shades: number[]) => {
    for (const shade of shades) rules.push(`${scope} .${prefix}-${hue}-${shade}{${property}:${rgb(hue, shade)}!important}`);
  };
  // Element-level dark remaps first, at :where() specificity so any utility
  // class on the same element (restored below) still wins.
  rules.push(
    `${scope} :where(aside,table,thead,[role="dialog"],[role="dialog"]>div,.teaching-board,.whiteboard-canvas){background-color:transparent!important;color:inherit!important;border-color:rgb(229 231 235)!important}`,
    `${scope} :where(thead th,tbody tr,.katex,.katex-display,.katex-html){color:inherit!important;border-color:rgb(229 231 235)!important}`,
    `${scope} .question-rich-content :where(th,td){border-color:rgb(203 213 225)!important}`,
    `${scope} :where(a.bg-white,button.bg-white){color:inherit!important;border-color:rgb(229 231 235)!important}`,
    `${scope} :where(input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),select,textarea){background-color:transparent!important;color:inherit!important;border-color:rgb(229 231 235)!important}`,
    `${scope} :where(input,textarea)::placeholder{color:rgb(156 163 175)!important}`,
  );
  // Neutral surfaces, borders, and text.
  rules.push(`${scope} .bg-white{background-color:#fff!important}`);
  for (const hue of ['gray', 'slate', 'zinc', 'neutral']) utility('bg', 'background-color', hue, [50]);
  for (const hue of ['gray', 'slate', 'zinc']) utility('bg', 'background-color', hue, [100]);
  for (const hue of ['gray', 'slate']) utility('bg', 'background-color', hue, [200]);
  for (const hue of ['gray', 'slate', 'zinc']) utility('border', 'border-color', hue, [100, 200]);
  for (const hue of ['gray', 'slate']) utility('border', 'border-color', hue, [300]);
  for (const [hue, shade] of [['gray', 100], ['gray', 200], ['slate', 100]] as const) {
    rules.push(`${scope} .divide-${hue}-${shade}>:not([hidden])~:not([hidden]){border-color:${rgb(hue, shade)}!important}`);
  }
  utility('text', 'color', 'gray', [400, 500, 600, 700, 800, 900]);
  utility('text', 'color', 'slate', [400, 500, 600, 700, 800, 900, 950]);
  utility('text', 'color', 'zinc', [700, 900]);
  utility('text', 'color', 'neutral', [900]);
  // Tinted panels, borders, and dark-shade text (amber/rose alerts included).
  for (const hue of TINTED_HUES) {
    utility('bg', 'background-color', hue, [50]);
    for (const step of BG_OPACITY_STEPS) {
      rules.push(`${scope} [class~="bg-${hue}-50/${step}"]{background-color:rgb(${LIGHT_RGB[hue][50]}/${step / 100})!important}`);
    }
    utility('border', 'border-color', hue, [100, 200]);
    utility('text', 'color', hue, [800, 900, 950]);
  }
  // Gradient stops the dark theme rewrites to near-black.
  const gradientStops: Array<[string, string]> = [['white', '255 255 255']];
  for (const hue of ['slate', 'gray', 'zinc', 'neutral']) gradientStops.push([`${hue}-50`, LIGHT_RGB[hue][50]]);
  for (const [name, triple] of gradientStops) {
    rules.push(
      `${scope} .from-${name}{--tw-gradient-from:rgb(${triple}) var(--tw-gradient-from-position)!important;--tw-gradient-to:rgb(${triple}/0) var(--tw-gradient-to-position)!important;--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)!important}`,
      `${scope} .via-${name}{--tw-gradient-to:rgb(${triple}/0) var(--tw-gradient-to-position)!important;--tw-gradient-stops:var(--tw-gradient-from),rgb(${triple}) var(--tw-gradient-via-position),var(--tw-gradient-to)!important}`,
      `${scope} .to-${name}{--tw-gradient-to:rgb(${triple}) var(--tw-gradient-to-position)!important}`,
    );
  }
  for (const hue of ['slate', 'gray']) {
    const triple = LIGHT_RGB[hue][100];
    rules.push(
      `${scope} .from-${hue}-100{--tw-gradient-from:rgb(${triple}) var(--tw-gradient-from-position)!important;--tw-gradient-to:rgb(${triple}/0) var(--tw-gradient-to-position)!important;--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)!important}`,
      `${scope} .to-${hue}-100{--tw-gradient-to:rgb(${triple}) var(--tw-gradient-to-position)!important}`,
    );
  }
  return rules.join('\n        ');
}

// Mount only while the owning report/document is active and its print gate
// passes. Do not copy dashboard DOM, filters, or controls into the sheet.
export function ReportPrintSheet({ id, variant = 'report', children }: ReportPrintSheetProps) {
  // Shared by both variants: a long table must repeat its header on every
  // A4 page (a scroll/overflow wrapper or a break-inside:avoid ancestor
  // stops Chromium repeating thead), and screen-only clipping utilities
  // (truncate / line-clamp / max-h) must not cut text on paper. Images keep
  // their max-h so a worksheet figure cannot grow past the page.
  const tableAndTextCss = `
        #${id} table{width:100%!important;max-width:100%!important}
        #${id} thead{display:table-header-group!important}
        #${id} tfoot{display:table-footer-group!important}
        #${id} tr{break-inside:avoid}
        #${id} td,#${id} th{overflow-wrap:anywhere!important;white-space:normal!important}
        #${id} *:has(>table){overflow:visible!important;max-height:none!important}
        #${id} .truncate,#${id} [class*="line-clamp-"]{display:block!important;overflow:visible!important;text-overflow:clip!important;white-space:normal!important;-webkit-line-clamp:none!important}
        #${id} :not(img)[class*="max-h-"]{max-height:none!important}
        #${id} :where(.fixed,.sticky){position:static!important}`;
  const documentCss = `
        #${id},#${id} *{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
        ${darkRestoreCss(id)}
        #${id} > article,#${id} > div{max-width:none!important;box-shadow:none!important}
        #${id} .teacher-appreciation{break-inside:avoid}
        #${id} .worksheet-question{break-inside:avoid}
        #${id} .teacher-worksheet{border:0!important;padding:0!important}
        ${tableAndTextCss}`;
  const reportCss = `
        #${id},#${id} *{color:#111!important;background-color:#fff!important;border-color:#d1d5db!important;box-shadow:none!important}
        #${id} :not(img){max-height:none!important}
        #${id} :where(div,section,article,li,p,span,dd,dt,h1,h2,h3,h4,h5,h6):not(.whitespace-pre-wrap):not(.whitespace-pre-line){overflow:visible!important;text-overflow:clip!important;white-space:normal!important}
        #${id} table{table-layout:fixed}
        #${id} dl>div,#${id} .metric-card{break-inside:avoid}
        ${tableAndTextCss}`;
  return createPortal(
    <div id={id} className="hidden space-y-4" aria-hidden="true" dir="rtl">
      <style>{`@media print {
        @page {size:A4;margin:12mm}
        html,html.dark,body,html.dark body{color-scheme:light!important;background:#fff!important;color:#111!important;height:auto!important;min-height:0!important;margin:0!important;padding:0!important;overflow:visible!important}
        body > :not(#${id}){display:none!important}
        dialog::backdrop{display:none!important}
        #${id}{display:block!important;position:static!important;width:100%!important;overflow-wrap:anywhere!important;height:auto!important;max-width:none!important;max-height:none!important;overflow:visible!important;margin:0!important;padding:0!important;border:0!important;background:#fff!important}
        #${id} button,#${id} input,#${id} select,#${id} textarea,#${id} nav,#${id} .report-actions{display:none!important}
        #${id} thead button{display:inline!important;background:transparent!important;border:0!important;padding:0!important;font:inherit!important;color:inherit!important}
        #${id} thead button svg{display:none!important}
        ${variant === 'document' ? documentCss : reportCss}
      }`}</style>
      {children}
    </div>,
    document.body,
  );
}
