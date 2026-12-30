import test from 'node:test';
import assert from 'node:assert/strict';
import type {RedemptionReview,RedemptionReviewCursor} from './rewards-client.ts';
import {validateRedemptionReview} from './redemption-review-validation.ts';
const account='00000000-0000-4000-8000-000000000001';
const id=(i:number)=>'00000000-0000-4000-8000-000000000'+String(i).padStart(3,'0');
const date='2026-12-28T08:00:00.123456Z',older='2026-12-28T08:00:00.123455Z';
const item=(i:number,createdAt=date)=>({id:id(i),createdAt,updatedAt:date,status:'reserved' as const,apAmount:'9007199254740993'});
const review:RedemptionReview={accountId:account,status:'reserved',limit:20,hasMore:true,items:Array.from({length:20},(_,i)=>item(30-i)),nextCursor:{id:id(11),createdAt:date}};
test('keyset validation preserves equal-time UUID ordering, exact AP and microseconds',()=>{
 assert.equal(validateRedemptionReview(review,account,'reserved',null).nextCursor?.id,id(11));
 const before=review.nextCursor!;
 const second:RedemptionReview={accountId:account,status:'reserved',limit:20,hasMore:false,before,items:[item(10),item(100,older)]};
 assert.equal(validateRedemptionReview(second,account,'reserved',before).items[1].createdAt,older);
});
test('scoped history refuses non-advancing cursor, duplicate, false next and foreign response',()=>{
 const before:RedemptionReviewCursor=review.nextCursor!;
 const second:RedemptionReview={accountId:account,status:'reserved',limit:20,hasMore:false,before,items:[item(10),item(100,older)]};
 assert.throws(()=>validateRedemptionReview({...second,items:[item(11)]},account,'reserved',before));
 assert.throws(()=>validateRedemptionReview({...second,items:[item(10),item(10)]},account,'reserved',before));
 assert.throws(()=>validateRedemptionReview({...second,before:{...before,createdAt:older}},account,'reserved',before));
 assert.throws(()=>validateRedemptionReview({...review,nextCursor:{...before,id:id(12)}},account,'reserved',null));
 assert.throws(()=>validateRedemptionReview({...review,accountId:id(99)},account,'reserved',null));
 assert.throws(()=>validateRedemptionReview({...review,items:[{...review.items[0],apAmount:'9223372036854775808'}]},account,'reserved',null));
 assert.throws(()=>validateRedemptionReview({...second,items:[item(100,older),item(10)]},account,'reserved',before));
});
