// CSRF coverage guard (read-only).
//
// Every unsafe-method chi route under internal/ must either verify CSRF in
// its handler chain (transitively, same package) or appear in EXEMPT below
// with a reason. The global middleware in internal/platform/httpguard is the
// backstop for cookie sessions; this guard keeps the handler-level checks
// from silently regressing and keeps the exemption list here and in
// httpguard/csrf.go identical. A new write route with neither fails CI.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Handler-level exemptions: flows that run before or outside a session.
// `file` + `method` + `path` identify the route as registered in its router;
// `middlewarePath` is the full mounted path exempted in httpguard/csrf.go.
export const EXEMPT = Object.freeze([
  { file: 'internal/identity/transport/http/handler.go', method: 'POST', path: '/register', middlewarePath: '/api/v1/auth/register', reason: 'credential entry; stale cookie must not lock out sign-up' },
  { file: 'internal/identity/transport/http/handler.go', method: 'POST', path: '/login', middlewarePath: '/api/v1/auth/login', reason: 'credential entry' },
  { file: 'internal/identity/transport/http/handler.go', method: 'POST', path: '/login/national-id', middlewarePath: '/api/v1/auth/login/national-id', reason: 'credential entry' },
  { file: 'internal/identity/transport/http/handler.go', method: 'POST', path: '/login/phone-password', middlewarePath: '/api/v1/auth/login/phone-password', reason: 'credential entry' },
  { file: 'internal/identity/transport/http/handler.go', method: 'POST', path: '/whatsapp/start', middlewarePath: '/api/v1/auth/whatsapp/start', reason: 'OTP entry, no session yet' },
  { file: 'internal/identity/transport/http/handler.go', method: 'POST', path: '/whatsapp/verify', middlewarePath: '/api/v1/auth/whatsapp/verify', reason: 'OTP entry, creates the session' },
  { file: 'internal/identity/transport/http/handler.go', method: 'POST', path: '/forgot-password', middlewarePath: '/api/v1/auth/forgot-password', reason: 'public recovery request, uniform response' },
  { file: 'internal/identity/transport/http/handler.go', method: 'POST', path: '/reset-password', middlewarePath: '/api/v1/auth/reset-password', reason: 'one-time token is the authority' },
  { file: 'internal/identity/transport/http/handler.go', method: 'POST', path: '/email/verify', middlewarePath: '/api/v1/auth/email/verify', reason: 'one-time token is the authority' },
  { file: 'internal/identity/transport/http/handler.go', method: 'POST', path: '/dev-login', middlewarePath: '/api/v1/auth/dev-login', reason: 'development-only labelled provider substitute, seeded demo accounts, config refuses production/staging' },
  { file: 'internal/media/provider/local/client.go', method: 'PUT', path: '/signed/*', middlewarePrefix: '/api/v1/dev-media/', manual: true, reason: 'development-only local media, signed expiring capability is authority' },
  { file: 'internal/organizations/transport/http/handler.go', method: 'POST', path: '/inquiries', middlewarePath: '/api/v1/schools/inquiries', reason: 'public school inquiry form, no session authority used' },
  { file: 'internal/commerce/transport/http/handler.go', method: 'POST', path: '/webhooks/tap', middlewarePrefix: '/api/v1/commerce/webhooks/', reason: 'provider-signed webhook' },
  { file: 'internal/commerce/transport/http/handler.go', method: 'POST', path: '/webhooks/{provider}', middlewarePrefix: '/api/v1/commerce/webhooks/', reason: 'provider-signed webhook' },
  { file: 'internal/assessment/transport/http/session_handler.go', method: 'POST', path: '/{code}/start', middlewarePath: '/api/v1/public-assessments/{code}/start', reason: 'public session code is the authority, no cookie session used; exact route only, not the prefix' },
  { file: 'internal/assessment/transport/http/session_handler.go', method: 'POST', path: '/{code}/submit', middlewarePath: '/api/v1/public-assessments/{code}/submit', reason: 'public session code is the authority, no cookie session used; exact route only, not the prefix' },
]);

const ROUTE_RE = /\b(?:r|router)(?:\.With\((?:[^()]|\([^()]*\))*\))?\.(Post|Put|Patch|Delete)\("([^"]+)",\s*(?:[\w.]+\.wrap\()?([\w.]+)/g;

export function parseRoutes(source, file) {
  const routes = [];
  for (const match of source.matchAll(ROUTE_RE)) {
    routes.push({ file, method: match[1].toUpperCase(), path: match[2], handler: match[3].split('.').pop() });
  }
  return routes;
}

// Map function name -> concatenated bodies (same name on several receivers
// in one package is unioned; over-approximating only towards "covered" is
// avoided by requiring VerifyCSRF in the union of the exact handler name's
// call graph, and the middleware backstop covers any residual gap).
export function functionBodies(source) {
  const bodies = new Map();
  const declRe = /func\s+(?:\([^)]*\)\s*)?(\w+)\s*\(/g;
  for (const match of source.matchAll(declRe)) {
    const open = source.indexOf('{', match.index);
    if (open < 0) continue;
    let depth = 0;
    let end = open;
    for (; end < source.length; end++) {
      if (source[end] === '{') depth++;
      else if (source[end] === '}') {
        depth--;
        if (depth === 0) break;
      }
    }
    const name = match[1];
    bodies.set(name, `${bodies.get(name) ?? ''}\n${source.slice(open, end + 1)}`);
  }
  return bodies;
}

