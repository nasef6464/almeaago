import assert from 'node:assert/strict';
import test from 'node:test';
import { parseExtractedQuestionJson } from './imageOcrParse.ts';

test('parseExtractedQuestionJson extracts JSON from markdown fenced AI response', () => {
  const reply = `\`\`\`json
  {
    "text": "أوجد قيمة $\\\\frac{x}{2} = 5$",
    "options": ["5", "10", "15", "20"],
    "correctOptionIndex": 1,
    "explanation": "بضرب الطرفين في 2"
  }
  \`\`\``;
  const parsed = parseExtractedQuestionJson(reply);
  assert.ok(parsed);
  assert.equal(parsed.text, 'أوجد قيمة $\\frac{x}{2} = 5$');
  assert.deepEqual(parsed.options, ['5', '10', '15', '20']);
  assert.equal(parsed.correctOptionIndex, 1);
  assert.equal(parsed.explanation, 'بضرب الطرفين في 2');
});

test('parseExtractedQuestionJson returns null on empty or invalid text', () => {
  assert.equal(parseExtractedQuestionJson('لا يوجد نص'), null);
  assert.equal(parseExtractedQuestionJson(''), null);
});
