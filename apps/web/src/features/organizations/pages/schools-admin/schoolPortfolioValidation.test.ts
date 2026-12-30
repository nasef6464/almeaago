import test from 'node:test';
import assert from 'node:assert/strict';
import type {PortfolioSchool,SchoolPortfolioPage} from '../../api/school-portfolio-client.ts';
import {portfolioScore,portfolioStatus,validatePortfolioPage,validatePortfolioSummary} from './schoolPortfolioValidation.ts';

const stats={classesCount:1,studentsCount:2,teachersCount:1,supervisorsCount:0,activePackagesCount:0,activeAccessCodesCount:0,contractStatus:'active'};
const current:PortfolioSchool={id:'s1',code:'SCH-1',name:'مدرسة',status:'active',stats,contractEffective:true,readinessScore:80};
const expired:PortfolioSchool={...current,id:'s2',contractEffective:false,readinessScore:60};
const page:SchoolPortfolioPage={schools:[current,expired],page:1,limit:25,hasMore:false};
test('effective contract rather than raw status controls the operational score; package is independent',()=>{
 assert.equal(portfolioScore(current),80);assert.equal(portfolioScore(expired),60);
 assert.equal(portfolioScore({...expired,stats:{...stats,activePackagesCount:1}}),80);
 assert.equal(portfolioStatus(0),'needs_setup');assert.equal(portfolioStatus(40),'near_ready');assert.equal(portfolioStatus(80),'ready');
 assert.deepEqual(validatePortfolioPage(page,1,'all'),page);
});
test('page validation rejects missing facts, duplicates, false readiness, mismatched filters and metadata',()=>{
 assert.throws(()=>validatePortfolioPage({...page,schools:[current,current]},1,'all'));
 assert.throws(()=>validatePortfolioPage({...page,schools:[{...expired,readinessScore:80}]},1,'all'));
 assert.throws(()=>validatePortfolioPage({...page,schools:[{...current,stats:{...stats,studentsCount:-1}}]},1,'all'));
 assert.throws(()=>validatePortfolioPage({...page,schools:[expired]},1,'ready'));
 assert.throws(()=>validatePortfolioPage({...page,hasMore:true},1,'all'));
 assert.throws(()=>validatePortfolioPage(page,2,'all'));
 assert.throws(()=>validatePortfolioPage({...page,schools:[{...current,status:'archived'}]},1,'all'));
});
test('complete portfolio summary has authoritative counts and timestamp, not partial fabricated zero',()=>{
 const ready={totalSchools:123,ready:1,nearReady:122,needsSetup:0,totalStudents:200,totalClasses:123,asOf:'2026-12-30T00:00:00Z'};
 assert.deepEqual(validatePortfolioSummary(ready),ready);
 assert.throws(()=>validatePortfolioSummary({...ready,nearReady:121}));
 assert.throws(()=>validatePortfolioSummary({...ready,totalStudents:-1}));
 assert.throws(()=>validatePortfolioSummary({...ready,asOf:'unknown'}));
});
