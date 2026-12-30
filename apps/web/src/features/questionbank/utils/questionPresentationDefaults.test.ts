import assert from 'node:assert/strict';
import test from 'node:test';
import { applyQuestionPresentationDefaultsToImportItems, resolveQuestionPresentationDefaults } from './questionPresentationDefaults.ts';

test('subject presentation defaults match the approved subject families', () => {
  const cases: Array<[string, string, string, string, string, string]> = [
    ['NAFES', 'نافس', 'MATH3M', 'رياضيات ثالث متوسط', 'arabic', 'rtl'],
    ['NAFES', 'نافس', 'MATH6', 'رياضيات سادس', 'arabic', 'rtl'],
    ['NAFES', 'نافس', 'SCI6', 'العلوم', 'arabic', 'ltr'],
    ['NAFES', 'نافس', 'MATH-EN', 'الرياضيات بالإنجليزية', 'latin', 'ltr'],
    ['QDR', 'القدرات', 'QNT', 'الكمي', 'arabic', 'rtl'],
    ['QDR', 'القدرات', 'VRB', 'اللفظي', 'arabic', 'rtl'],
    ['tahsili', 'مسار التحصيلي العلمي', 'BIO', 'الأحياء', 'latin', 'ltr'],
    ['tahsili', 'مسار التحصيلي العلمي', 'CHEM', 'الكيمياء', 'latin', 'ltr'],
    ['tahsili', 'مسار التحصيلي العلمي', 'MTH', 'الرياضيات', 'latin', 'ltr'],
    ['tahsili', 'مسار التحصيلي العلمي', 'PHY', 'الفيزياء', 'latin', 'ltr'],
    ['english', 'المسار الإنجليزي', 'MATH-EN', 'الرياضيات بالإنجليزية', 'latin', 'ltr'],
    ['tahsili', 'مسار التحصيلي العلمي', 'ENG', 'الإنجليزي', 'latin', 'ltr'],
  ];
  for (const [pathCode, pathName, subjectCode, subjectName, style, direction] of cases) {
    assert.deepEqual(
      resolveQuestionPresentationDefaults(
        { code: subjectCode, name: subjectName },
        { code: pathCode, name: pathName },
      ),
      { optionLabelStyle: style, mathDirection: direction },
      subjectName,
    );
  }
  assert.deepEqual(resolveQuestionPresentationDefaults(undefined, undefined), {
    optionLabelStyle: 'arabic', mathDirection: 'ltr',
  });
});

test('import items receive defaults without overriding an explicit learnerPresentation', () => {
  const preset = { optionLabelStyle: 'latin' as const, mathDirection: 'ltr' as const };
  const items = applyQuestionPresentationDefaultsToImportItems(
    [
      { questionCode: 'Q1', version: { sourceMeta: { documentCode: 'DOC' } } },
      {
        questionCode: 'Q2',
        version: { sourceMeta: { learnerPresentation: { optionLabelStyle: 'arabic' } } },
      },
    ],
    preset,
  );
  const first = items[0] as { version: { sourceMeta: { learnerPresentation: unknown } } };
  const second = items[1] as { version: { sourceMeta: { learnerPresentation: unknown } } };
  assert.deepEqual(first.version.sourceMeta.learnerPresentation, preset);
  assert.deepEqual(second.version.sourceMeta.learnerPresentation, {
    optionLabelStyle: 'arabic',
    mathDirection: 'ltr',
  });
});

test('explicit LTR override survives the new Arabic NAFES math default', () => {
  const preset = resolveQuestionPresentationDefaults({code:'MATH6',name:'رياضيات'},{code:'NAFES',name:'نافس'});
  const items = applyQuestionPresentationDefaultsToImportItems([{version:{sourceMeta:{learnerPresentation:{mathDirection:'ltr'}}}}],preset);
  assert.deepEqual(items,[{version:{sourceMeta:{learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'ltr'}}}}]);
});

test('batch numeric policy is applied to omitted values and preserves the per-question setting',()=>{
  const items=applyQuestionPresentationDefaultsToImportItems([
    {version:{sourceMeta:{}}},
    {version:{sourceMeta:{learnerPresentation:{numericStyle:'preserve'}}}},
  ],{optionLabelStyle:'arabic',mathDirection:'rtl',numericStyle:'western'});
  assert.deepEqual(items,[
    {version:{sourceMeta:{learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'rtl',numericStyle:'western'}}}},
    {version:{sourceMeta:{learnerPresentation:{optionLabelStyle:'arabic',mathDirection:'rtl',numericStyle:'preserve'}}}},
  ]);
});
