import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// The director section lists interventions and moves students, but creating,
// measuring and completing one lives only on the standalone page. A director
// with SCHOOL_INTERVENTIONS_MANAGE must reach that page from the section
// itself, not by typing the URL; a view-only director must not see the link.
const section = readFileSync(new URL('./DirectorInterventionsSection.tsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('../../../app/App.tsx', import.meta.url), 'utf8');

test('director interventions section links managers to the standalone page', () => {
  // The link must carry the selected school: a multi-school director landing
  // on the standalone page's default school could create in the wrong one.
  assert.match(
    section,
    /canManage \? \(\s*<Link\s+to=\{`\/school-director-dashboard\/interventions\?schoolId=\$\{encodeURIComponent\(schoolId\)\}`\}/,
  );
  assert.match(app, /path="\/school-director-dashboard\/interventions"/);
});
