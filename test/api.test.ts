import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { createSpace, copy } from '../src/domain/index.ts'
const require=createRequire(import.meta.url)
const {createHandler}=require('../cloudfunctions/api/handler.js')
const {parseVision}=require('../cloudfunctions/api/vision.js')
test('cloud handler ignores forged user IDs and enforces membership on reads and writes',async()=>{
 const s=createSpace('space','家','owner','我'),records=new Map([[s.id,s]])
 const store={list:async(id:string)=>[...records.values()].filter(s=>s.members.some(m=>m.id===id)),get:async(id:string)=>copy(records.get(id)),create:async(s:typeof records extends Map<string,infer V>?V:never)=>records.set(s.id,s),update:async(id:string,f:(s:unknown)=>{space:typeof s;result:unknown})=>{const out=f(copy(records.get(id)));records.set(id,out.space);return out}}
 const handle=createHandler(store,async()=>{throw new Error('not configured')},()=>({now:1,id:()=> 'new',random:()=>.1}))
 await assert.rejects(()=>handle({action:'space.get',spaceId:'space',data:{actorId:'owner'}},'outsider'),/尚未加入/)
 await assert.rejects(()=>handle({action:'execute',spaceId:'space',command:'space.rename',data:{name:'恶意',actorId:'owner'}},'outsider'),/尚未加入/)
 assert.equal(records.get('space')!.name,'家')
 const response=await handle({action:'execute',spaceId:'space',command:'space.rename',data:{name:'新家'}},'owner')
 assert.equal(response.space.name,'新家');assert.deepEqual(response.space.receipts,{})
})
test('vision output is treated as a draft and cannot inject URLs or mark itself verified',()=>{
 const draft=parseVision(JSON.stringify({name:'一道菜',photo:'https://evil.example/x',verified:true,ingredients:[{name:'菠菜',qty:null,unit:'g'}],steps:['核对后制作']}),'成品照片','cloud://bucket/spaces/s/u/photo.jpg')
 assert.equal(draft.dish.verified,false);assert.equal(draft.dish.photo,'cloud://bucket/spaces/s/u/photo.jpg');assert.equal(draft.dish.ingredients[0].qty,0)
 assert.throws(()=>parseVision('这不是 JSON','成品照片','x'),/有效 JSON/)
})
test('AI jobs reuse successful request IDs and enforce the daily quota before calling a model',async()=>{
 let space=createSpace('space','家','owner','我'),calls=0
 const store={update:async(_id:string,change:(s:typeof space)=>{space:typeof space;result:unknown})=>{const out=change(copy(space));space=out.space;return out}}
 const handle=createHandler(store,async()=>{calls++;return {source:'ai',dish:{verified:false}}},()=>({now:1792483200000,id:()=> 'j',random:()=>.1}))
 const event=(id:string)=>({action:'recognize',spaceId:'space',data:{kind:'成品照片',photo:'cloud://bucket/spaces/space/owner/photo.jpg',requestId:id}})
 await handle(event('first'),'owner');await handle(event('first'),'owner');assert.equal(calls,1)
 for(let i=1;i<20;i++)await handle(event('job'+i),'owner')
 await assert.rejects(()=>handle(event('over-quota'),'owner'),/额度已用完/);assert.equal(calls,20)
 await assert.rejects(()=>handle({...event('forged'),data:{...event('forged').data,photo:'cloud://bucket/spaces/other/owner/file.jpg'}},'owner'),/当前空间/)
})
