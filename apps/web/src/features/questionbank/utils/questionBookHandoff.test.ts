import assert from 'node:assert/strict';
import test from 'node:test';
import { bookCandidatesForPage, type BookImportHandoff } from './questionBookHandoff.ts';
import type { CandidateQuestionRegion } from './smartQuestionFactory.ts';

const candidate: CandidateQuestionRegion = {
  id: 'candidate', rect: { x: 10, y: 20, w: 50, h: 60 }, source: 'pdf_text_layout', confidence: 0.8,
};
const book: BookImportHandoff = {
  file: new File(['synthetic'], 'book.pdf', { type: 'application/pdf' }),
  sha256: 'a'.repeat(64), pageCount: 2, selectedPage: 2,
  pages: [
    { page: 1, width: 100, height: 100, count: 0, candidates: [] },
    { page: 2, width: 100, height: 100, count: 1, candidates: [candidate] },
  ],
};

test('book candidates retain source and page identity, with bounded pixel projection', () => {
  assert.deepEqual(bookCandidatesForPage(book, book.sha256, 2, 2, { w: 151, h: 201 }), [
    { ...candidate, rect: { x: 15, y: 40, w: 76, h: 121 } },
  ]);
  assert.deepEqual(bookCandidatesForPage(book, 'b'.repeat(64), 2, 2, { w: 200, h: 200 }), []);
  assert.deepEqual(bookCandidatesForPage(book, book.sha256, 3, 2, { w: 200, h: 200 }), []);
  assert.deepEqual(bookCandidatesForPage(book, book.sha256, 2, 1, { w: 200, h: 200 }), []);
  assert.deepEqual(bookCandidatesForPage(book, book.sha256, 2, 3, { w: 200, h: 200 }), []);
});
