import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import './header-reference.mjs';
const output=new URL('../../apps/web/tests/reference/generated/',import.meta.url);mkdirSync(output,{recursive:true});
let source=readFileSync(new URL('../../docs/migration/baselines/legacy-HomepageManager.tsx.txt',import.meta.url),'utf8').replace(/\r\n/g,'\n');
source=source.replace("from '../../services/api'","from '../homepage-api-adapter'").replace("from '../../contexts/AuthContext'","from '../auth-adapter'").replace("from '../../store/useStore'","from '../homepage-store-adapter'").replace("from '../../types'","from '../../../src/features/presentation/homepage-types'").replace("from '../../utils/sanitizeMojibakeArabic'","from '../../../src/features/presentation/homepageSanitizer'").replace("from './components/StudentExperienceSettings'","from '../../../src/features/presentation/StudentExperienceSettings'").replace("from '../../utils/defaultAvatar'","from '../../../src/features/presentation/defaultAvatar'").replace("NonNullable<HomepageSettings['navigation']>['items'][number]","NonNullable<NonNullable<HomepageSettings['navigation']>['items']>[number]");
writeFileSync(new URL('HomepageManager.tsx', output), source);
const target = readFileSync(new URL('../../apps/web/src/features/presentation/HomepageManager.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const sectionFiles = {
  brand: 'HomepageBrandSection.tsx',
  hero: 'HomepageHeroSection.tsx',
  stats: 'HomepageStatsSection.tsx',
  testimonials: 'HomepageTestimonialsSection.tsx',
  content: 'HomepageFeaturedContentSection.tsx',
};
const sectionComponents = {
  brand: 'HomepageBrandSection',
  hero: 'HomepageHeroSection',
  stats: 'HomepageStatsSection',
  testimonials: 'HomepageTestimonialsSection',
  content: 'HomepageFeaturedContentSection',
};

function sectionEnd(code, start) {
  let depth = 0;
  let pos = start;
  for (;;) {
    const open = code.indexOf('<section', pos);
    const close = code.indexOf('</section>', pos);
    if (close < 0) return -1;
    if (open >= 0 && open < close) { depth += 1; pos = open + 8; continue; }
    depth -= 1; pos = close + 10;
    if (depth === 0) return pos;
  }
}

// Keep the strict section boundaries of every extracted editor section: the
// moved files must exist with their expected id/export and the Manager must
// still mount the exact component. No check is skipped or relaxed.
for (const [id, file] of Object.entries(sectionFiles)) {
  const moved = readFileSync(new URL(`../../apps/web/src/features/presentation/${file}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const start = moved.indexOf(`<section id="${id}-section"`);
  if (start < 0 || sectionEnd(moved, start) < 0) throw Error(`moved editor section boundaries changed: ${file}`);
  if (!new RegExp(`export (function|const) ${sectionComponents[id]}\\b`).test(moved)) throw Error(`moved editor section export changed: ${file}`);
  if (!target.includes(`<${sectionComponents[id]}`)) throw Error(`HomepageManager no longer mounts ${sectionComponents[id]}`);
}

const sourceRootStart = source.indexOf('    return (\n        <div className="space-y-6 animate-fade-in">');
const sourceRootEnd = source.indexOf('\n};\n\nconst HeroLivePreview', sourceRootStart);
if (sourceRootStart < 0 || sourceRootEnd < 0) throw Error('original editor root boundaries changed');

const targetAnchor = target.indexOf('<div className="space-y-6 animate-fade-in">');
const targetReturn = targetAnchor < 0 ? -1 : target.lastIndexOf('return (', targetAnchor);
const targetRootStart = targetReturn < 0 ? -1 : target.lastIndexOf('\n', targetReturn) + 1;
const targetRootEnd = targetRootStart < 0 ? -1 : target.indexOf('\n};\n\nconst HeroLivePreview', targetRootStart);
if (targetRootStart < 0 || targetRootEnd < 0) throw Error('refactored editor root boundaries changed');

for (const id of Object.keys(sectionFiles)) {
  const sectionStart = source.indexOf(`<section id="${id}-section"`);
  const sectionStop = sectionEnd(source, sectionStart);
  if (sectionStart < 0 || sectionStop < 0) throw Error('original editor section boundaries changed');
  const sourceIsolated = source.slice(0, sourceRootStart) + '    return (' + source.slice(sectionStart, sectionStop) + ');' + source.slice(sourceRootEnd);
  writeFileSync(new URL(`Homepage-source-${id}.tsx`, output), sourceIsolated);

  const component = sectionComponents[id];
  const elementStart = target.indexOf(`<${component}`);
  const elementEnd = target.indexOf('/>', elementStart) + 2;
  if (elementStart < 0 || elementEnd < 2) throw Error(`editor section mount changed: ${component}`);
  const targetIsolated = target.slice(0, targetRootStart) + '  return (' + target.slice(elementStart, elementEnd) + ');' + target.slice(targetRootEnd);
  writeFileSync(
    new URL(`Homepage-go-${id}.tsx`, output),
    targetIsolated.replaceAll("from './", "from '../../../src/features/presentation/").replace("from '../auth/state/AuthProvider'", "from '../../../src/features/auth/state/AuthProvider'"),
  );
}
