import test from 'node:test';
import assert from 'node:assert/strict';
import {describeGrantPeriod,validGrantPeriod} from './schoolGrantStatus.ts';
const startsAt='2026-12-30T00:00:00Z',expiresAt='2026-12-30T01:00:00Z';
const active={status:'active' as const,startsAt,expiresAt};
test('scheduled and current stored grants are separately labeled without changing revocation eligibility',()=>{
 assert.deepEqual(describeGrantPeriod(active,Date.parse(startsAt)-1),{label:'مجدولة',canRevoke:true});
 assert.deepEqual(describeGrantPeriod(active,Date.parse(startsAt)),{label:'سارية الآن',canRevoke:true});
 assert.deepEqual(describeGrantPeriod(active,Date.parse(expiresAt)),{label:'منتهية',canRevoke:false});
 assert.deepEqual(describeGrantPeriod({...active,status:'revoked'},Date.parse(startsAt)),{label:'ملغاة',canRevoke:false});
 assert.deepEqual(describeGrantPeriod({...active,status:'expired',expiresAt:null},Date.parse(startsAt)),{label:'منتهية',canRevoke:false});
});
test('invalid time ranges cannot be presented as current',()=>{
 assert.equal(validGrantPeriod({...active,startsAt:'bad'}),false);
 assert.equal(validGrantPeriod({...active,expiresAt:startsAt}),false);
 assert.equal(validGrantPeriod({...active,expiresAt:null}),true);
 assert.equal(describeGrantPeriod({...active,startsAt:'bad'},Date.parse(startsAt)).label,'غير مؤكدة');
});
