import assert from 'node:assert/strict';
import test from 'node:test';
import {parseFigureScene,serializeFigureScene,validateFigureLabel,figureLabelPosition,type FigureLabel} from './figureScene.ts';
const pngHeader=Buffer.alloc(24);pngHeader.set([137,80,78,71,13,10,26,10]);pngHeader.writeUInt32BE(13,8);pngHeader.write('IHDR',12);pngHeader.writeUInt32BE(720,16);pngHeader.writeUInt32BE(360,20);
const png='data:image/png;base64,'+pngHeader.toString('base64');
test('geometry-only scenes store editable endpoints without a bitmap',()=>{
  const shape={mode:'line' as const,x1:12,x2:400,y1:30,y2:310,color:'#0f172a',width:2};
  const saved=serializeFigureScene('',[],[shape]);
  assert.ok(saved.length<256 && !saved.includes('base64'));
  assert.deepEqual(parseFigureScene(saved).shapes,[shape]);
  assert.deepEqual(parseFigureScene(serializeFigureScene(png,[],[shape])).shapes,[shape]);
  assert.throws(()=>serializeFigureScene('',[],[{...shape,x1:-1}]));
  assert.throws(()=>serializeFigureScene('',[],[{...shape,width:0}]));
  assert.throws(()=>serializeFigureScene('',[],Array(501).fill(shape)));
  assert.throws(()=>parseFigureScene(saved.replace('"line"','"other"')));
});
const label:FigureLabel={id:'root1',kind:'math',source:'\\sqrt{١٧}',x:200,y:100,size:28,color:'#0f172a',direction:'rtl',numericStyle:'context'};
test('drawing text style survives reopening without accepting arbitrary styling',()=>{
  const styled={...label,kind:'text' as const,source:'نقطة A',textStyle:{bold:false,italic:true,underline:true}};
  assert.deepEqual(parseFigureScene(serializeFigureScene(png,[styled])).labels,[styled]);
  assert.equal(validateFigureLabel({...styled,textStyle:{...styled.textStyle,bold:'yes'}}),false);
  assert.equal(validateFigureLabel({...styled,textStyle:{...styled.textStyle,extra:true}}),false);
});
test('editable label retains logical expression, direction and coordinates in a versioned scene',()=>{
  assert.deepEqual(parseFigureScene(serializeFigureScene(png,[label])).labels,[label]);
  assert.deepEqual(figureLabelPosition(-20,480),{x:0,y:360});
});
test('rejects unsupported formulas, remote images, invalid coordinates and duplicate ids',()=>{
  assert.equal(validateFigureLabel({...label,source:'\\unknown{1}'}),false);
  assert.equal(validateFigureLabel({...label,x:721}),false);
  assert.throws(()=>serializeFigureScene('https://example.invalid/image.png',[label]));
  assert.throws(()=>serializeFigureScene(png,[label,label]));
});


test('existing LTR figure scenes retain exact valid TeX source on read and export',()=>{
  const oldLabel:FigureLabel={...label,source:'x^12',direction:'ltr'};
  assert.deepEqual(parseFigureScene(serializeFigureScene(png,[oldLabel])).labels,[oldLabel]);
  assert.equal(validateFigureLabel({...oldLabel,source:'\\badCommand{x}'}),false);
});
