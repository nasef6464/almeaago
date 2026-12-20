// Reference prototype only. No network, persistence or authorization.
export function validatePackage(pkg, snapshot) {
  const issues = [];
  const add = (index, field, code) => issues.push({index, field, code});
  const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const validText = (x, max) => typeof x === 'string' && x.trim().length > 0 && new TextEncoder().encode(x).length <= max;
  const keys = (x, allowed) => Object.keys(x).every(k => allowed.includes(k));
  if (!record(pkg) || pkg.schemaVersion !== 1 || !keys(pkg, ['schemaVersion','taxonomySnapshot','items'])) {
    add(-1,'package','invalid_package'); return issues;
  }
  if (!record(snapshot) || !validText(snapshot.id,128) || !(snapshot.skillCodes instanceof Set) || pkg.taxonomySnapshot !== snapshot.id) add(-1,'taxonomySnapshot','snapshot_mismatch');
  if (!Array.isArray(pkg.items) || pkg.items.length < 1 || pkg.items.length > 1000) {
    add(-1,'items','invalid_count'); return issues;
  }
  const clients = new Set(), sources = new Set();
  pkg.items.forEach((q,i) => {
    if (!record(q) || !keys(q,['clientKey','skillCode','text','options','correctOptionIndex','explanation','presentation','source'])) { add(i,'item','invalid_item'); return; }
    for (const [field,max] of [['clientKey',128],['skillCode',128],['text',20000],['explanation',30000]]) {
      if (!validText(q[field],max)) add(i,field,'invalid_text');
    }
    if (validText(q.clientKey,128)) {
      const key = q.clientKey.trim();
      if (clients.has(key)) add(i,'clientKey','duplicate'); clients.add(key);
    }
    if (!(snapshot?.skillCodes instanceof Set) || !snapshot.skillCodes.has(q.skillCode)) add(i,'skillCode','unknown_skill');
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 12 || q.options.some(x => !validText(x,20000))) add(i,'options','invalid_options');
    if (!Number.isInteger(q.correctOptionIndex) || q.correctOptionIndex < 0 || !Array.isArray(q.options) || q.correctOptionIndex >= q.options.length) add(i,'correctOptionIndex','invalid_index');
    if (q.presentation !== undefined && (!record(q.presentation) || !keys(q.presentation,['optionLabelStyle','mathDirection']) || ('optionLabelStyle' in q.presentation && !['arabic','latin'].includes(q.presentation.optionLabelStyle)) || ('mathDirection' in q.presentation && !['rtl','ltr'].includes(q.presentation.mathDirection)))) add(i,'presentation','invalid_presentation');
    if (!record(q.source) || !keys(q.source,['documentCode','sourceItemId','printedPageNumber','printedQuestionNumber']) || !validText(q.source.documentCode,128) || !validText(q.source.sourceItemId,256)) add(i,'source','invalid_source');
    else {
      const key = q.source.sourceItemId.trim();
      if (sources.has(key)) add(i,'source.sourceItemId','duplicate'); sources.add(key);
      for (const field of ['printedPageNumber','printedQuestionNumber']) if (field in q.source && (!Number.isSafeInteger(q.source[field]) || q.source[field] < 1)) add(i,'source.'+field,'invalid_coordinate');
    }
  });
  return issues;
}
export function splitBatches(items) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 1000) throw new RangeError('Expected 1–1000 items');
  const batches = [];
  for (let i=0;i<items.length;i+=100) batches.push(items.slice(i,i+100));
  return batches;
}
