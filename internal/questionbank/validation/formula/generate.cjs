'use strict';
// Generate only inside this candidate; exact project sources, no downloads.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const repo=process.argv[2];
if(!repo)throw Error('usage: node tools/generate.cjs <absolute repository root>');
const web=path.join(repo,'apps/web');
const out=__dirname;
const ts=require(path.join(web,'node_modules/typescript'));
const pkg=(n)=>JSON.parse(fs.readFileSync(path.join(web,'node_modules',n,'package.json')));
const lock=JSON.parse(fs.readFileSync(path.join(web,'package-lock.json')));
const pin={typescript:'5.9.3',katex:'0.19.1'};
const sha=(v)=>crypto.createHash('sha256').update(v).digest('hex');
const read=(p)=>fs.readFileSync(path.join(web,p));
const files=['lib/questionMath.ts','lib/rtlMath/rtlMatrix.ts','lib/rtlMath/arabicRtlMath.ts','lib/questionMathAuthoring.ts','shared/questionPresentation.ts','features/questionbank/utils/questionAuthoringMathWarnings.ts'];
const provenance={schemaVersion:2,engine:'lazy-katex+canonical-almeaa-lint',dependencies:{},sources:{},bundleSha256:'',coreSha256:'',vendorSha256:''};
for(const [name,version] of Object.entries(pin)){
 const installed=pkg(name), entry=lock.packages['node_modules/'+name];
 if(installed.version!==version||entry?.version!==version||(name==='katex'&&!entry.integrity))throw Error('dependency version/integrity mismatch: '+name);
 provenance.dependencies[name]={version,license:installed.license,integrity:entry.integrity??null};
}
provenance.sources['package-lock.json']=sha(read('package-lock.json'));
provenance.sources['node_modules/typescript/lib/typescript.js']=sha(read('node_modules/typescript/lib/typescript.js'));
const vendor=read('node_modules/katex/dist/katex.min.js').toString('utf8')+'\n'+read('node_modules/katex/dist/contrib/mhchem.min.js').toString('utf8')+'\n';
let bundle='var modules={};var katexFacade={renderToString:function(latex,options){__loadAlmeaaKatex();return katex.renderToString(latex,options);}};\n';
provenance.sources['node_modules/katex/dist/katex.min.js']=sha(read('node_modules/katex/dist/katex.min.js'));
provenance.sources['node_modules/katex/dist/contrib/mhchem.min.js']=sha(read('node_modules/katex/dist/contrib/mhchem.min.js'));
for(const file of files){
 const p='src/'+file, source=read(p);
 provenance.sources[p]=sha(source);
 const t=ts.transpileModule(source.toString('utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true},reportDiagnostics:true});
 if(t.diagnostics.some(d=>d.category===ts.DiagnosticCategory.Error))throw Error('transpile failed: '+file);
 const aliases={};for(const n of t.outputText.matchAll(/require\(["']([^"']+)["']\)/g)){if(n[1]!=='katex')aliases[n[1]]=path.posix.normalize(path.posix.join(path.posix.dirname(file),n[1]));}
 bundle+='modules['+JSON.stringify(file)+']=(function(){var exports={};var aliases='+JSON.stringify(aliases)+';var require=(n)=>n==="katex"?katexFacade:n==="katex/contrib/mhchem"?{}:modules[aliases[n]];\n'+t.outputText+'\nreturn exports;})();\n';
}
bundle+='var inspectQuestion=function(q){var presentation=modules["shared/questionPresentation.ts"].pathPresentation(q.learnerPresentation,q.pathCode);return modules["features/questionbank/utils/questionAuthoringMathWarnings.ts"].inspectAuthoringMath([{text:q.text,sourceMeta:{passage:q.passage},explanation:q.explanation,hint:q.hint,solvingStrategy:q.solvingStrategy,options:q.options.map(text=>({text}))}],presentation);};\n';
provenance.coreSha256=sha(bundle);provenance.vendorSha256=sha(vendor);provenance.bundleSha256=sha(bundle+'\0'+vendor);
const license=read('node_modules/katex/LICENSE');
provenance.sources['node_modules/katex/LICENSE']=sha(license);
fs.writeFileSync(path.join(out,'bundle.js'),bundle);
fs.writeFileSync(path.join(out,'vendor-bundle.js'),vendor);
fs.writeFileSync(path.join(out,'provenance.json'),JSON.stringify(provenance,null,2)+'\n');
fs.writeFileSync(path.join(out,'LICENSE-katex.txt'),license);
console.log(provenance.bundleSha256);
