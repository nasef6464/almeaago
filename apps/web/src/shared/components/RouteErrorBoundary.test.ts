import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../../package.json', import.meta.url));
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

interface BoundaryInstance {
  state: { hasError: boolean; error: Error | null };
  props: Record<string, unknown>;
  setState: (next: { hasError: boolean; error: Error | null }) => void;
  componentDidCatch: (error: Error, info: { componentStack: string }) => void;
  componentDidUpdate: (prevProps: Record<string, unknown>) => void;
  handleRetry: () => void;
  render: () => unknown;
}

interface BoundaryModule {
  RouteErrorBoundary: {
    new (props: Record<string, unknown>): BoundaryInstance;
    getDerivedStateFromError: (error: Error) => { hasError: boolean; error: Error };
  };
  areResetKeysEqual: (prev?: readonly unknown[], next?: readonly unknown[]) => boolean;
}

function loadRouteErrorBoundary(): BoundaryModule {
  const sourcePath = fileURLToPath(new URL('./RouteErrorBoundary.tsx', import.meta.url));
  const transpiled = ts.transpileModule(readFileSync(sourcePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const mod = { exports: {} as BoundaryModule };
  new Function('require', 'module', 'exports', transpiled)(require, mod, mod.exports);
  return mod.exports;
}

test('RouteErrorBoundary renders children when healthy and RTL Arabic fallback on error', () => {
  const { RouteErrorBoundary } = loadRouteErrorBoundary();
  const child = React.createElement('p', null, 'محتوى سليم');

  const boundary = new RouteErrorBoundary({
    children: child,
    title: 'تعذر تحميل السبورة',
    compact: true,
  });
  assert.equal(boundary.render(), child);

  const error = new Error('chunk failed');
  const nextState = RouteErrorBoundary.getDerivedStateFromError(error);
  assert.equal(nextState.hasError, true);
  assert.equal(nextState.error, error);

  boundary.state = nextState;
  const html = renderToStaticMarkup(boundary.render());
  assert.match(html, /dir="rtl"/);
  assert.match(html, /role="alert"/);
  assert.match(html, /تعذر تحميل السبورة/);
  assert.match(html, /إعادة المحاولة/);
  assert.match(html, /العودة للرئيسية/);
});

test('RouteErrorBoundary handleRetry resets error state and calls onReset', () => {
  const { RouteErrorBoundary } = loadRouteErrorBoundary();
  let resetCalled = 0;
  let caught: Error | null = null;
  const stateUpdates: Array<{ hasError: boolean; error: Error | null }> = [];

  const boundary = new RouteErrorBoundary({
    children: 'ok',
    onReset: () => { resetCalled += 1; },
    onError: (err: Error) => { caught = err; },
  });
  boundary.setState = (next) => {
    stateUpdates.push(next);
    boundary.state = next;
  };

  const boom = new Error('render boom');
  boundary.state = RouteErrorBoundary.getDerivedStateFromError(boom);
  boundary.componentDidCatch(boom, { componentStack: 'at Widget' });
  assert.equal(caught, boom);

  boundary.handleRetry();
  assert.equal(resetCalled, 1);
  assert.deepEqual(stateUpdates, [{ hasError: false, error: null }]);
  assert.equal(boundary.state.hasError, false);
});

test('RouteErrorBoundary resets automatically only when resetKeys change', () => {
  const { RouteErrorBoundary, areResetKeysEqual } = loadRouteErrorBoundary();
  assert.equal(areResetKeysEqual(['a', 1], ['a', 1]), true);
  assert.equal(areResetKeysEqual(['a', 1], ['a', 2]), false);
  assert.equal(areResetKeysEqual(['a'], ['a', 'b']), false);

  const updates: Array<{ hasError: boolean; error: Error | null }> = [];
  const boundary = new RouteErrorBoundary({
    children: 'ok',
    resetKeys: ['session-1'],
  });
  boundary.state = RouteErrorBoundary.getDerivedStateFromError(new Error('fail'));
  boundary.setState = (next) => {
    updates.push(next);
    boundary.state = next;
  };

  boundary.componentDidUpdate({ children: 'ok', resetKeys: ['session-1'] });
  assert.equal(updates.length, 0);

  boundary.componentDidUpdate({ children: 'ok', resetKeys: ['session-2'] });
  assert.deepEqual(updates, [{ hasError: false, error: null }]);
});
