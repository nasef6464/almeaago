import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const attemptCard = readFileSync(new URL('./AttemptQuestionCard.tsx', import.meta.url), 'utf8');
const reviewCard = readFileSync(new URL('../results/ReviewQuestionCard.tsx', import.meta.url), 'utf8');
const draftPreview = readFileSync(
  new URL('../../../questionbank/components/QuestionDraftPreview.tsx', import.meta.url),
  'utf8',
);
const bankTable = readFileSync(
  new URL('../../../questionbank/components/QuestionBankTable.tsx', import.meta.url),
  'utf8',
);

// Book-like display (owner direction 2026-12-26): the stem figure sits beside
// the stem text on wide screens and under it on narrow ones, at a readable
// size; option figures are small balanced drawings inside the choice itself,
// never a full-width image under the choice button.
describe('book-like question display', () => {
  it('renders the option figure inside the attempt choice button, small', () => {
    const buttonStart = attemptCard.indexOf('aria-pressed={isSelected}');
    const buttonEnd = attemptCard.indexOf('</button>', buttonStart);
    const optionFigure = attemptCard.indexOf('option.assetId', buttonStart);
    expect(buttonStart).toBeGreaterThan(-1);
    expect(optionFigure).toBeGreaterThan(buttonStart);
    expect(optionFigure).toBeLessThan(buttonEnd);
    expect(attemptCard).toContain('max-h-[120px]');
    expect(attemptCard).toContain('sm:max-h-[144px]');
  });

  it('uses a two-column grid when options carry figures', () => {
    expect(attemptCard).toContain('hasOptionFigures');
    expect(attemptCard).toContain('grid-cols-2');
  });

  it('places the stem figure beside the stem text on wide screens', () => {
    expect(attemptCard).toContain('sm:flex-row');
    expect(reviewCard).toContain('sm:flex-row');
    expect(draftPreview).toContain('flex flex-col gap-3');
    expect(attemptCard).toContain('compact');
  });

  it('keeps option figures small in review and bank preview', () => {
    expect(reviewCard).toContain('max-h-[120px]');
    expect(reviewCard).toContain('sm:max-h-[144px]');
    expect(bankTable).toContain('max-h-20');
  });
});
