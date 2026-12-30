import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizedExternalSymbol,scienceSymbols} from './scienceSymbols.ts';
test('external Word-style symbols remain literal; markup and invisible controls cannot become a snippet',()=>{
 for(const glyph of ['∫','Ω','H₂O','⃗','α','≠','⇌','≤'])assert.equal(normalizedExternalSymbol(glyph),glyph);
 for(const invalid of ['<img src=x>','\u202Eabc','$x$','\\href',' '.repeat(5),'√'.repeat(25)])assert.equal(normalizedExternalSymbol(invalid),null);
 assert.ok(scienceSymbols.length>100);
});
