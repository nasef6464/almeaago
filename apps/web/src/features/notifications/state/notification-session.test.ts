import assert from 'node:assert/strict';
import test from 'node:test';
import { createNotificationSession } from './notification-session.ts';
import type { NotificationDelivery } from '../api/notification-types.ts';
const row=(id:string,recipientUserId='a',readAt:string|null=null):NotificationDelivery=>({
  id,recipientUserId,readAt,campaignId:'',templateKey:'',channel:'in_app',status:'sent',title:id,subject:'',body:id,provider:'internal',
  providerMessageId:'',failureReason:'',retryCount:0,nextAttemptAt:null,sentAt:null,createdAt:'2026-01-01T00:00:00Z',updatedAt:'2026-01-01T00:00:00Z',
});
function deferred<T>(){let resolve!:(v:T)=>void;const promise=new Promise<T>(r=>{resolve=r});return {promise,resolve}}
const tick=()=>new Promise<void>(resolve=>setImmediate(resolve));
test('one session shares bounded preview/inbox read and authoritative read results',async()=>{
  let rows=[row('first'),row('second'),row('third')],count=3;const reads:number[]=[],writes:string[]=[];
  const client={
    inbox:async(_page:number,limit:number)=>{reads.push(limit);return {items:rows,page:1,limit,hasMore:false}},
    unread:async()=>({unreadCount:count}),
    markRead:async(id:string,csrf:string)=>{writes.push(id+':'+csrf);const index=rows.findIndex(r=>r.id===id);rows[index]={...rows[index],readAt:'2026-01-01T01:00:00Z'};count--;return {notification:rows[index]}},
    markAllRead:async(csrf:string)=>{writes.push('all:'+csrf);rows=rows.map(r=>({...r,readAt:'2026-01-01T02:00:00Z'}));count=0;return {modifiedCount:2}},
    streamURL:()=>'/mock',
  };
  const session=createNotificationSession({accountId:'a',client,getCsrfToken:async()=> 'csrf'});
  await session.refresh();assert.deepEqual(reads,[20]);assert.equal(session.snapshot().unreadCount,3);
  session.setLimit(50);await tick();assert.deepEqual(reads,[20,50]);
  await session.markRead('second');assert.equal(session.snapshot().unreadCount,2);assert.ok(session.snapshot().notifications[1].readAt);
  await session.markAllRead();assert.equal(session.snapshot().unreadCount,0);assert.ok(session.snapshot().notifications.every(r=>r.readAt));
  assert.deepEqual(writes,['second:csrf','all:csrf']);session.dispose();
});
test('disposed or mismatched account cannot render late notification data or dispatch pending write',async()=>{
  const slow=deferred<{items:NotificationDelivery[];page:number;limit:number;hasMore:boolean}>(),token=deferred<string>();
  let calls=0,writes=0;
  const client={
    inbox:async()=>++calls===1?{items:[row('a')],page:1,limit:20,hasMore:false}:slow.promise,
    unread:async()=>({unreadCount:1}),markRead:async()=>{writes++;return {notification:row('a','a','2026-01-01T00:00:00Z')}},
    markAllRead:async()=>({modifiedCount:0}),streamURL:()=>'/mock',
  };
  const session=createNotificationSession({accountId:'a',client,getCsrfToken:()=>token.promise});
  await session.refresh();const refresh=session.refresh();const write=session.markRead('a');
  session.dispose();slow.resolve({items:[row('other','b')],page:1,limit:20,hasMore:false});token.resolve('csrf');await Promise.all([refresh,write]);
  assert.equal(writes,0);assert.equal(session.snapshot().notifications[0].id,'a');

  const other=createNotificationSession({accountId:'a',client:{...client,inbox:async()=>({items:[row('other','b')],page:1,limit:20,hasMore:false})},getCsrfToken:async()=> 'csrf'});
  await other.refresh();assert.deepEqual(other.snapshot().notifications,[]);assert.match(other.snapshot().error,/نطاق/);other.dispose();
});

test('opening a larger inbox during a read mutation still loads all 50 after the write',async()=>{
  const pending=deferred<{notification:NotificationDelivery}>();const longRead=deferred<{items:NotificationDelivery[];page:number;limit:number;hasMore:boolean}>();
  const reads:number[]=[];let firstLarge=true;
  const client={
    inbox:async(_page:number,limit:number)=>{reads.push(limit);if(limit===50&&firstLarge){firstLarge=false;return longRead.promise}return {items:[row('a','a',limit===50?'2026-01-01T01:00:00Z':null)],page:1,limit,hasMore:false}},
    unread:async()=>({unreadCount:1}),markRead:async()=>pending.promise,markAllRead:async()=>({modifiedCount:0}),streamURL:()=>'/mock',
  };
  const session=createNotificationSession({accountId:'a',client,getCsrfToken:async()=> 'csrf'});
  await session.refresh();const write=session.markRead('a');session.setLimit(50);
  pending.resolve({notification:row('a','a','2026-01-01T01:00:00Z')});await write;
  longRead.resolve({items:[row('a')],page:1,limit:50,hasMore:false});await tick();
  assert.deepEqual(reads,[20,50,50]);assert.equal(session.snapshot().loadedLimit,50);assert.ok(session.snapshot().notifications[0].readAt);session.dispose();
});