export function handlerVerifiesCSRF(handler, bodies, depth = 0, seen = new Set()) {
  if (depth > 4 || seen.has(handler)) return false;
  seen.add(handler);
  const body = bodies.get(handler);
  if (!body) return false;
  if (body.includes('VerifyCSRF')) return true;
  for (const call of body.matchAll(/\b(?:h|handler)\.(\w+)\(|}\)\.(\w+)\(/g)) {
    if (handlerVerifiesCSRF(call[1] ?? call[2], bodies, depth + 1, seen)) return true;
  }
  return false;
}

function goFiles(root, dir) {
  const out = [];
  for (const entry of readdirSync(join(root, dir))) {
    const rel = join(dir, entry);
    if (statSync(join(root, rel)).isDirectory()) out.push(...goFiles(root, rel));
    else if (entry.endsWith('.go') && !entry.endsWith('_test.go')) out.push(rel);
  }
  return out;
}

export function checkCoverage(root) {
  const files = goFiles(root, 'internal');
  const routes = [];
  const bodiesByDir = new Map();
  for (const file of files) {
    const source = readFileSync(join(root, file), 'utf8');
    routes.push(...parseRoutes(source, file));
    const dir = dirname(file);
    if (!bodiesByDir.has(dir)) bodiesByDir.set(dir, new Map());
    const merged = bodiesByDir.get(dir);
    for (const [name, body] of functionBodies(source)) {
      merged.set(name, `${merged.get(name) ?? ''}\n${body}`);
    }
  }

  // Routes that delegate wholesale to another handler which verifies CSRF.
  const DELEGATED = [
    {
      file: 'internal/platform/httpserver/server.go', method: 'PUT',
      path: '/api/v1/schools/{schoolId}/contract',
      delegateFile: 'internal/organizations/transport/http/school_contract_handler.go',
      delegateHandler: 'upsert',
    },
  ];

  const exemptKey = ({ file, method, path }) => `${file} ${method} ${path}`;
  const exempt = new Map(EXEMPT.map((entry) => [exemptKey(entry), entry]));
  const uncovered = [];
  let covered = 0;
  let exempted = 0;
  for (const route of routes) {
    if (exempt.has(exemptKey(route))) {
      exempted++;
      continue;
    }
    const delegated = DELEGATED.find((entry) => exemptKey(entry) === exemptKey(route));
    if (delegated && handlerVerifiesCSRF(delegated.delegateHandler, bodiesByDir.get(dirname(delegated.delegateFile)) ?? new Map())) {
      covered++;
      continue;
    }
    if (handlerVerifiesCSRF(route.handler, bodiesByDir.get(dirname(route.file)) ?? new Map())) {
      covered++;
    } else {
      uncovered.push(route);
    }
  }
  // Every exemption must still match a real route (no stale exemptions).
  const routeKeys = new Set(routes.map(exemptKey));
  const staleExemptions = EXEMPT.filter((entry) => !entry.manual && !routeKeys.has(exemptKey(entry)));

  // Middleware exemption drift: every middlewarePath/Prefix declared here
  // must appear in httpguard/csrf.go, and vice versa.
  const csrfSource = readFileSync(join(root, 'internal/platform/httpguard/csrf.go'), 'utf8');
  const declared = new Set(
    EXEMPT.map((entry) => entry.middlewarePath ?? entry.middlewarePrefix).filter(Boolean),
  );
  const inMiddleware = new Set(
    [...csrfSource.matchAll(/"(\/api\/[^"]+)"/g)].map((match) => match[1]),
  );
  const drift = [
    ...[...declared].filter((path) => !inMiddleware.has(path)).map((path) => `exempt here but not in middleware: ${path}`),
    ...[...inMiddleware].filter((path) => !declared.has(path)).map((path) => `exempt in middleware but not justified here: ${path}`),
  ];

  // Write routes not registered through chi: each must still verify CSRF in
  // its own source. Read-only Handle mounts (evidence, public mock exams)
  // reject non-GET in their handlers and need no entry.
  const manualRoutes = [
    { file: 'internal/learning/navigation/http.go', method: 'PATCH', path: '/api/v1/learning/navigation-preferences', marker: 'http.MethodPatch' },
  ];
  for (const manual of manualRoutes) {
    const source = readFileSync(join(root, manual.file), 'utf8');
    if (source.includes(manual.marker) && source.includes('VerifyCSRF')) {
      covered++;
    } else {
      uncovered.push({ ...manual, handler: 'manual' });
    }
  }

  return {
    ok: uncovered.length === 0 && staleExemptions.length === 0 && drift.length === 0,
    total: routes.length + manualRoutes.length,
    covered,
    exempted,
    uncovered,
    staleExemptions,
    drift,
  };
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
  const result = checkCoverage(root);
  console.log(
    `csrf-coverage: ${result.total} write routes, ${result.covered} handler-verified, ${result.exempted} exempt with reason`,
  );
  for (const route of result.uncovered) {
    console.error(`UNCOVERED: ${route.method} ${route.path} (${route.handler}) in ${relative(root, join(root, route.file))}`);
  }
  for (const entry of result.staleExemptions) {
    console.error(`STALE EXEMPTION: ${entry.method} ${entry.path} in ${entry.file}`);
  }
  for (const problem of result.drift) console.error(`DRIFT: ${problem}`);
  if (!result.ok) process.exit(1);
  console.log('csrf-coverage: complete');
}
