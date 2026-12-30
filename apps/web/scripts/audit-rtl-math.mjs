#!/usr/bin/env node
/** Read-only export audit. No DB or write requests. Use reviewed source to fix
 * candidates in a new question revision; never reverse stored data in bulk. */
import { readFileSync, statSync } from 'node:fs';
import { auditRowsForRtlMathFallbacks, auditRowsForPlainRtlNotation, formatRtlMathAudit, rowUsesRtlMath } from '../src/lib/rtlMath/rtlMathAudit.ts';

const [file, ...flags] = process.argv.slice(2);
const maxBytes = 32 * 1024 * 1024;
function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function parseRows(text) {
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { parsed = text.split(/\r?\n/).filter(line => line.trim()).map(line => JSON.parse(line)); }
  if (Array.isArray(parsed)) return parsed;
  if (object(parsed)) {
    for (const key of ['rows','items','questions','data']) {
      if (Array.isArray(parsed[key])) return parsed[key];
    }
    return [parsed];
  }
  throw Error('Expected an array, supported JSON wrapper, or NDJSON');
}

function flatten(row,index) {
  if (!object(row)) throw Error('Invalid question row '+(index+1));
  const v=object(row.version)?row.version:row;
  const source=object(v.sourceMeta)?v.sourceMeta:{};
  const fields={text:v.text,passage:v.passage??source.passage,explanation:v.explanation,hint:v.hint,solvingStrategy:v.solvingStrategy};
  for (const [key,value] of Object.entries(fields)) {
    if(value!=null&&typeof value!=='string')throw Error('Invalid '+key+' at row '+(index+1));
    if(typeof value==='string'&&value.length>20000)throw Error('Field too large at row '+(index+1)+'; split the source for review');
  }
  const options=v.options??row.options??[];
  if(!Array.isArray(options)||options.length>12||options.some(o=>!(typeof o==='string'||(object(o)&&typeof o.text==='string'))))throw Error('Invalid options at row '+(index+1));
  if(options.some(o=>(typeof o==='string'?o:o.text).length>20000))throw Error('Option too large at row '+(index+1));
  if(!Object.values(fields).some(value=>typeof value==='string'&&value.trim())&&!options.some(o=>(typeof o==='string'?o:o.text).trim()))throw Error('No recognized text fields at row '+(index+1));
  return {code:row.code??row.questionCode,id:row.id,...fields,options,
    pathCode:row.pathCode??v.pathCode,pathName:row.pathName??v.pathName,path:row.path??v.path,
    learnerPresentation:row.learnerPresentation??source.learnerPresentation};
}

try {
  if(!file||flags.some(flag=>!['--rtl','--json'].includes(flag)))throw Error('Usage: node --experimental-strip-types scripts/audit-rtl-math.mjs <rows.json|rows.ndjson> [--rtl] [--json]');
  if(statSync(file).size>maxBytes)throw Error('Export exceeds 32 MiB; split it into smaller batches');
  const rows=parseRows(readFileSync(file,'utf8')).map(flatten);
  if(!rows.length||rows.length>20000)throw Error('Expected 1–20000 recognized rows; split larger exports');
  const assumeRtl=flags.includes('--rtl');
  const findings=auditRowsForRtlMathFallbacks(rows,{assumeRtl});
  const plainNotationCandidates=auditRowsForPlainRtlNotation(rows);
  const rtlRowsScanned=rows.filter(row=>rowUsesRtlMath(row,assumeRtl)).length;
  const report={rowsScanned:rows.length,rtlRowsScanned,otherRowsNotCheckedForRtl:rows.length-rtlRowsScanned,findings,plainNotationCandidates};
  if(flags.includes('--json'))process.stdout.write(JSON.stringify(report,null,2)+'\n');
  else {
    process.stdout.write(`Scanned ${rows.length} rows; ${rtlRowsScanned} checked in RTL mode.\n${formatRtlMathAudit(findings)}\n`);
    process.stdout.write(`Plain coordinate/ratio candidates (not proven errors): ${plainNotationCandidates.length}\n`);
    for(const item of plainNotationCandidates)process.stdout.write(`${item.row}: ${item.field} ${item.expression}\n`);
  }
  process.exitCode=findings.length||plainNotationCandidates.length?1:0;
} catch(error) {
  console.error(error instanceof Error?error.message:String(error));
  process.exitCode=2;
}