test('failed mutation resumes its interrupted 50-row read and preserves the save error',async()=>{
  const suspended=deferred<{items:NotificationDelivery[];page:number;limit:number;hasMore:boolean}>();
  const rejectWrite=deferred<void>();const reads:number[]=[];let firstLarge=true;
  const client={
    inbox:async(_page:number,limit:number)=>{reads.push(limit);if(limit===50&&firstLarge){firstLarge=false;return suspended.promise}return {items:[row('current')],page:1,limit,hasMore:false}},
    unread:async()=>({unreadCount:1}),markRead:async()=>{await rejectWrite.promise;throw new Error('تعذر الحفظ')},
    markAllRead:async()=>({modifiedCount:0}),streamURL:()=>'/mock',
  };
  const session=createNotificationSession({accountId:'a',client,getCsrfToken:async()=> 'csrf'});
  await session.refresh();session.setLimit(50);const write=session.markRead('current');rejectWrite.resolve();await write;
  suspended.resolve({items:[row('stale')],page:1,limit:50,hasMore:false});await tick();
  assert.deepEqual(reads,[20,50,50]);assert.equal(session.snapshot().loadedLimit,50);
  assert.equal(session.snapshot().notifications[0].id,'current');assert.match(session.snapshot().error,/تعذر الحفظ/);
  session.dispose();
});

test('count failure or invalid response after confirmed write cannot be displayed as current',async()=>{
 for(const invalid of [false,true]){
  let reads=0;
  const client={
    inbox:async()=>({items:[row('a')],page:1,limit:20,hasMore:false}),
    unread:async()=>{if(++reads===1)return {unreadCount:7};if(invalid)return {unreadCount:-1};throw new Error('تعذر قراءة العدد')},
    markRead:async()=>({notification:row('a','a','2026-01-01T01:00:00Z')}),markAllRead:async()=>({modifiedCount:0}),streamURL:()=>'/mock',
  };
  const session=createNotificationSession({accountId:'a',client,getCsrfToken:async()=> 'csrf'});
  await session.refresh();assert.equal(session.snapshot().unreadCount,7);
  await session.markRead('a');assert.equal(session.snapshot().unreadCount,null);
  assert.ok(session.snapshot().notifications[0].readAt);assert.match(session.snapshot().error,/العدد/);session.dispose();
 }
});

test('failed/invalid unread refresh retains valid list but count is unknown',async()=>{
 for(const invalid of [false,true]){
  let reads=0;
  const client={
    inbox:async()=>({items:[row('a')],page:1,limit:20,hasMore:false}),
    unread:async()=>{if(++reads===1)return {unreadCount:7};if(invalid)return {unreadCount:NaN};throw new Error('تعذر قراءة العدد')},
    markRead:async()=>({notification:row('a','a','2026-01-01T01:00:00Z')}),markAllRead:async()=>({modifiedCount:0}),streamURL:()=>'/mock',
  };
  const session=createNotificationSession({accountId:'a',client,getCsrfToken:async()=> 'csrf'});
  await session.refresh();await session.refresh();
  assert.equal(session.snapshot().unreadCount,null);assert.equal(session.snapshot().notifications.length,1);assert.match(session.snapshot().error,/العدد/);session.dispose();
 }
});

test('loadMore appends older pages without duplicates and stops at hasMore=false',async()=>{
  const pages:Record<number,string[]>={1:['n1','n2'],2:['n2','n3'],3:['n4']};
  const reads:number[]=[];
  const client={
    inbox:async(page:number,limit:number)=>{reads.push(page);return {items:(pages[page]||[]).map(id=>row(id)),page,limit,hasMore:page<3}},
    unread:async()=>({unreadCount:4}),markRead:async()=>({notification:row('n1','a','2026-01-01T01:00:00Z')}),markAllRead:async()=>({modifiedCount:0}),streamURL:()=>'/mock',
  };
  const session=createNotificationSession({accountId:'a',client,getCsrfToken:async()=> 'csrf',initialLimit:50});
  await session.refresh();
  assert.equal(session.snapshot().hasMore,true);assert.equal(session.snapshot().loadedPages,1);
  await session.loadMore();
  assert.deepEqual(session.snapshot().notifications.map(r=>r.id),['n1','n2','n3']);
  assert.equal(session.snapshot().loadedPages,2);assert.equal(session.snapshot().hasMore,true);
  await session.loadMore();
  assert.deepEqual(session.snapshot().notifications.map(r=>r.id),['n1','n2','n3','n4']);
  assert.equal(session.snapshot().hasMore,false);
  await session.loadMore();
  assert.deepEqual(reads,[1,2,3]);
  await session.refresh();
  assert.deepEqual(session.snapshot().notifications.map(r=>r.id),['n1','n2']);
  assert.equal(session.snapshot().loadedPages,1);
  session.dispose();
});
