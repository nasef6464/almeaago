import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

// Regression guards from the 2026-12-15 frontend audit (base dc972965):
// broken internal links, fabricated roster/numbers shown to users, raw
// English placeholders, and SPA navigation keeping the old scroll offset.

const srcRoot = fileURLToPath(new URL('..', import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [path] : [];
  });
}

function routeMatches(route: string, target: string): boolean {
  if (route === '*') return false;
  const routeParts = route.split('/').filter(Boolean);
  const targetParts = target.split('/').filter(Boolean);
  if (routeParts.length !== targetParts.length) return false;
  return routeParts.every((part, index) => part.startsWith(':') || part === targetParts[index]);
}

test('every literal internal link target matches a declared route', () => {
  const app = readFileSync(join(srcRoot, 'app/App.tsx'), 'utf8');
  const routes = [...app.matchAll(/<Route path="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(routes.length > 50, 'route table should be parsed');

  const broken: string[] = [];
  for (const file of sourceFiles(srcRoot)) {
    const source = readFileSync(file, 'utf8');
    const targets = [
      ...source.matchAll(/(?:to|href)="(\/[^"]*)"/g),
      ...source.matchAll(/(?:to|href)=\{"(\/[^"]*)"\}/g),
      ...source.matchAll(/(?:to|href)=\{`(\/[^`$]*)`\}/g),
      ...source.matchAll(/navigate\(\s*['"](\/[^'"]*)['"]\s*\)/g),
    ].map((match) => match[1]);
    for (const raw of targets) {
      const target = raw.split(/[?#]/)[0].replace(/\/$/, '') || '/';
      if (target.startsWith('/api/') || /\.(png|jpg|jpeg|svg|ico|pdf|json|xml|txt|webp)$/.test(target)) continue;
      if (!routes.some((route) => routeMatches(route, target))) {
        broken.push(`${target} in ${file.slice(srcRoot.length)}`);
      }
    }
  }
  assert.deepEqual(broken, []);
});

test('teacher roster preview renders real assigned students, not fabricated ones', () => {
  const source = readFileSync(
    join(srcRoot, 'features/organizations/pages/TeacherWorkspacePage.tsx'),
    'utf8',
  );
  assert.doesNotMatch(source, /فيصل بن سعد|سارة خالد المنصور|محمد الدوسري|ريان الغامدي/);
  assert.doesNotMatch(source, /lastScore: '(94|88|52|76)%'/);
  assert.match(source, /teacherStudents\.map/);
});

test('course test cards do not invent question counts or durations', () => {
  const source = readFileSync(
    join(srcRoot, 'features/learning/components/CourseOverview.tsx'),
    'utf8',
  );
  assert.doesNotMatch(source, /questionsCount \|\| 20/);
  assert.doesNotMatch(source, /durationMinutes \|\| 30/);
});

test('public auth pages and admin panels show no raw English labels', () => {
  const reset = readFileSync(join(srcRoot, 'features/auth/pages/ResetPasswordPage.tsx'), 'utf8');
  const verify = readFileSync(join(srcRoot, 'features/auth/pages/VerifyEmailPage.tsx'), 'utf8');
  assert.doesNotMatch(reset, /placeholder="reset token"/);
  assert.doesNotMatch(verify, /placeholder="verification token"/);
  for (const panel of [
    'features/content/components/CourseCreatePanel.tsx',
    'features/content/components/FoundationEditorPanel.tsx',
    'features/content/components/LibraryEditorPanel.tsx',
  ]) {
    const source = readFileSync(join(srcRoot, panel), 'utf8');
    assert.doesNotMatch(source, />\s*(Course Builder|Foundation Manager|Library Manager)\s*</, panel);
  }
});

test('route changes reset scroll position unless a hash target is present', () => {
  const app = readFileSync(join(srcRoot, 'app/App.tsx'), 'utf8');
  assert.match(app, /window\.scrollTo\(0, 0\)/);
  assert.match(app, /location\.hash/);
});
