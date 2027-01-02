import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  createModalStack,
  isFocusableCandidate,
  nextFocusIndex,
} from './components/modalFocus.ts';

const require = createRequire(new URL('../../package.json', import.meta.url));
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

// Transpile a .tsx component (and its shared-component imports) in-process,
// the same technique RouteErrorBoundary.test.ts uses, so the rendered
// contract can be asserted without a browser or a DOM library.
function loadComponent(relativePath: string): Record<string, unknown> {
  const sourcePath = fileURLToPath(new URL(relativePath, import.meta.url));
  const transpiled = ts.transpileModule(readFileSync(sourcePath, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const localRequire = (id: string) => {
    if (id === './modalFocus') return loadComponent('./components/modalFocus.ts');
    if (id === './ModalDialog') return loadComponent('./components/ModalDialog.tsx');
    return require(id);
  };
  const mod = { exports: {} as Record<string, unknown> };
  new Function('require', 'module', 'exports', transpiled)(localRequire, mod, mod.exports);
  return mod.exports;
}

test('focus trap wraps Tab and Shift+Tab at both ends', () => {
  assert.equal(nextFocusIndex(0, 3, false), 1);
  assert.equal(nextFocusIndex(2, 3, false), 0);
  assert.equal(nextFocusIndex(0, 3, true), 2);
  assert.equal(nextFocusIndex(2, 3, true), 1);
});

test('focus trap re-enters when focus is outside and stays put when empty', () => {
  assert.equal(nextFocusIndex(-1, 3, false), 0);
  assert.equal(nextFocusIndex(-1, 3, true), 2);
  assert.equal(nextFocusIndex(9, 3, false), 0);
  assert.equal(nextFocusIndex(0, 0, false), -1);
  assert.equal(nextFocusIndex(-1, 0, true), -1);
});

test('focusable candidates exclude disabled, aria-hidden and tabindex=-1', () => {
  const fake = (tabIndex: number, attrs: Record<string, string> = {}) => ({
    tabIndex,
    hasAttribute: (name: string) => name in attrs,
    getAttribute: (name: string) => attrs[name] ?? null,
  });
  assert.equal(isFocusableCandidate(fake(0)), true);
  assert.equal(isFocusableCandidate(fake(-1)), false);
  assert.equal(isFocusableCandidate(fake(0, { disabled: '' })), false);
  assert.equal(isFocusableCandidate(fake(0, { 'aria-hidden': 'true' })), false);
});

test('only the topmost nested dialog answers Escape/Tab', () => {
  const stack = createModalStack();
  const outer = Symbol('outer');
  const inner = Symbol('inner');
  stack.push(outer);
  stack.push(inner);
  stack.push(inner);
  assert.equal(stack.size, 2);
  assert.equal(stack.isTop(inner), true);
  assert.equal(stack.isTop(outer), false);
  stack.remove(inner);
  assert.equal(stack.isTop(outer), true);
  stack.remove(outer);
  assert.equal(stack.isTop(outer), false);
});

test('ModalDialog renders an RTL aria-modal dialog labelled by its title', () => {
  const { ModalDialog } = loadComponent('./components/ModalDialog.tsx') as {
    ModalDialog: React.ComponentType<Record<string, unknown>>;
  };
  const html = renderToStaticMarkup(
    React.createElement(
      ModalDialog,
      { open: true, onClose: () => {}, title: 'عنوان النافذة', description: 'وصف النافذة' },
      React.createElement('button', { type: 'button' }, 'زر'),
    ),
  );
  assert.match(html, /dir="rtl"/);
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /aria-labelledby="modal-title-/);
  assert.match(html, /aria-describedby="modal-description-/);
  assert.match(html, /عنوان النافذة/);
  const closed = renderToStaticMarkup(
    React.createElement(ModalDialog, { open: false, onClose: () => {}, title: 'مغلقة' }),
  );
  assert.equal(closed, '');
});

test('ConfirmDialog is an alertdialog whose safe cancel takes initial focus', () => {
  const { ConfirmDialog } = loadComponent('./components/ConfirmDialog.tsx') as {
    ConfirmDialog: React.ComponentType<Record<string, unknown>>;
  };
  const html = renderToStaticMarkup(
    React.createElement(ConfirmDialog, {
      open: true,
      title: 'تأكيد حذف الاختبار',
      description: 'هل أنت متأكد؟',
      confirmLabel: 'حذف نهائي',
      onConfirm: () => {},
      onCancel: () => {},
    }),
  );
  assert.match(html, /role="alertdialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /data-testid="confirm-dialog-confirm"/);
  assert.match(html, /حذف نهائي/);
  const cancel = html.match(/<button[^>]*data-testid="confirm-dialog-cancel"[^>]*>/);
  assert.ok(cancel, 'cancel button rendered');
  assert.match(cancel[0], /data-modal-autofocus/);
  assert.match(html, /إلغاء/);
});

test('ModalDialog source keeps Escape, trap and focus-restore wiring', () => {
  const source = readFileSync(new URL('./components/ModalDialog.tsx', import.meta.url), 'utf8');
  assert.match(source, /event\.key === 'Escape'/);
  assert.match(source, /openDialogs\.isTop\(dialogId\)/);
  assert.match(source, /nextFocusIndex\(/);
  assert.match(source, /previouslyFocused\?\.isConnected\) previouslyFocused\.focus\(\)/);
  assert.match(source, /document\.body\.style\.overflow = 'hidden'/);
});

test('InputDialog renders a labelled autofocus field with its default value', () => {
  const { InputDialog } = loadComponent('./components/InputDialog.tsx') as {
    InputDialog: React.ComponentType<Record<string, unknown>>;
  };
  const html = renderToStaticMarkup(
    React.createElement(InputDialog, {
      open: true,
      title: 'مرجع الدليل',
      label: 'أدخل مرجع/دليل الاعتماد الإداري (6 أحرف على الأقل):',
      defaultValue: 'manual-review',
      confirmLabel: 'متابعة',
      onConfirm: () => {},
      onCancel: () => {},
    }),
  );
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /data-testid="input-dialog-field"/);
  assert.match(html, /value="manual-review"/);
  assert.match(html, /أدخل مرجع\/دليل الاعتماد الإداري/);
  const field = html.match(/<input[^>]*data-testid="input-dialog-field"[^>]*>/);
  assert.ok(field, 'input field rendered');
  assert.match(field[0], /data-modal-autofocus/);
  assert.match(html, /data-testid="input-dialog-confirm"/);
  assert.match(html, /data-testid="input-dialog-cancel"/);
  assert.match(html, /إلغاء/);
  // Cancel resolves null (like window.prompt), never hangs the caller.
  const source = readFileSync(new URL('./components/InputDialog.tsx', import.meta.url), 'utf8');
  assert.match(source, /resolve\(null\)/);
  assert.match(source, /pendingRef\.current\?\.resolve\(null\)/);
});
