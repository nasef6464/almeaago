import assert from 'node:assert/strict';
import test from 'node:test';
import {editQuestionTable, formatQuestionSelection} from './questionTextEditing.ts';

test('table editing keeps math intact and cannot silently remove populated cells',()=>{
  const table=editQuestionTable('سؤال',4,'insert')!;
  const value=table.value.slice(0,table.start)+'$x^2$'+table.value.slice(table.start);
  assert.equal(editQuestionTable(value,table.start,'removeRow'),null);
  const row=editQuestionTable(value,table.start,'row')!;
  assert.equal(editQuestionTable(row.value,row.start,'removeRow')?.value,value);
  const col=editQuestionTable(value,table.start,'column')!;
  assert.equal(editQuestionTable(col.value,col.start,'removeColumn')?.value,value);
  assert.ok(editQuestionTable(value,table.start,'ltr')?.value.includes('<td dir="ltr">$x^2$'));
  assert.equal(editQuestionTable('$x^2$',2,'insert'),null);
});

test('format and reverse mixed text without modifying the formula or surrounding figure',()=>{
  const body='احسب ٢٣ + $x^{12}$', source='<p>'+body+'</p><img src="figure">';
  const bold=formatQuestionSelection(source,3,3+body.length,'bold');
  assert.ok(bold);
  assert.equal(bold.value,'<p><strong>'+body+'</strong></p><img src="figure">');
  assert.equal(formatQuestionSelection(bold.value,bold.start,bold.end,'bold')?.value,source);
  assert.equal(formatQuestionSelection(source,3,source.indexOf('12'),'italic'),null);
  assert.equal(formatQuestionSelection(source,0,5,'underline'),null);
  assert.equal(formatQuestionSelection(source,3,3,'bold'),null);
});
test('switch selected text direction without stacking opposite directions',()=>{
  const ltr=formatQuestionSelection('س ABC',2,5,'ltr');
  assert.ok(ltr);
  const rtl=formatQuestionSelection(ltr.value,ltr.start,ltr.end,'rtl');
  assert.equal(rtl?.value,'س <span dir="rtl">ABC</span>');
});
